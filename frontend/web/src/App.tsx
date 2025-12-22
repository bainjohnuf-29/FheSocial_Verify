import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface IdentityData {
  id: string;
  name: string;
  platform: string;
  encryptedScore: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue?: number;
}

interface VerificationStep {
  step: number;
  title: string;
  description: string;
  completed: boolean;
}

interface UserHistory {
  action: string;
  timestamp: number;
  data?: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [identities, setIdentities] = useState<IdentityData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingIdentity, setCreatingIdentity] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newIdentityData, setNewIdentityData] = useState({ 
    name: "", 
    platform: "Twitter", 
    score: "", 
    followers: "" 
  });
  const [selectedIdentity, setSelectedIdentity] = useState<IdentityData | null>(null);
  const [verificationSteps, setVerificationSteps] = useState<VerificationStep[]>([
    { step: 1, title: "API Connect", description: "Connect to social platform API", completed: false },
    { step: 2, title: "FHE Encrypt", description: "Encrypt identity score with FHE", completed: false },
    { step: 3, title: "Verify On-chain", description: "Store encrypted proof on blockchain", completed: false },
    { step: 4, title: "Get SBT", description: "Receive privacy-preserving SBT", completed: false }
  ]);
  const [userHistory, setUserHistory] = useState<UserHistory[]>([]);
  const [stats, setStats] = useState({
    totalVerified: 0,
    twitterUsers: 0,
    githubUsers: 0,
    averageScore: 0
  });
  const [chartData, setChartData] = useState<number[]>([0, 0, 0, 0, 0]);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected || isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init error:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Load data error:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setIdentities([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const identitiesList: IdentityData[] = [];
      let twitterCount = 0;
      let githubCount = 0;
      let totalScore = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const platform = businessData.publicValue1 === 1 ? "Twitter" : "GitHub";
          if (platform === "Twitter") twitterCount++;
          if (platform === "GitHub") githubCount++;
          totalScore += Number(businessData.decryptedValue) || 0;
          
          identitiesList.push({
            id: businessId,
            name: businessData.name,
            platform: platform,
            encryptedScore: "🔐 " + businessId.substring(0, 8) + "...",
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading identity:', e);
        }
      }
      
      setIdentities(identitiesList);
      setStats({
        totalVerified: identitiesList.filter(i => i.isVerified).length,
        twitterUsers: twitterCount,
        githubUsers: githubCount,
        averageScore: identitiesList.length > 0 ? totalScore / identitiesList.length : 0
      });
      
      const scoreRanges = [0, 0, 0, 0, 0];
      identitiesList.forEach(id => {
        const score = id.decryptedValue || 0;
        if (score < 20) scoreRanges[0]++;
        else if (score < 40) scoreRanges[1]++;
        else if (score < 60) scoreRanges[2]++;
        else if (score < 80) scoreRanges[3]++;
        else scoreRanges[4]++;
      });
      setChartData(scoreRanges);
      
      if (isConnected && address) {
        const userActions: UserHistory[] = [];
        if (identitiesList.length > 0) {
          userActions.push({ action: "Viewed identities", timestamp: Date.now() });
        }
        if (identitiesList.some(i => i.creator.toLowerCase() === address.toLowerCase())) {
          userActions.push({ action: "Created identity", timestamp: Date.now() - 1000000 });
        }
        setUserHistory(userActions);
      }
    } catch (e) {
      console.error('Load blockchain data error:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load blockchain data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setIdentities([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createIdentity = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Wallet not connected" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingIdentity(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Contract not found");
      
      const scoreValue = parseInt(newIdentityData.score) || 0;
      const businessId = `identity-${Date.now()}`;
      const platformValue = newIdentityData.platform === "Twitter" ? 1 : 2;
      
      const encryptedResult = await encrypt(contractAddress, address, scoreValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newIdentityData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        platformValue,
        parseInt(newIdentityData.followers) || 0,
        "Social Identity Verification"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Identity created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewIdentityData({ name: "", platform: "Twitter", score: "", followers: "" });
      
      setUserHistory(prev => [...prev, { 
        action: "Created identity", 
        timestamp: Date.now(),
        data: newIdentityData.name
      }]);
    } catch (e: any) {
      const errorMessage = e.message?.includes("rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingIdentity(false); 
    }
  };

  const handleDecryptClick = async (identity: IdentityData) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    await decryptData(identity.id);
  };

  const decryptData = async (businessId: string) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Wallet not connected" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decryption verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      setUserHistory(prev => [...prev, { 
        action: "Decrypted identity", 
        timestamp: Date.now(),
        data: businessId
      }]);
      
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("Contract not found");
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (error) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleSetData = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet first" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const handleGetData = async () => {
    await loadData();
  };

  const renderVerificationFlow = () => {
    return (
      <div className="verification-flow">
        <div className="flow-title">FHE Verification Process</div>
        <div className="steps-container">
          {verificationSteps.map((step) => (
            <div key={step.step} className={`step ${step.completed ? 'completed' : ''}`}>
              <div className="step-number">{step.step}</div>
              <div className="step-content">
                <div className="step-title">{step.title}</div>
                <div className="step-description">{step.description}</div>
              </div>
              <div className="step-connector"></div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">🔐</div>
          <div className="stat-value">{stats.totalVerified}</div>
          <div className="stat-label">Verified Identities</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🐦</div>
          <div className="stat-value">{stats.twitterUsers}</div>
          <div className="stat-label">Twitter Users</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">💻</div>
          <div className="stat-value">{stats.githubUsers}</div>
          <div className="stat-label">GitHub Users</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-value">{stats.averageScore.toFixed(1)}</div>
          <div className="stat-label">Avg Score</div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const maxValue = Math.max(...chartData) || 1;
    
    return (
      <div className="chart-container">
        <div className="chart-title">Identity Score Distribution</div>
        <div className="chart-bars">
          {chartData.map((value, index) => (
            <div key={index} className="chart-bar-wrapper">
              <div 
                className="chart-bar" 
                style={{ height: `${(value / maxValue) * 100}%` }}
              >
                <div className="bar-value">{value}</div>
              </div>
              <div className="bar-label">{index * 20}-{(index + 1) * 20}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Social...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-glow"></div>
          <h1>FHE Social Verify</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailable}
            className="action-btn"
          >
            Check Available
          </button>
          <button 
            onClick={handleSetData}
            className={`action-btn ${!isConnected ? 'disabled' : ''}`}
          >
            Set Data
          </button>
          <button 
            onClick={handleGetData}
            className="action-btn"
          >
            Get Data
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`action-btn primary ${!isConnected ? 'disabled' : ''}`}
          >
            + Verify Identity
          </button>
          <div className="wallet-connect">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-layout">
        <div className="center-content">
          {renderVerificationFlow()}
          
          <div className="content-card">
            <h2>FHE Social Identity</h2>
            <p>Verify your social identity with Fully Homomorphic Encryption</p>
            
            {renderStats()}
            
            <div className="data-section">
              <div className="section-header">
                <h3>Verified Identities</h3>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
              
              <div className="identities-list">
                {identities.length === 0 ? (
                  <div className="empty-state">
                    <p>No verified identities found</p>
                    <button 
                      className="action-btn primary"
                      onClick={handleCreateClick}
                      disabled={!isConnected}
                    >
                      Create First Identity
                    </button>
                  </div>
                ) : identities.map((identity, index) => (
                  <div 
                    className={`identity-item ${selectedIdentity?.id === identity.id ? "selected" : ""} ${identity.isVerified ? "verified" : ""}`} 
                    key={index}
                    onClick={() => setSelectedIdentity(identity)}
                  >
                    <div className="identity-header">
                      <div className="identity-name">{identity.name}</div>
                      <div className="identity-platform">
                        {identity.platform === "Twitter" ? "🐦" : "💻"} {identity.platform}
                      </div>
                    </div>
                    <div className="identity-meta">
                      <span>Followers: {identity.publicValue2}</span>
                      <span>Created: {new Date(identity.timestamp * 1000).toLocaleDateString()}</span>
                    </div>
                    <div className="identity-status">
                      <div className="status-indicator">
                        {identity.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                        {identity.isVerified && identity.decryptedValue && (
                          <span className="score">Score: {identity.decryptedValue}</span>
                        )}
                      </div>
                      <button 
                        className={`decrypt-btn ${identity.isVerified ? 'verified' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDecryptClick(identity);
                        }}
                        disabled={identity.isVerified}
                      >
                        {identity.isVerified ? "Verified" : "Decrypt"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        
        <div className="side-panel">
          <div className="panel-card">
            <h3>FHE Process</h3>
            <div className="fhe-process">
              <div className="process-step">
                <div className="step-icon">🔐</div>
                <div className="step-info">
                  <div className="step-title">Encrypt Score</div>
                  <div className="step-desc">Social score encrypted with FHE</div>
                </div>
              </div>
              <div className="process-step">
                <div className="step-icon">⚡</div>
                <div className="step-info">
                  <div className="step-title">Compute</div>
                  <div className="step-desc">Homomorphic computation</div>
                </div>
              </div>
              <div className="process-step">
                <div className="step-icon">✅</div>
                <div className="step-info">
                  <div className="step-title">Verify</div>
                  <div className="step-desc">On-chain verification</div>
                </div>
              </div>
              <div className="process-step">
                <div className="step-icon">🏷️</div>
                <div className="step-info">
                  <div className="step-title">SBT</div>
                  <div className="step-desc">Receive privacy SBT</div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="panel-card">
            <h3>User History</h3>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <div className="empty-history">No history yet</div>
              ) : userHistory.map((item, index) => (
                <div key={index} className="history-item">
                  <div className="history-action">{item.action}</div>
                  <div className="history-time">
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
          
          <div className="panel-card">
            <h3>Score Distribution</h3>
            {renderChart()}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Verify Identity</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Username *</label>
                <input 
                  type="text" 
                  value={newIdentityData.name} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, name: e.target.value})} 
                  placeholder="Enter username..." 
                />
              </div>
              
              <div className="form-group">
                <label>Platform *</label>
                <select 
                  value={newIdentityData.platform}
                  onChange={(e) => setNewIdentityData({...newIdentityData, platform: e.target.value})}
                >
                  <option value="Twitter">Twitter</option>
                  <option value="GitHub">GitHub</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>Influence Score (0-100) *</label>
                <input 
                  type="number" 
                  min="0" 
                  max="100" 
                  value={newIdentityData.score} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, score: e.target.value})} 
                  placeholder="Enter score..." 
                />
                <div className="hint">Will be FHE encrypted</div>
              </div>
              
              <div className="form-group">
                <label>Followers Count *</label>
                <input 
                  type="number" 
                  value={newIdentityData.followers} 
                  onChange={(e) => setNewIdentityData({...newIdentityData, followers: e.target.value})} 
                  placeholder="Enter followers..." 
                />
                <div className="hint">Public data</div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createIdentity} 
                disabled={creatingIdentity || isEncrypting || !newIdentityData.name || !newIdentityData.score || !newIdentityData.followers} 
                className="submit-btn"
              >
                {creatingIdentity || isEncrypting ? "Encrypting..." : "Verify Identity"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedIdentity && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Identity Details</h2>
              <button onClick={() => setSelectedIdentity(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="identity-details">
                <div className="detail-row">
                  <span>Username:</span>
                  <strong>{selectedIdentity.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Platform:</span>
                  <strong>{selectedIdentity.platform}</strong>
                </div>
                <div className="detail-row">
                  <span>Followers:</span>
                  <strong>{selectedIdentity.publicValue2}</strong>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedIdentity.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <strong>{selectedIdentity.creator.substring(0, 6)}...{selectedIdentity.creator.substring(38)}</strong>
                </div>
                <div className="detail-row">
                  <span>Status:</span>
                  <strong className={selectedIdentity.isVerified ? "verified" : "encrypted"}>
                    {selectedIdentity.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                  </strong>
                </div>
              </div>
              
              <div className="fhe-section">
                <h3>FHE Protection</h3>
                <div className="fhe-info">
                  <div className="info-icon">🔐</div>
                  <div>
                    <p>Identity score is encrypted with FHE. Only the contract can verify the decryption proof.</p>
                    {!isConnected && (
                      <p className="warning">Connect wallet to decrypt</p>
                    )}
                  </div>
                </div>
                
                {!selectedIdentity.isVerified && (
                  <button 
                    className="decrypt-btn"
                    onClick={() => handleDecryptClick(selectedIdentity)}
                    disabled={!isConnected}
                  >
                    🔓 Verify Decryption
                  </button>
                )}
                
                {selectedIdentity.isVerified && selectedIdentity.decryptedValue && (
                  <div className="decrypted-value">
                    <div className="value-label">Decrypted Score:</div>
                    <div className="value-display">{selectedIdentity.decryptedValue}</div>
                  </div>
                )}
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedIdentity(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;