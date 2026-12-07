import Capacitor
import CodeyzerKasa
import Foundation

/// Yerel KEM'ler (Apple'ın CryptoKit'i, iOS 26 ve sonrası; AGENTS.md 3.14): WebKit WebCrypto'da ML-KEM'i desteklemezken JS
/// çekirdeği karma mühür için bunu kullanır (src/services/kem/CapacitorKemBackend.ts). Her yöntem algoritmanın adını alır
/// (`alg`; bugün yalnız ML-KEM-1024). Baytlar base64url'dir. Bilinmeyen adda ya da iOS 26'dan eskide yöntem "desteklenmiyor"
/// der: çekirdeğin o algoritma için denemesi başarısız olur, cihaz onsuz sürer (ML-KEM'siz: bugünkü mühür, ECDH). WebKit
/// desteği gelince çekirdek WebCrypto'yu seçer ve eklenti kullanılmaz; anahtar aynı kalır (tohumun biçimi aynı), eklenti
/// kaldırılabilir.
@objc(MlKemPlugin)
public class MlKemPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MlKemPlugin"
    public let jsName = "MlKem"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "encapsulate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "decapsulate", returnType: CAPPluginReturnPromise),
    ]

    @objc func generate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        do {
            let pair = try MlKem.generate(alg: alg)
            call.resolve(["seed": pair.seed, "publicKey": pair.publicKey])
        } catch {
            call.reject("KEM anahtarı üretilemedi.")
        }
    }

    @objc func encapsulate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        guard let publicKey = call.getString("publicKey") else { return call.reject("Geçersiz istek.") }
        do {
            let sealed = try MlKem.encapsulate(alg: alg, publicKey: publicKey)
            call.resolve(["sharedSecret": sealed.sharedSecret, "ciphertext": sealed.ciphertext])
        } catch {
            call.reject("KEM ile kapsüllenemedi.")
        }
    }

    /// Tohum her açışta verilir: özel anahtar CryptoKit'te bellekte tutulmaz (JS çekirdeği kasa açıkken tutar).
    @objc func decapsulate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        guard let seed = call.getString("seed"), let publicKey = call.getString("publicKey"),
              let ciphertext = call.getString("ciphertext") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["sharedSecret": try MlKem.decapsulate(alg: alg, seed: seed, publicKey: publicKey, ciphertext: ciphertext)])
        } catch {
            call.reject("KEM ile açılamadı.")
        }
    }

    /// İstenen algoritma bu sistemde varsa adı.
    @available(iOS 26.0, *)
    private func supported(_ call: CAPPluginCall) -> String? {
        guard let alg = call.getString("alg"), MlKem.supports(alg) else { return nil }
        return alg
    }

    private func unsupported(_ call: CAPPluginCall) {
        call.reject("Bu KEM algoritması bu iOS sürümünde yok.", "desteklenmiyor")
    }
}
