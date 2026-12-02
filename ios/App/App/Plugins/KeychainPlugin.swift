import Capacitor
import CodeyzerKasa
import Foundation

/// SecretStore (iOS): cihaz anahtarları Anahtar Zinciri'nde, kullanıcı doğrulamasına bağlı öğe olarak durur.
/// Okurken Face ID / Touch ID ya da cihaz parolasını işletim sistemi sorar; reddedilirse "reddedildi" koduyla döner.
/// Yalnız uygulamanın kendi sırlarına ulaşılır (UygulamaSirlari): Google'ın belirteci gibi yerel kodun öğeleri web
/// görünümünden okunamaz, üstüne yazılamaz, silinemez (inceleme bulgusu G10).
@objc(KeychainPlugin)
public class KeychainPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeychainPlugin"
    public let jsName = "Keychain"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "unlockMethod", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    /// Doğrulama beklerken ana iş parçacığı ve köprü bloklanmaz.
    private let queue = DispatchQueue(label: "com.codeyzer.pass.anahtar", qos: .userInitiated)
    /// Doğrulamasız okunup yazılabilen tek sır: ağ sırları. Kasa anahtarları bu yoldan istenemez.
    private static let backgroundSuffix = ".ag-sirlari"

    @objc func unlockMethod(_ call: CAPPluginCall) {
        call.resolve(["method": VaultStore.unlockMethod()])
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Anahtar gerekli.") }
        guard UygulamaSirlari.adIzinli(key) else { return call.reject("Bu sır uygulamanın değil.") }
        if call.getBool("background") ?? false {
            guard key.hasSuffix(Self.backgroundSuffix) else { return call.reject("Bu sır doğrulamasız okunamaz.") }
            return queue.async {
                do {
                    let value = try VaultStore.loadBackgroundSecret(key)
                    call.resolve(value.map { ["value": $0] } ?? [:])
                } catch {
                    call.reject(error.localizedDescription)
                }
            }
        }
        let reason = call.getString("reason") ?? "Kasanın kilidini açmak için"
        queue.async {
            do {
                // Face ID penceresi açılırken gizlilik kapağı gelip gitmesin
                let item = try PrivacyCover.whileAuthenticating { try VaultStore.loadSecretItem(key, reason: reason) }
                call.resolve(item.map { ["value": $0.value] } ?? [:])
                // Kasa cihaz parolası yokken kurulduysa sonradan kurulan parola onu da korusun (inceleme bulgusu G4);
                // kilit açılışını bekletmez
                if let item, !key.hasSuffix(Self.backgroundSuffix) { VaultStore.protectIfNeeded(key, item) }
            } catch VaultStore.Failure.denied {
                call.reject("Kimlik doğrulanamadı.", "reddedildi")
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            return call.reject("Anahtar ve değer gerekli.")
        }
        guard UygulamaSirlari.adIzinli(key) else { return call.reject("Bu sır uygulamanın değil.") }
        let background = call.getBool("background") ?? false
        if background, !key.hasSuffix(Self.backgroundSuffix) { return call.reject("Bu sır doğrulamasız yazılamaz.") }
        queue.async {
            do {
                try VaultStore.saveSecret(key, value, background: background)
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Anahtar gerekli.") }
        guard UygulamaSirlari.adIzinli(key) else { return call.reject("Bu sır uygulamanın değil.") }
        queue.async {
            do {
                try VaultStore.removeSecret(key)
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}
