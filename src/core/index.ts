/**
 * CodeyzerPass çekirdeği: işletim sisteminden bağımsız şifreleme, cihaz kimliği, eşleştirme, keşif ve eşitleme.
 * Sadece WebCrypto kullanır; Android/iOS (Capacitor) ve masaüstü (Electron) aynı kodu çalıştırır.
 * Platforma özgü işler (anahtarların işletim sistemi deposunda saklanması, mDNS, soketler) dışarıda kalır.
 */
export * from './encoding';
export * from './errors';
export { HybridLogicalClock } from './hlc';
export { BACKUP_FORMAT, BACKUP_ITERATIONS, calibrateBackupIterations, MAX_BACKUP_ITERATIONS, openBackup, parseBackupFile, sealBackup } from './backup';
export type { BackupContents, BackupFile } from './backup';
export { base32ToBytes, buildOtpAuth, bytesToBase32, normalizeOtpInput, OtpFormatError, parseOtpAuth, totp } from './otp';
export type { OtpAlgorithm, TotpCode, TotpParams } from './otp';
export { isOtpMigration, parseOtpMigration } from './otpMigration';
export type { MigratedAccount, MigrationBatch } from './otpMigration';
export type { HlcOptions, HlcParts } from './hlc';
export { DeviceIdentity } from './crypto/DeviceIdentity';
export { LocalCipher } from './crypto/LocalCipher';
export { LocalFingerprint } from './crypto/LocalFingerprint';
export type { StoredBlob } from './crypto/LocalCipher';
export { openEnvelope, sealEnvelope } from './crypto/envelope';
export { openBox, sealBox } from './crypto/sealedBox';
export type { BoxRecipient, SealedBox } from './crypto/sealedBox';
export { chooseKemBackend, generateKemKeyPair, kemSupported, webCryptoKem } from './crypto/kem';
export type { KemBackend, KemKeyPair } from './crypto/kem';
export { chooseDsaBackend, deriveDsaSeed, dsaSupported, webCryptoDsa } from './crypto/dsa';
export type { DsaBackend, DsaPrivateKey } from './crypto/dsa';
export { isSealedEnvelope } from './sync/validation';
export type { OpenedEnvelope, SenderAuthorizer } from './crypto/envelope';
export { isNewer, mergeInto, selectNewer } from './sync/merge';
export type { Versioned } from './sync/merge';
export { DeviceRegistry } from './sync/DeviceRegistry';
export type { DsaVerifier, Introduction, KeyConflict, MergeResult, RegistryOptions, RegistryView } from './sync/DeviceRegistry';
export { SyncEngine } from './sync/SyncEngine';
export type { EngineChange, LetterStatus, RecordSummarizer, RecordWrite, SyncEngineOptions } from './sync/SyncEngine';
export { DISCOVERY_EPOCH_MS, DISCOVERY_SERVICE_TYPE, PeerDiscovery, deriveDiscoveryKey } from './discovery';
export type { DiscoveryAdvertisement, DiscoveryPeer, PeerDiscoveryOptions } from './discovery';
export { derivePostKey, isPostFrame, openPostReply, openPostRequest, sealPostReply, sealPostRequest } from './post';
export { isDigest, knowledgeDigest, storedKnowledge } from './sync/knowledge';
export type { Knowledge } from './sync/knowledge';
export type { PostFrame, PostKey, PostReply, PostRequest } from './post';
export {
  JoinerCode,
  PairingSession,
  committedCode,
  createPairingHello,
  createPairingReveal,
  createPairingRequest,
  invitationParty,
  joinerSafetyCode,
  matchesPairingAdvertisement,
  openPairingHelloReply,
  openPairingRevealAck,
  pairingSelfInfo,
  parseInvitation,
  parseJoinerCode,
  safetyCode,
} from './pairing';
export type { PairingHello, PairingInvitation, PairingOptions, PairingParty, PairingReceipt, PairingReply } from './pairing';
export { MemoryRecordStore, MemoryRegistryStore } from './memoryStores';
export type { RecordStore, RegistryStore } from './ports';
export type {
  DevicePlatform,
  DevicePublicInfo,
  ExportedDeviceIdentity,
  RecordPayload,
  RegistryOp,
  RegistryOpKind,
  SealedEnvelope,
  StoredRecord,
  VaultRecord,
} from './types';
