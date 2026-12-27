import Capacitor
import CodeyzerBulut
import Foundation

/// CloudPostService (iOS): mektupların iCloud posta kutusu (apple/Sources/CodeyzerBulut). Uygulama açıkken JS kendi
/// mektuplarını eşlerin kutusuna bırakır ve kendi kutusunu boşaltır; arka planda ve otomatik doldurmada aynı işi
/// IcloudInbox yapar. Zarflar JSON metni olarak taşınır, bu katman içeriklerini yorumlamaz.
@objc(IcloudPostaPlugin)
public class IcloudPostaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IcloudPostaPlugin"
    public let jsName = "IcloudPosta"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fetch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remaining", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hold", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "subscribe", returnType: CAPPluginReturnPromise),
    ]

    /// Uygulama açıkken iCloud bildirimi gelince AppDelegate bunu yayar; JS kutuyu kendisi boşaltır.
    static let incoming = Notification.Name("CodeyzerPassYeniMektup")

    private let posta = IcloudPosta()

    override public func load() {
        NotificationCenter.default.addObserver(forName: Self.incoming, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("yeniMektup", data: [:])
        }
    }

    /// iCloud hesabının durumu (Ayarlar › İzinler).
    @objc func status(_ call: CAPPluginCall) {
        posta.account { call.resolve(["state": $0.rawValue]) }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let recipient = call.getString("recipient"), let items = call.getArray("letters", JSObject.self) else {
            return call.reject("Alıcı ve mektuplar gerekli.")
        }
        let letters = items.compactMap { item -> IcloudPosta.Letter? in
            guard let id = item["id"] as? String, let envelope = item["envelope"] as? String, let from = item["from"] as? String else { return nil }
            return IcloudPosta.Letter(id: id, envelope: envelope, from: from)
        }
        posta.send(to: recipient, letters: letters) { error in
            if let error { call.reject(error.localizedDescription, IcloudPosta.issue(of: error)) } else { call.resolve() }
        }
    }

    @objc func fetch(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId") else { return call.reject("Cihaz kimliği gerekli.") }
        // Gelen kutusundakiler: işaretli olanlardan bunlar verilmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti)
        let have = Set(call.getArray("have", String.self) ?? [])
        posta.fetch(for: deviceId, skipping: have) { result in
            switch result {
            case let .success(letters):
                call.resolve(["letters": letters.map { ["id": $0.id, "envelope": $0.envelope, "from": $0.from, "held": $0.held] }])
            case let .failure(error):
                call.reject(error.localizedDescription, IcloudPosta.issue(of: error))
            }
        }
    }

    @objc func subscribe(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId") else { return call.reject("Cihaz kimliği gerekli.") }
        posta.subscribe(for: deviceId) { error in
            if let error { call.reject(error.localizedDescription, IcloudPosta.issue(of: error)) } else { call.resolve() }
        }
    }

    @objc func remaining(_ call: CAPPluginCall) {
        guard let recipient = call.getString("recipient"), let ids = call.getArray("ids", String.self) else {
            return call.reject("Alıcı ve mektuplar gerekli.")
        }
        posta.remaining(for: recipient, ids: ids) { result in
            switch result {
            case let .success(state): call.resolve(["ids": state.waiting, "held": state.held])
            case let .failure(error): call.reject(error.localizedDescription, IcloudPosta.issue(of: error))
            }
        }
    }

    /// Kasa kilitliyken gelen kutusuna alınan mektuplar silinmez, "alındı" diye işaretlenir (POSTA_VE_BULUT.md 3.12 › Alındı işareti).
    @objc func hold(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), let ids = call.getArray("ids", String.self) else {
            return call.reject("Cihaz kimliği ve mektuplar gerekli.")
        }
        posta.hold(for: deviceId, ids: ids) { error in
            if let error { call.reject(error.localizedDescription, IcloudPosta.issue(of: error)) } else { call.resolve() }
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), let ids = call.getArray("ids", String.self) else {
            return call.reject("Cihaz kimliği ve mektuplar gerekli.")
        }
        posta.remove(for: deviceId, ids: ids) { error in
            if let error { call.reject(error.localizedDescription, IcloudPosta.issue(of: error)) } else { call.resolve() }
        }
    }
}
