import AppKit
import AuthenticationServices
import SwiftUI

/// Mac otomatik doldurma: Safari ve uygulamalardaki giriş alanlarına Codeyzer Pass'ten parola, macOS 15'te doğrulama kodu
/// verir (metin ekleme macOS'ta sağlayıcılara açık değil). Kasa uzantıda değil Mac uygulamasındadır: hesaplar ve parola
/// oradan istenir (Desktop), kilitliyse kilidi uygulama açar. Sistemin öneri listesini Mac uygulaması yazar
/// (desktop/mac/oneriler); öneri seçilince kasa açıksa parola arayüzsüz verilir.
final class CredentialProviderViewController: ASCredentialProviderViewController {
    private lazy var model = AutofillModel(outcome: AutofillModel.Outcome(
        password: { [weak self] user, password in
            self?.extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: user, password: password), completionHandler: nil)
        },
        code: { [weak self] code in
            if #available(macOS 15.0, *) {
                self?.extensionContext.completeOneTimeCodeRequest(using: ASOneTimeCodeCredential(code: code), completionHandler: nil)
            }
        },
        cancel: { [weak self] in
            self?.extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userCanceled.rawValue))
        }
    ))

    override func loadView() {
        let host = NSHostingView(rootView: AutofillView(model: model))
        host.frame = NSRect(x: 0, y: 0, width: 420, height: 520)
        view = host
        preferredContentSize = host.frame.size
    }

    // MARK: - Liste

    /// Otomatik doldurma listesinden Codeyzer Pass seçildi: siteye uyanlar üstte, arama bütün kasada.
    override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        model.start(mode: .password, services: serviceIdentifiers)
    }

    /// macOS 15: doğrulama kodu alanı (Safari'de one-time-code). Kodu olan hesaplar; kod Mac uygulamasında hesaplanır.
    @available(macOS 15.0, *)
    override func prepareOneTimeCodeCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        model.start(mode: .code, services: serviceIdentifiers)
    }

    // MARK: - Ayarlar

    /// Sistem Ayarları'nda Codeyzer Pass açıldı (Info.plist › ASCredentialProviderExtensionShowsConfigurationUI): önerileri
    /// uygulama yeniden yazar; açılmadan önce yazılanları sistem kabul etmemişti.
    override func prepareInterfaceForExtensionConfiguration() {
        model.configure { [weak self] in self?.extensionContext.completeExtensionConfigurationRequest() }
    }

    // MARK: - Öneriler

    /// Öneri seçildi: Mac'te kasa açıksa parola arayüzsüz verilir; kilitliyse ya da uygulama kapalıysa sistem arayüzlü yola
    /// geçer (prepareInterfaceToProvideCredential) ve kilit orada açtırılır.
    override func provideCredentialWithoutUserInteraction(for credentialIdentity: ASPasswordCredentialIdentity) {
        provideWithoutInteraction(id: credentialIdentity.recordIdentifier, code: false)
    }

    @available(macOS 14.0, *)
    override func provideCredentialWithoutUserInteraction(for credentialRequest: ASCredentialRequest) {
        provideWithoutInteraction(id: credentialRequest.credentialIdentity.recordIdentifier, code: Self.isCode(credentialRequest))
    }

    override func prepareInterfaceToProvideCredential(for credentialIdentity: ASPasswordCredentialIdentity) {
        model.start(mode: .password, services: [credentialIdentity.serviceIdentifier], pending: credentialIdentity.recordIdentifier)
    }

    @available(macOS 14.0, *)
    override func prepareInterfaceToProvideCredential(for credentialRequest: ASCredentialRequest) {
        let identity = credentialRequest.credentialIdentity
        model.start(mode: Self.isCode(credentialRequest) ? .code : .password, services: [identity.serviceIdentifier], pending: identity.recordIdentifier)
    }

    private func provideWithoutInteraction(id: String?, code: Bool) {
        guard let id else { return requireInteraction() }
        DispatchQueue.global(qos: .userInitiated).async {
            let desktop = Desktop()
            let credential = code ? nil : try? desktop.credential(id)
            let otp = code ? try? desktop.code(id) : nil
            DispatchQueue.main.async {
                if let credential {
                    self.extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: credential.user, password: credential.password), completionHandler: nil)
                    return
                }
                if let otp, #available(macOS 15.0, *) {
                    self.extensionContext.completeOneTimeCodeRequest(using: ASOneTimeCodeCredential(code: otp), completionHandler: nil)
                    return
                }
                self.requireInteraction()
            }
        }
    }

    private func requireInteraction() {
        extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userInteractionRequired.rawValue))
    }

    @available(macOS 14.0, *)
    private static func isCode(_ request: ASCredentialRequest) -> Bool {
        if #available(macOS 15.0, *) { return request.type == .oneTimeCode }
        return false
    }
}
