import CryptoKit
import Foundation

/// iPhone uygulamasının yerel ML-KEM-1024'i (CryptoKit, iOS 26 ve macOS 26'dan itibaren; AGENTS.md 3.14): WebKit
/// WebCrypto'da ML-KEM'i desteklemezken JS çekirdeği bunu kullanır (src/services/kem/CapacitorKemBackend.ts,
/// MlKemPlugin.swift). Baytlar köprüdeki gibi base64url'dir. Tohum (d ‖ z, 64 bayt) WebCrypto'nun 'raw-seed' biçimiyle
/// aynıdır: burada üretilen anahtar WebKit desteği gelince WebCrypto'da da açılır, tersi de (MlKemTests).
@available(iOS 26.0, macOS 26.0, *)
public enum MlKem {
    public enum Failure: Error {
        case invalidInput
    }

    static let seedBytes = 64
    static let publicKeyBytes = 1568
    static let ciphertextBytes = 1568

    /// Yeni anahtar çifti: tohum ve açık anahtar.
    public static func generate() throws -> (seed: String, publicKey: String) {
        let key = try MLKEM1024.PrivateKey()
        return (Base64URL.encode(key.seedRepresentation), Base64URL.encode(key.publicKey.rawRepresentation))
    }

    /// Alıcının açık anahtarına yeni bir sır kapsüller.
    public static func encapsulate(publicKey: String) throws -> (sharedSecret: String, ciphertext: String) {
        guard let raw = Base64URL.decode(publicKey), raw.count == publicKeyBytes else { throw Failure.invalidInput }
        let result = try MLKEM1024.PublicKey(rawRepresentation: raw).encapsulate()
        return (Base64URL.encode(result.sharedSecret.withUnsafeBytes { Data($0) }), Base64URL.encode(result.encapsulated))
    }

    /// Kapsüllenmiş sırrı açar. Açık anahtar verilir: CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
    /// Kurcalanmış şifreli metin hata vermez, başka bir sır verir (FIPS 203'ün örtük reddi; sonucu AES-GCM doğrular).
    public static func decapsulate(seed: String, publicKey: String, ciphertext: String) throws -> String {
        guard let seedRaw = Base64URL.decode(seed), seedRaw.count == seedBytes,
              let publicRaw = Base64URL.decode(publicKey), publicRaw.count == publicKeyBytes,
              let ciphertextRaw = Base64URL.decode(ciphertext), ciphertextRaw.count == ciphertextBytes
        else { throw Failure.invalidInput }
        let key = try MLKEM1024.PrivateKey(seedRepresentation: seedRaw, publicKey: MLKEM1024.PublicKey(rawRepresentation: publicRaw))
        return Base64URL.encode(try key.decapsulate(ciphertextRaw).withUnsafeBytes { Data($0) })
    }
}
