import Capacitor
import CodeyzerKasa
import Foundation

/// Yerel imza algoritmaları (Apple'ın CryptoKit'i, iOS 26 ve sonrası; AGENTS.md 3.14): WebKit WebCrypto'da ML-DSA'yı
/// desteklemezken JS çekirdeği cihaz listesi işlemlerini ve mektupları bununla imzalar, eşlerin imzasını bununla doğrular
/// (src/services/dsa/CapacitorDsaBackend.ts). Her yöntem algoritmanın adını alır (`alg`; bugün yalnız ML-DSA-87). Baytlar
/// base64url'dir. Bilinmeyen adda ya da iOS 26'dan eskide yöntem "desteklenmiyor" der: çekirdeğin o algoritma için denemesi
/// başarısız olur, cihaz onsuz sürer (ML-DSA'sız: klasik imza). WebKit desteği gelince çekirdek WebCrypto'yu seçer ve eklenti
/// kullanılmaz; anahtar aynı kalır (tohumun biçimi aynı), eklenti kaldırılabilir.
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
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        guard let seed = call.getString("seed") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["publicKey": try MlDsa.publicKey(alg: alg, seed: seed)])
        } catch {
            call.reject("İmza algoritmasının açık anahtarı çıkarılamadı.")
        }
    }

    /// Tohum her imzada verilir: özel anahtar CryptoKit'te bellekte tutulmaz (JS çekirdeği kasa açıkken tutar).
    @objc func sign(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        guard let seed = call.getString("seed"), let publicKey = call.getString("publicKey"),
              let message = call.getString("message") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["signature": try MlDsa.sign(alg: alg, seed: seed, publicKey: publicKey, message: message)])
        } catch {
            call.reject("İmzalanamadı.")
        }
    }

    @objc func verify(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let alg = supported(call) else { return unsupported(call) }
        guard let publicKey = call.getString("publicKey"), let signature = call.getString("signature"),
              let message = call.getString("message") else { return call.reject("Geçersiz istek.") }
        do {
            call.resolve(["valid": try MlDsa.verify(alg: alg, publicKey: publicKey, signature: signature, message: message)])
        } catch {
            unsupported(call)
        }
    }

    /// İstenen algoritma bu sistemde varsa adı.
    @available(iOS 26.0, *)
    private func supported(_ call: CAPPluginCall) -> String? {
        guard let alg = call.getString("alg"), MlDsa.supports(alg) else { return nil }
        return alg
    }

    private func unsupported(_ call: CAPPluginCall) {
        call.reject("Bu imza algoritması bu iOS sürümünde yok.", "desteklenmiyor")
    }
}
