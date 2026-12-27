/**
 * CodeyzerPass çekirdeği: işletim sisteminden bağımsız şifreleme, cihaz kimliği, eşleştirme, keşif ve eşitleme.
 * Sadece WebCrypto kullanır; Android/iOS (Capacitor) ve masaüstü (Electron) aynı kodu çalıştırır.
 * Platforma özgü işler (anahtarların işletim sistemi deposunda saklanması, mDNS, soketler) dışarıda kalır.
 */
export * from './encoding';
export * from './errors';
export { isAppVersion, isNewerVersion } from './appVersion';
export { HybridLogicalClock, MAX_CLOCK_DRIFT_MS } from './hlc';
export { BACKUP_FORMAT, BACKUP_ITERATIONS, calibrateBackupIterations, MAX_BACKUP_ITERATIONS, openBackup, parseBackupFile, sealBackup } from './backup';
export type { BackupContents, BackupFile } from './backup';
export { base32ToBytes, buildOtpAuth, bytesToBase32, normalizeOtpInput, OtpFormatError, OtpOneTimeCodeError, parseOtpAuth, totp } from './otp';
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
export { ALGORITHMS, ML_DSA_87, ML_KEM_1024, kemSpecs, signatureSpecs, specOf } from './crypto/algorithms';
export type { AlgorithmSpec, AlgorithmTable, KemSpec, SignatureSpec } from './crypto/algorithms';
export { chooseKemBackend, generateKemKeyPair, kemSupported, webCryptoKem } from './crypto/kem';
export type { KemBackend, KemBackendSource, KemKeyPair } from './crypto/kem';
export { chooseDsaBackend, deriveSignatureSeed, dsaSupported, webCryptoDsa } from './crypto/dsa';
export type { DsaBackend, DsaBackendSource, DsaPrivateKey } from './crypto/dsa';
export { isRecordId, isSealedEnvelope } from './sync/validation';
export type { OpenedEnvelope, SenderAuthorizer } from './crypto/envelope';
export { isNewer, selectNewer } from './sync/merge';
export type { Versioned } from './sync/merge';
export { DeviceRegistry } from './sync/DeviceRegistry';
export type { SignatureVerifier, Introduction, KeyConflict, MergeResult, RegistryOptions, RegistryView } from './sync/DeviceRegistry';
export { MAX_SEEN_CLAIMS, SyncEngine } from './sync/SyncEngine';
export type { EngineChange, LetterStatus, RecordArrival, RecordSummarizer, RecordWrite, RemoteRemoval, SeenClaim, SyncEngineOptions, InboxReport, LetterTable } from './sync/SyncEngine';
export { DISCOVERY_EPOCH_MS, DISCOVERY_SERVICE_TYPE, PeerDiscovery, deriveDiscoveryKey } from './discovery';
export type { DiscoveryAdvertisement, DiscoveryPeer, PeerDiscoveryOptions } from './discovery';
export { AWAY_REQUEST, derivePostKey, isPostFrame, openPostReply, openPostRequest, probeKind, sealPostReply, sealPostRequest } from './post';
export { isDigest, knowledgeDigest, storedKnowledge } from './sync/knowledge';
export type { Knowledge } from './sync/knowledge';
export { arrivalOf, counterOf, nextArrival, UNKNOWN_ARRIVAL } from './sync/arrival';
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
export { MemoryConflictStore, MemoryRecordStore, MemoryRegistryStore } from './memoryStores';
export { conflictKey } from './ports';
export type { ConflictStore, RecordStore, RegistryStore } from './ports';
export { covers, historyOf, MAX_HISTORY, nextHistory } from './sync/history';
export type {
  AlgKey,
  AlgSignature,
  DevicePlatform,
  DevicePublicInfo,
  ExportedDeviceIdentity,
  KemCiphertext,
  PriorOps,
  RecordConflict,
  RecordPayload,
  RegistryOp,
  RegistryOpKind,
  SealedEnvelope,
  StoredRecord,
  VaultRecord,
} from './types';
