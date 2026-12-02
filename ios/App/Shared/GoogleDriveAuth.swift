import CodeyzerKasa
import Foundation

/// Google Drive girişinin uygulama ve otomatik doldurma uzantısı arasında ortak kısmı: Google Cloud'daki iOS istemcisi,
/// belirteç istekleri ve Anahtar Zinciri'ndeki belirteçler (ilk kilit açılışından sonra doğrulamasız okunur, ağ sırları
/// gibi): uzun süreli belirteç ve bir saatlik erişim belirteci. Erişim belirteci uygulama, uzantı ve arka plan yenilemesi
/// arasında ortaktır, süresi dolmadıkça yenisi istenmez (AccessTokenCache; inceleme bulgusu O5). Giriş penceresi
/// uygulamada (GoogleDrivePlugin), arka planda bakmak DriveInbox'ta.
enum GoogleDriveAuth {
    /// iOS istemcisinin secret'ı yoktur: güvenlik PKCE'den gelir. Dönüş adresi kimliğin tersidir.
    static let clientId = "887211666915-7sha9bl0qk269fr2rci70g0ha64arjia.apps.googleusercontent.com"
    static let callbackScheme = "com.googleusercontent.apps.887211666915-7sha9bl0qk269fr2rci70g0ha64arjia"
    static let redirectUri = "\(callbackScheme):/oauth2redirect"
    static let scope = "https://www.googleapis.com/auth/drive.appdata"
    private static let tokenUrl = URL(string: "https://oauth2.googleapis.com/token")!
    private static let revokeUrl = URL(string: "https://oauth2.googleapis.com/revoke")!
    private static let refreshKey = "google-drive"
    private static let accessKey = "google-drive.erisim"

    struct OAuthError: LocalizedError {
        let code: String?
        var errorDescription: String? {
            code == "invalid_grant" ? "Google Drive bağlantısı koptu: yeniden bağlan." : "Google isteği reddetti."
        }
    }

    typealias Token = AccessToken

    private static let cache = AccessTokenCache(
        load: {
            ((try? VaultStore.loadBackgroundSecret(accessKey)) ?? nil).flatMap { try? JSONDecoder().decode(Token.self, from: Data($0.utf8)) }
        },
        save: { token in
            guard let token, let data = try? JSONEncoder().encode(token) else {
                try? VaultStore.removeSecret(accessKey)
                return
            }
            try? VaultStore.saveSecret(accessKey, String(decoding: data, as: UTF8.self), background: true)
        }
    )

    static var isConnected: Bool {
        ((try? VaultStore.loadBackgroundSecret(refreshKey)) ?? nil) != nil
    }

    /// Giriş penceresinden dönen kod: uzun süreli belirteç saklanır, erişim belirteci döner.
    static func exchange(code: String, verifier: String) async throws -> Token {
        let body = try await post(tokenUrl, [
            "client_id": clientId, "code": code, "code_verifier": verifier,
            "grant_type": "authorization_code", "redirect_uri": redirectUri,
        ])
        guard let refresh = body["refresh_token"] as? String else { throw OAuthError(code: "refresh_token yok") }
        try VaultStore.saveSecret(refreshKey, refresh, background: true)
        let access = try token(from: body)
        cache.store(access)
        return access
    }

    /// Bağlıysa erişim belirteci (saklanan geçerliyse o, değilse Google'dan yenisi), değilse nil. `stale`: Google'ın
    /// reddettiği belirteç. İzin Google hesabından kaldırıldıysa belirteçler silinir ve OAuthError(invalid_grant)
    /// fırlatılır; ağ hatası olduğu gibi yukarı çıkar (geçicidir).
    static func accessToken(stale: String? = nil) async throws -> Token? {
        guard let refresh = try VaultStore.loadBackgroundSecret(refreshKey) else { return nil }
        do {
            return try await cache.token(stale: stale) {
                try token(from: await post(tokenUrl, ["client_id": clientId, "refresh_token": refresh, "grant_type": "refresh_token"]))
            }
        } catch let error as OAuthError where error.code == "invalid_grant" {
            try? VaultStore.removeSecret(refreshKey)
            try? VaultStore.removeSecret(accessKey)
            throw error
        }
    }

    /// İzin Google'da geri alınır (ağ yoksa belirteçler yine silinir).
    static func revoke() async {
        if let refresh = try? VaultStore.loadBackgroundSecret(refreshKey) {
            _ = try? await post(revokeUrl, ["token": refresh])
        }
        try? VaultStore.removeSecret(refreshKey)
        try? VaultStore.removeSecret(accessKey)
    }

    private static func token(from body: [String: Any]) throws -> Token {
        guard let value = body["access_token"] as? String else { throw OAuthError(code: nil) }
        let seconds = (body["expires_in"] as? NSNumber)?.doubleValue ?? 3600
        return Token(value: value, expiresAt: Date().addingTimeInterval(seconds))
    }

    private static func post(_ url: URL, _ form: [String: String]) async throws -> [String: Any] {
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(form.map { "\($0.key)=\(formEncode($0.value))" }.joined(separator: "&").utf8)
        let (data, response) = try await URLSession.shared.data(for: request)
        let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw OAuthError(code: body["error"] as? String)
        }
        return body
    }

    private static func formEncode(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }
}
