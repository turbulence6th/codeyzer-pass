import AuthenticationServices
import Capacitor
import CryptoKit
import Foundation
import UIKit

/// Google Drive posta kutusunun iPhone tarafı (src/services/cloudPost/driveTransportFactory.ts; Android'deki
/// GoogleDrivePlugin'le aynı sözleşme). Giriş Apple'ın sistem penceresiyle (ASWebAuthenticationSession: Safari'nin Google
/// oturumu kullanılır), PKCE ve Google Cloud'daki iOS istemcisinin ters kimliğine dönen adresle; izin yalnızca
/// drive.appdata. Belirteçler ve istemci GoogleDriveAuth'ta (uzantıyla ortak): uzun süreli belirteç ve erişim belirteci
/// Anahtar Zinciri'nde, kasa kilitliyken ve arka planda da okunur. Arayüze yalnızca bir saatlik erişim belirteci ve bitiş
/// anı gider (uzantının ya da arka plan yenilemesinin aldığı belirteç de: süresi dolmadıkça yenisi istenmez).
@objc(GoogleDrivePlugin)
public class GoogleDrivePlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "GoogleDrivePlugin"
    public let jsName = "GoogleDrive"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "token", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
    ]

    private var session: ASWebAuthenticationSession?

    /// Google'ın girişi iPhone'da sistemin web oturumuyla, ek hizmet istemez: her zaman kullanılabilir.
    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": true])
    }

    /// Kullanıcı açınca: Google'ın hesap ve izin ekranı sistem penceresinde.
    @objc func connect(_ call: CAPPluginCall) {
        let verifier = Self.randomUrlSafe(32)
        let challenge = Self.base64Url(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = Self.randomUrlSafe(16)
        var components = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        components.queryItems = [
            URLQueryItem(name: "client_id", value: GoogleDriveAuth.clientId),
            URLQueryItem(name: "redirect_uri", value: GoogleDriveAuth.redirectUri),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: GoogleDriveAuth.scope),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            // Uzun süreli belirteç her bağlanışta verilsin
            URLQueryItem(name: "prompt", value: "consent"),
        ]
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: components.url!, callbackURLScheme: GoogleDriveAuth.callbackScheme) { url, error in
                self.session = nil
                let items = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                guard error == nil, items.first(where: { $0.name == "state" })?.value == state,
                      let code = items.first(where: { $0.name == "code" })?.value else {
                    return call.reject("Google Drive izni verilmedi.", "iptal")
                }
                Task { @MainActor in
                    do {
                        call.resolve(Self.result(try await GoogleDriveAuth.exchange(code: code, verifier: verifier)))
                    } catch {
                        call.reject(error.localizedDescription, "drive-hesap")
                    }
                }
            }
            session.presentationContextProvider = self
            // Safari'nin Google oturumu kullanılsın: girişliyse yalnızca hesap seçilir
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() { call.reject("Google girişi açılamadı.") }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    /// Sorulmadan: bağlıysa erişim belirteci, değilse ya da izin kaldırıldıysa 'drive-hesap'. stale: reddedilen belirteç.
    @objc func token(_ call: CAPPluginCall) {
        let stale = call.getString("stale")
        Task {
            do {
                guard let token = try await GoogleDriveAuth.accessToken(stale: stale) else {
                    return call.reject("Google Drive bağlı değil.", "drive-hesap")
                }
                call.resolve(Self.result(token))
            } catch let error as GoogleDriveAuth.OAuthError where error.code == "invalid_grant" {
                // İzin Google hesabından kaldırıldı: yeniden bağlanmak gerekir
                call.reject(error.localizedDescription, "drive-hesap")
            } catch {
                // Ağ hatası geçicidir: bağlantı koptu sayılmaz
                call.reject(error.localizedDescription)
            }
        }
    }

    /// İzin Google'da geri alınır (ağ yoksa belirteç yine silinir).
    @objc func disconnect(_ call: CAPPluginCall) {
        Task {
            await GoogleDriveAuth.revoke()
            call.resolve()
        }
    }

    /// Belirteç ve bitiş anı (ms): arayüz süresi dolana kadar kullanır.
    private static func result(_ token: GoogleDriveAuth.Token) -> [String: Any] {
        ["token": token.value, "expiresAt": Int((token.expiresAt.timeIntervalSince1970 * 1000).rounded())]
    }

    private static func randomUrlSafe(_ count: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return base64Url(Data(bytes))
    }

    private static func base64Url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
