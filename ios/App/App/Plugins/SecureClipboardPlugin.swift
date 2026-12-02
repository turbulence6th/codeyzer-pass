import Capacitor
import UIKit
import UniformTypeIdentifiers

/// ClipboardService (iOS): parola panoda sadece bu cihazda kalır (Evrensel Pano'yla Mac'e, iPad'e geçmez) ve süresi
/// dolunca iOS kendisi siler. Kullanıcı parolayı yapıştırmak için Safari'ye geçince uygulama askıya alınır, JS sayacı
/// durur; silmeyi sisteme bırakmak bu yüzden. Pano hiç okunmaz: iOS başka uygulamanın kopyaladığını okumayı sorardı.
@objc(SecureClipboardPlugin)
public class SecureClipboardPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecureClipboardPlugin"
    public let jsName = "SecureClipboard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearIfUnchanged", returnType: CAPPluginReturnPromise),
    ]

    /// Son yazmadan sonraki pano sayacı: kullanıcı arada başka bir şey kopyaladıysa sayaç değişmiştir, panoya dokunulmaz.
    private var writtenChangeCount: Int?

    @objc func write(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else { return call.reject("Metin gerekli.") }
        let localOnly = call.getBool("localOnly") ?? false
        let seconds = call.getDouble("expiresInSeconds")
        DispatchQueue.main.async {
            var options: [UIPasteboard.OptionsKey: Any] = [:]
            if localOnly { options[.localOnly] = true }
            if let seconds, seconds > 0 { options[.expirationDate] = Date().addingTimeInterval(seconds) }
            let pasteboard = UIPasteboard.general
            pasteboard.setItems([[UTType.utf8PlainText.identifier: text]], options: options)
            self.writtenChangeCount = pasteboard.changeCount
            call.resolve()
        }
    }

    @objc func clearIfUnchanged(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let pasteboard = UIPasteboard.general
            if pasteboard.changeCount == self.writtenChangeCount { pasteboard.items = [] }
            self.writtenChangeCount = nil
            call.resolve()
        }
    }
}
