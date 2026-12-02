import Capacitor
import CodeyzerAg
import Foundation
import UIKit

/// PeerNetworkService (iOS): Bonjour ilanı/taraması ve TCP zarf alışverişi PeerNetwork'te; bu sınıf onu arayüze bağlar.
/// Gelen istekler "istek" olayıyla arayüze gider, cevap reply ile döner. Bulunan eşler "bulundu", ilanı geri çekilenler "kayboldu" olayıyla bildirilir.
/// Yerel ağ izni taramanın sonucundan öğrenilir, "yerelAg" olayıyla bildirilir (Ayarlar › İzinler).
@objc(PeerNetworkPlugin)
public class PeerNetworkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PeerNetworkPlugin"
    public let jsName = "PeerNetwork"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "serve", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateAdvertisement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "browse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopBrowse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "exchange", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reply", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localNetwork", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recheck", returnType: CAPPluginReturnPromise),
    ]

    private let network = PeerNetwork()

    override public func load() {
        network.onRequest = { [weak self] id, envelope in
            self?.notifyListeners("istek", data: ["id": id, "envelope": envelope])
        }
        network.onFound = { [weak self] browseId, address, txt in
            self?.notifyListeners("bulundu", data: ["browseId": browseId, "address": address, "txt": txt])
        }
        network.onLost = { [weak self] browseId, address in
            self?.notifyListeners("kayboldu", data: ["browseId": browseId, "address": address])
        }
        network.onAccess = { [weak self] access in
            self?.notifyListeners("yerelAg", data: ["state": access.rawValue])
        }
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    @objc private func didEnterBackground() {
        network.suspend()
    }

    @objc private func willEnterForeground() {
        network.resume()
    }

    @objc func serve(_ call: CAPPluginCall) {
        guard let advertisement = advertisement(call) else { return call.reject("Geçersiz ilan.") }
        network.serve(advertisement) { error in
            if let error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    @objc func updateAdvertisement(_ call: CAPPluginCall) {
        guard let advertisement = advertisement(call) else { return call.reject("Geçersiz ilan.") }
        network.updateAdvertisement(advertisement)
        call.resolve()
    }

    @objc func stop(_ call: CAPPluginCall) {
        network.stop { call.resolve() }
    }

    @objc func browse(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("Tarama kimliği gerekli.") }
        network.browse(id: id)
        call.resolve()
    }

    @objc func stopBrowse(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("Tarama kimliği gerekli.") }
        network.stopBrowse(id: id)
        call.resolve()
    }

    @objc func exchange(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), let envelope = call.getString("envelope") else {
            return call.reject("Adres ve zarf gerekli.")
        }
        network.exchange(address: address, body: envelope) { result in
            switch result {
            case let .success(reply): call.resolve(["reply": reply])
            case let .failure(error): call.reject(error.localizedDescription)
            }
        }
    }

    @objc func reply(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let reply = call.getString("reply") else {
            return call.reject("İstek kimliği ve cevap gerekli.")
        }
        network.reply(id: id, body: reply)
        call.resolve()
    }

    @objc func localNetwork(_ call: CAPPluginCall) {
        network.currentAccess { call.resolve(["state": $0?.rawValue ?? "unknown"]) }
    }

    /// İzin yoksa tarama hemen yeniden denenir (öne gelince zaten yeniden kurulur).
    @objc func recheck(_ call: CAPPluginCall) {
        network.recheck()
        call.resolve()
    }

    /// Masaüstündeki denetimin aynısı: DNS etiketi ve TXT girdisi sınırları.
    private func advertisement(_ call: CAPPluginCall) -> PeerNetwork.Advertisement? {
        guard let object = call.getObject("advertisement"),
              let name = object["instanceName"] as? String,
              name.range(of: "^[A-Za-z0-9_-]{1,63}$", options: .regularExpression) != nil,
              let txtObject = object["txt"] as? JSObject, !txtObject.isEmpty, txtObject.count <= 32 else {
            return nil
        }
        var txt: [String: String] = [:]
        for (key, value) in txtObject {
            guard let text = value as? String, key.range(of: "^[a-z0-9]{1,9}$", options: [.regularExpression, .caseInsensitive]) != nil, text.utf8.count <= 250 else {
                return nil
            }
            txt[key] = text
        }
        return PeerNetwork.Advertisement(instanceName: name, txt: txt)
    }
}
