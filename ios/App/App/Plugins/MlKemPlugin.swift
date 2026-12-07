import Capacitor
import CodeyzerKasa
import Foundation

/// Yerel ML-KEM-1024 (Apple'ın CryptoKit'i, iOS 26 ve sonrası; AGENTS.md 3.14): WebKit WebCrypto'da ML-KEM'i desteklemezken
/// JS çekirdeği karma mühür için bunu kullanır (src/services/kem/CapacitorKemBackend.ts). Baytlar base64url'dir. iOS 26'dan
/// eskide her yöntem "desteklenmiyor" der: çekirdeğin denemesi başarısız olur, cihaz bugünkü mühürle (ECDH) sürer. WebKit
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
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        do {
            let pair = try MlKem.generate()
            call.resolve(["seed": pair.seed, "publicKey": pair.publicKey])
        } catch {
            call.reject("ML-KEM anahtarı üretilemedi.")
        }
    }

    @objc func encapsulate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        guard let publicKey = call.getString("publicKey") else { return call.reject("Geçersiz istek.") }
        do {
            let sealed = try MlKem.encapsulate(publicKey: publicKey)
            call.resolve(["sharedSecret": sealed.sharedSecret, "ciphertext": sealed.ciphertext])
        } catch {
            call.reject("ML-KEM ile kapsüllenemedi.")
        }
    }

    /// Tohum her açışta verilir: özel anahtar CryptoKit'te bellekte tutulmaz (JS çekirdeği kasa açıkken tutar).
    @objc func decapsulate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        guard let seed = call.getString("seed"), let publicKey = call.getString("publicKey"),
              let ciphertext = call.getString("ciphertext") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["sharedSecret": try MlKem.decapsulate(seed: seed, publicKey: publicKey, ciphertext: ciphertext)])
        } catch {
            call.reject("ML-KEM ile açılamadı.")
        }
    }

    private func unsupported(_ call: CAPPluginCall) {
        call.reject("ML-KEM bu iOS sürümünde yok.", "desteklenmiyor")
    }
}
