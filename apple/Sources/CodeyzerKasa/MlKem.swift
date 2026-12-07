import CryptoKit
import Foundation

/// iPhone uygulamasının yerel KEM'leri (CryptoKit, iOS 26 ve macOS 26'dan itibaren; AGENTS.md 3.14): WebKit WebCrypto'da
/// ML-KEM'i desteklemezken JS çekirdeği bunu kullanır (src/services/kem/CapacitorKemBackend.ts, MlKemPlugin.swift);
/// otomatik doldurma uzantısı karma mühürlü mektupları bununla açar (Posta.swift › Envelope). Her çağrı algoritmanın adını
/// alır (QuantumAlgorithm); bugün yalnız ML-KEM-1024, başka ad `Failure.unsupported`. Baytlar köprüdeki gibi base64url'dir.
/// Tohum (ML-KEM'de d ‖ z, 64 bayt) WebCrypto'nun 'raw-seed' biçimiyle aynıdır: burada üretilen anahtar WebKit desteği gelince
/// WebCrypto'da da açılır, tersi de (MlKemTests).
@available(iOS 26.0, macOS 26.0, *)
public enum MlKem {
    public enum Failure: Error {
        case invalidInput
        /// Bilinmeyen ya da bu sürümde CryptoKit arka ucu olmayan algoritma.
        case unsupported
    }

    /// Bir algoritmanın CryptoKit arka ucu; baytlar ham, boyutlar tablodan denetlenmiş.
    private struct Backend {
        let algorithm: QuantumAlgorithm
        let generate: () throws -> (seed: Data, publicKey: Data)
        let encapsulate: (_ publicKey: Data) throws -> (sharedSecret: Data, ciphertext: Data)
        /// Tohum ve açık anahtardan özel anahtar; CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
        let privateKey: (_ seed: Data, _ publicKey: Data) throws -> (Data) throws -> Data
    }

    private static func backend(_ alg: String) throws -> Backend {
        switch alg {
        case QuantumAlgorithm.mlKem1024.id:
            return Backend(
                algorithm: .mlKem1024,
                generate: {
                    let key = try MLKEM1024.PrivateKey()
                    return (key.seedRepresentation, key.publicKey.rawRepresentation)
                },
                encapsulate: { publicKey in
                    let result = try MLKEM1024.PublicKey(rawRepresentation: publicKey).encapsulate()
                    return (result.sharedSecret.withUnsafeBytes { Data($0) }, result.encapsulated)
                },
                privateKey: { seed, publicKey in
                    let key = try MLKEM1024.PrivateKey(seedRepresentation: seed, publicKey: MLKEM1024.PublicKey(rawRepresentation: publicKey))
                    return { ciphertext in try key.decapsulate(ciphertext).withUnsafeBytes { Data($0) } }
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

    /// Yeni anahtar çifti: tohum ve açık anahtar.
    public static func generate(alg: String) throws -> (seed: String, publicKey: String) {
        let pair = try backend(alg).generate()
        return (Base64URL.encode(pair.seed), Base64URL.encode(pair.publicKey))
    }

    /// Alıcının açık anahtarına yeni bir sır kapsüller.
    public static func encapsulate(alg: String, publicKey: String) throws -> (sharedSecret: String, ciphertext: String) {
        let backend = try backend(alg)
        guard let raw = Base64URL.decode(publicKey), raw.count == backend.algorithm.publicKeyBytes else { throw Failure.invalidInput }
        let result = try backend.encapsulate(raw)
        return (Base64URL.encode(result.sharedSecret), Base64URL.encode(result.ciphertext))
    }

    /// Kapsüllenmiş sırrı açar. Açık anahtar verilir: CryptoKit tohumdan türeyenle karşılaştırır, uyuşmayan çift reddedilir.
    /// Kurcalanmış şifreli metin hata vermez, başka bir sır verir (FIPS 203'ün örtük reddi; sonucu AES-GCM doğrular).
    public static func decapsulate(alg: String, seed: String, publicKey: String, ciphertext: String) throws -> String {
        guard let seedRaw = Base64URL.decode(seed), let publicRaw = Base64URL.decode(publicKey),
              let ciphertextRaw = Base64URL.decode(ciphertext) else { throw Failure.invalidInput }
        let decapsulate = try decapsulator(alg: alg, seed: seedRaw, publicKey: publicRaw)
        return Base64URL.encode(try decapsulate(ciphertextRaw))
    }

    /// Tohum ve açık anahtardan (ham baytlar) açıcı: boyutlar algoritmanın boyutları olmalı, şifreli metin de.
    static func decapsulator(alg: String, seed: Data, publicKey: Data) throws -> (Data) throws -> Data {
        let backend = try backend(alg)
        let algorithm = backend.algorithm
        guard seed.count == algorithm.seedBytes, publicKey.count == algorithm.publicKeyBytes else { throw Failure.invalidInput }
        let decapsulate = try backend.privateKey(seed, publicKey)
        return { ciphertext in
            guard ciphertext.count == algorithm.outputBytes else { throw Failure.invalidInput }
            return try decapsulate(ciphertext)
        }
    }
}
