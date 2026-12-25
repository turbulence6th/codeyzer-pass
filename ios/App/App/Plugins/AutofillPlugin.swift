import AuthenticationServices
import Capacitor
import UIKit

/// AutofillService (iOS): klavyedeki hızlı yazma önerileri için kayıt kimlikleri (site + kullanıcı adı, parola değil)
/// sisteme kaydedilir; parola ancak uzantıda kasa açılınca verilir. Ayarlar'daki otomatik doldurma durumu da buradan okunur.
@objc(AutofillPlugin)
public class AutofillPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AutofillPlugin"
    public let jsName = "Autofill"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateIdentities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestEnable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    /// Sistem açma penceresini 10 sn içinde ikinci kez göstermez; o arada dokunulursa ayarlar açılır.
    private var lastEnableRequest: Date?

    @objc func status(_ call: CAPPluginCall) {
        ASCredentialIdentityStore.shared.getState { state in
            call.resolve(["enabled": state.isEnabled])
        }
    }

    /// Parola önerileri (parolası olan kayıtlar; kullanıcı adı yoksa kaydın adıyla), iOS 18'de doğrulama kodu önerileri (kodu olan kayıtlar),
    /// iOS 17'de geçiş anahtarı önerileri (anahtarın kimliği; özel anahtar değil).
    @objc func updateIdentities(_ call: CAPPluginCall) {
        guard let items = call.getArray("identities", JSObject.self) else { return call.reject("Kimlik listesi gerekli.") }
        var passwords: [ASPasswordCredentialIdentity] = []
        var codes: [(service: ASCredentialServiceIdentifier, label: String, id: String)] = []
        var passkeys: [(rpId: String, user: String, credentialId: Data, userHandle: Data, id: String)] = []
        for item in items {
            guard let id = item["id"] as? String else { continue }
            if let passkey = item["passkey"] as? JSObject, let rpId = passkey["rpId"] as? String, let user = passkey["userName"] as? String,
               let credentialId = (passkey["credentialId"] as? String).flatMap(Self.base64Url),
               let userHandle = (passkey["userHandle"] as? String).flatMap(Self.base64Url) {
                passkeys.append((rpId, user, credentialId, userHandle, id))
            }
            guard let host = item["host"] as? String, !host.isEmpty else { continue }
            let service = ASCredentialServiceIdentifier(identifier: host, type: .domain)
            // Kullanıcı adı olmayan kayıt kaydın adıyla (passwordLabel; uzantıdaki AutofillSite.password ile aynı kural)
            let user = (item["user"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? (item["passwordLabel"] as? String)
            if let user, !user.isEmpty, item["password"] as? Bool != false {
                passwords.append(ASPasswordCredentialIdentity(serviceIdentifier: service, user: user, recordIdentifier: id))
            }
            if let label = item["otpLabel"] as? String, !label.isEmpty {
                codes.append((service, label, id))
            }
        }
        let store = ASCredentialIdentityStore.shared
        store.getState { state in
            // Otomatik doldurma kapalıyken sistem kimlik kabul etmez; JS listeyi saklar, açıldığını görünce yeniden yazar
            guard state.isEnabled else { return call.resolve(["stored": false]) }
            let done: (Bool, Error?) -> Void = { _, error in
                if let error { call.reject(error.localizedDescription) } else { call.resolve(["stored": true]) }
            }
            var entries: [ASCredentialIdentity] = passwords
            entries += passkeys.map {
                ASPasskeyCredentialIdentity(relyingPartyIdentifier: $0.rpId, userName: $0.user, credentialID: $0.credentialId, userHandle: $0.userHandle, recordIdentifier: $0.id)
            }
            if #available(iOS 18.0, *) {
                entries += codes.map { ASOneTimeCodeCredentialIdentity(serviceIdentifier: $0.service, label: $0.label, recordIdentifier: $0.id) }
            }
            store.replaceCredentialIdentities(entries, completion: done)
        }
    }

    private static func base64Url(_ text: String) -> Data? {
        var base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        return Data(base64Encoded: base64)
    }

    /// iOS 18: "Otomatik doldurmada kullanılsın mı?" sistem penceresi, tek dokunuş. Daha eskide ayarlar açılır;
    /// kullanıcı açıp dönünce durum yeniden sorulur.
    @objc func requestEnable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if #available(iOS 18.0, *), self.lastEnableRequest.map({ Date().timeIntervalSince($0) > 10 }) ?? true {
                self.lastEnableRequest = Date()
                ASSettingsHelper.requestToTurnOnCredentialProviderExtension { enabled in
                    call.resolve(["enabled": enabled])
                }
            } else {
                self.openProviderSettings { call.resolve(["enabled": false]) }
            }
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.openProviderSettings { call.resolve() }
        }
    }

    /// Doğrudan Otomatik Doldurma ve Parolalar sayfası.
    private func openProviderSettings(_ done: @escaping () -> Void) {
        ASSettingsHelper.openCredentialProviderAppSettings { _ in done() }
    }
}
