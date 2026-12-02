import Capacitor
import CodeyzerKasa
import Foundation

/// Yerel ML-DSA-65 (Apple'ın CryptoKit'i, iOS 26 ve sonrası; AGENTS.md 3.14): WebKit WebCrypto'da ML-DSA'yı desteklemezken
/// JS çekirdeği cihaz listesi işlemlerini ve mektupları bununla imzalar, eşlerin imzasını bununla doğrular
/// (src/services/dsa/CapacitorDsaBackend.ts). Baytlar base64url'dir. iOS 26'dan eskide her yöntem "desteklenmiyor" der:
/// çekirdeğin denemesi başarısız olur, cihaz klasik imzayla sürer. WebKit desteği gelince çekirdek WebCrypto'yu seçer ve
/// eklenti kullanılmaz; anahtar aynı kalır (tohumun biçimi aynı), eklenti kaldırılabilir.
@objc(MlDsaPlugin)
public class MlDsaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MlDsaPlugin"
    public let jsName = "MlDsa"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publicKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sign", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "verify", returnType: CAPPluginReturnPromise),
    ]

    @objc func publicKey(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        guard let seed = call.getString("seed") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["publicKey": try MlDsa.publicKey(seed: seed)])
        } catch {
            call.reject("ML-DSA açık anahtarı çıkarılamadı.")
        }
    }

    /// Tohum her imzada verilir: özel anahtar CryptoKit'te bellekte tutulmaz (JS çekirdeği kasa açıkken tutar).
    @objc func sign(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        guard let seed = call.getString("seed"), let publicKey = call.getString("publicKey"),
              let message = call.getString("message") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["signature": try MlDsa.sign(seed: seed, publicKey: publicKey, message: message)])
        } catch {
            call.reject("ML-DSA ile imzalanamadı.")
        }
    }

    @objc func verify(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return unsupported(call) }
        guard let publicKey = call.getString("publicKey"), let signature = call.getString("signature"),
              let message = call.getString("message") else { return call.reject("Geçersiz istek.") }
        call.resolve(["valid": MlDsa.verify(publicKey: publicKey, signature: signature, message: message)])
    }

    private func unsupported(_ call: CAPPluginCall) {
        call.reject("ML-DSA bu iOS sürümünde yok.", "desteklenmiyor")
    }
}
