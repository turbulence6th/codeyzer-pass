import CryptoKit
import Foundation

/// iPhone uygulamasının yerel imza algoritmaları (CryptoKit, iOS 26 ve macOS 26'dan itibaren; AGENTS.md 3.14): WebKit
/// WebCrypto'da ML-DSA'yı desteklemezken JS çekirdeği cihaz listesi işlemlerini ve mektupları bununla imzalar, eşlerin imzasını
/// bununla doğrular (src/services/dsa/CapacitorDsaBackend.ts, MlDsaPlugin.swift); otomatik doldurma uzantısı mektupların
/// imzasını bununla doğrular (Posta.swift › Envelope). Her çağrı algoritmanın adını alır (QuantumAlgorithm); bugün yalnız
/// ML-DSA-87, başka ad `Failure.unsupported`. Baytlar köprüdeki gibi base64url'dir. Tohum (ML-DSA'da FIPS 204'ün ξ'si, 32 bayt)
/// WebCrypto'nun 'raw-seed' biçimiyle aynıdır: aynı tohumdan iki arka uçta aynı anahtar çıkar (MlDsaTests,
/// src/__tests__/core/dsa.test.ts). İmzalar bağlamsızdır (ctx boş).
@available(iOS 26.0, macOS 26.0, *)
public enum MlDsa {
    public enum Failure: Error {
        case invalidInput
        /// Bilinmeyen ya da bu sürümde CryptoKit arka ucu olmayan algoritma.
        case unsupported
    }

    /// Bir algoritmanın CryptoKit arka ucu; baytlar ham, boyutlar tablodan denetlenmiş.
    private struct Backend {
        let algorithm: QuantumAlgorithm
        let publicKey: (_ seed: Data) throws -> Data
        /// Açık anahtar verilir: CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
        let sign: (_ seed: Data, _ publicKey: Data, _ message: Data) throws -> Data
        let verify: (_ publicKey: Data, _ signature: Data, _ message: Data) -> Bool
    }

    private static func backend(_ alg: String) throws -> Backend {
        switch alg {
        case QuantumAlgorithm.mlDsa87.id:
            return Backend(
                algorithm: .mlDsa87,
                publicKey: { seed in try MLDSA87.PrivateKey(seedRepresentation: seed, publicKey: nil).publicKey.rawRepresentation },
                sign: { seed, publicKey, message in
                    try MLDSA87.PrivateKey(seedRepresentation: seed, publicKey: MLDSA87.PublicKey(rawRepresentation: publicKey))
                        .signature(for: message)
                },
                verify: { publicKey, signature, message in
                    guard let key = try? MLDSA87.PublicKey(rawRepresentation: publicKey) else { return false }
                    return key.isValidSignature(signature, for: message)
                }
            )
        default:
            throw Failure.unsupported
        }
    }

    /// Algoritma bu sistemde kullanılabilir mi.
    public static func supports(_ alg: String) -> Bool {
        (try? backend(alg)) != nil
    }

    /// Tohumdan açık anahtar.
    public static func publicKey(alg: String, seed: String) throws -> String {
        let backend = try backend(alg)
        guard let raw = Base64URL.decode(seed), raw.count == backend.algorithm.seedBytes else { throw Failure.invalidInput }
        return Base64URL.encode(try backend.publicKey(raw))
    }

    /// Mesajı imzalar. Açık anahtar verilir: CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
    public static func sign(alg: String, seed: String, publicKey: String, message: String) throws -> String {
        let backend = try backend(alg)
        guard let seedRaw = Base64URL.decode(seed), seedRaw.count == backend.algorithm.seedBytes,
              let publicRaw = Base64URL.decode(publicKey), publicRaw.count == backend.algorithm.publicKeyBytes,
              let messageRaw = Base64URL.decode(message)
        else { throw Failure.invalidInput }
        return Base64URL.encode(try backend.sign(seedRaw, publicRaw, messageRaw))
    }

    /// İmza bu açık anahtarla bu mesajın mı; bozuk ya da yanlış boyutlu girdi hayırdır. Bilinmeyen algoritma hatadır.
    public static func verify(alg: String, publicKey: String, signature: String, message: String) throws -> Bool {
        let backend = try backend(alg)
        guard let publicRaw = Base64URL.decode(publicKey), let signatureRaw = Base64URL.decode(signature),
              let messageRaw = Base64URL.decode(message) else { return false }
        return verify(backend, publicKey: publicRaw, signature: signatureRaw, message: messageRaw)
    }

    static func verify(alg: String, publicKey: Data, signature: Data, message: Data) throws -> Bool {
        verify(try backend(alg), publicKey: publicKey, signature: signature, message: message)
    }

    private static func verify(_ backend: Backend, publicKey: Data, signature: Data, message: Data) -> Bool {
        guard publicKey.count == backend.algorithm.publicKeyBytes, signature.count == backend.algorithm.outputBytes else { return false }
        return backend.verify(publicKey, signature, message)
    }
}
