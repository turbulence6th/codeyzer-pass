import Capacitor
import Foundation

/// StorageService (iOS): şifreli kasa depoları App Group klasöründe dosya olarak durur; otomatik doldurma uzantısı da okur.
@objc(SharedStoragePlugin)
public class SharedStoragePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharedStoragePlugin"
    public let jsName = "SharedStorage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "replace", returnType: CAPPluginReturnPromise),
    ]

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Anahtar gerekli.") }
        do {
            if let value = try VaultStore.read(key) {
                call.resolve(["value": value])
            } else {
                call.resolve([:])
            }
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            return call.reject("Anahtar ve değer gerekli.")
        }
        do {
            try VaultStore.write(key, value)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    /// Karşılaştırarak yazma (StorageService.replaceItem): dosya hâlâ expected ise value yazılır (yoksa silinir). Uzantı ya
    /// da arka plandaki uygulama gelen kutusuna arada mektup eklediyse yazılmaz, arayüz yeniden okur (inceleme bulgusu O3).
    @objc func replace(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Anahtar gerekli.") }
        do {
            let replaced = try VaultStore.lockedFile(key).replace(with: call.getString("value"), expected: call.getString("expected"))
            call.resolve(["replaced": replaced])
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Anahtar gerekli.") }
        do {
            try VaultStore.remove(key)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }
}
