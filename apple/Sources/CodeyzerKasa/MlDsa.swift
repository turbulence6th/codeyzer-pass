import CryptoKit
import Foundation

/// iPhone uygulamasının yerel ML-DSA-87'si (CryptoKit, iOS 26 ve macOS 26'dan itibaren; AGENTS.md 3.14): WebKit WebCrypto'da
/// ML-DSA'yı desteklemezken JS çekirdeği bunu kullanır (src/services/dsa/CapacitorDsaBackend.ts, MlDsaPlugin.swift);
/// otomatik doldurma uzantısı mektupların imzasını bununla doğrular (Posta.swift › Envelope). Baytlar köprüdeki gibi
/// base64url'dir. Tohum (FIPS 204'ün ξ'si, 32 bayt) WebCrypto'nun 'raw-seed' biçimiyle aynıdır: aynı tohumdan iki arka uçta
/// aynı anahtar çıkar (MlDsaTests, src/__tests__/core/dsa.test.ts). İmzalar bağlamsızdır (ctx boş).
@available(iOS 26.0, macOS 26.0, *)
public enum MlDsa {
    public enum Failure: Error {
        case invalidInput
    }

    static let seedBytes = 32
    static let publicKeyBytes = 2592
    static let signatureBytes = 4627

    /// Tohumdan açık anahtar.
    public static func publicKey(seed: String) throws -> String {
        guard let raw = Base64URL.decode(seed), raw.count == seedBytes else { throw Failure.invalidInput }
        return Base64URL.encode(try MLDSA87.PrivateKey(seedRepresentation: raw, publicKey: nil).publicKey.rawRepresentation)
    }

    /// Mesajı imzalar. Açık anahtar verilir: CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
    public static func sign(seed: String, publicKey: String, message: String) throws -> String {
        guard let seedRaw = Base64URL.decode(seed), seedRaw.count == seedBytes,
              let publicRaw = Base64URL.decode(publicKey), publicRaw.count == publicKeyBytes,
              let messageRaw = Base64URL.decode(message)
        else { throw Failure.invalidInput }
        let key = try MLDSA87.PrivateKey(seedRepresentation: seedRaw, publicKey: MLDSA87.PublicKey(rawRepresentation: publicRaw))
        return Base64URL.encode(try key.signature(for: messageRaw))
    }

    /// İmza bu açık anahtarla bu mesajın mı; bozuk ya da yanlış boyutlu girdi hayırdır.
    public static func verify(publicKey: String, signature: String, message: String) -> Bool {
        guard let publicRaw = Base64URL.decode(publicKey), let signatureRaw = Base64URL.decode(signature),
              let messageRaw = Base64URL.decode(message) else { return false }
        return verify(publicKey: publicRaw, signature: signatureRaw, message: messageRaw)
    }

    static func verify(publicKey: Data, signature: Data, message: Data) -> Bool {
        guard publicKey.count == publicKeyBytes, signature.count == signatureBytes,
              let key = try? MLDSA87.PublicKey(rawRepresentation: publicKey) else { return false }
        return key.isValidSignature(signature, for: message)
    }
}
