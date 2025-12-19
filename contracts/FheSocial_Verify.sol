pragma solidity ^08.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FheSocial_Verify is ZamaEthereumConfig {
    
    struct SocialIdentity {
        string platform;                  
        euint32 encryptedScore;          
        uint256 publicValue1;            
        uint256 publicValue2;            
        string description;              
        address creator;                
        uint256 timestamp;              
        uint32 decryptedScore;          
        bool isVerified;                
    }
    
    mapping(string => SocialIdentity) public socialIdentities;
    string[] public identityIds;
    
    event IdentityCreated(string indexed identityId, address indexed creator);
    event VerificationCompleted(string indexed identityId, uint32 decryptedScore);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createIdentity(
        string calldata identityId,
        string calldata platform,
        externalEuint32 encryptedScore,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(socialIdentities[identityId].platform).length == 0, "Identity already exists");
        require(FHE.isInitialized(FHE.fromExternal(encryptedScore, inputProof)), "Invalid encrypted input");
        
        socialIdentities[identityId] = SocialIdentity({
            platform: platform,
            encryptedScore: FHE.fromExternal(encryptedScore, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedScore: 0,
            isVerified: false
        });
        
        FHE.allowThis(socialIdentities[identityId].encryptedScore);
        FHE.makePubliclyDecryptable(socialIdentities[identityId].encryptedScore);
        
        identityIds.push(identityId);
        emit IdentityCreated(identityId, msg.sender);
    }
    
    function verifyIdentity(
        string calldata identityId, 
        bytes memory abiEncodedClearScore,
        bytes memory decryptionProof
    ) external {
        require(bytes(socialIdentities[identityId].platform).length > 0, "Identity does not exist");
        require(!socialIdentities[identityId].isVerified, "Identity already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(socialIdentities[identityId].encryptedScore);
        
        FHE.checkSignatures(cts, abiEncodedClearScore, decryptionProof);
        
        uint32 decodedScore = abi.decode(abiEncodedClearScore, (uint32));
        
        socialIdentities[identityId].decryptedScore = decodedScore;
        socialIdentities[identityId].isVerified = true;
        
        emit VerificationCompleted(identityId, decodedScore);
    }
    
    function getEncryptedScore(string calldata identityId) external view returns (euint32) {
        require(bytes(socialIdentities[identityId].platform).length > 0, "Identity does not exist");
        return socialIdentities[identityId].encryptedScore;
    }
    
    function getIdentityData(string calldata identityId) external view returns (
        string memory platform,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedScore
    ) {
        require(bytes(socialIdentities[identityId].platform).length > 0, "Identity does not exist");
        SocialIdentity storage identity = socialIdentities[identityId];
        
        return (
            identity.platform,
            identity.publicValue1,
            identity.publicValue2,
            identity.description,
            identity.creator,
            identity.timestamp,
            identity.isVerified,
            identity.decryptedScore
        );
    }
    
    function getAllIdentityIds() external view returns (string[] memory) {
        return identityIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}