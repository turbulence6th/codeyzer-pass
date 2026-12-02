import Foundation

/// Google Drive'ın erişim belirteci (bir saat geçerli) ve bitiş anı.
public struct AccessToken: Codable, Equatable, Sendable {
    public let value: String
    public let expiresAt: Date

    public init(value: String, expiresAt: Date) {
        self.value = value
        self.expiresAt = expiresAt
    }
}

/// Erişim belirtecinin ortak önbelleği (inceleme bulgusu O5): iPhone'da uygulama, otomatik doldurma uzantısı ve arka plan
/// yenilemesi aynı belirteci kullanır (Anahtar Zinciri'nde, uzun süreli belirteç gibi doğrulamasız okunur). Süresi
/// dolmadıkça ve Google reddetmedikçe yenisi istenmez; önceden her bakışta Google'dan yeni belirteç isteniyordu.
public struct AccessTokenCache {
    /// Süresinin son dakikasındaki belirteç kullanılmaz: istek yoldayken geçersizleşmesin.
    public static let margin: TimeInterval = 60

    private let load: () -> AccessToken?
    private let save: (AccessToken?) -> Void

    public init(load: @escaping () -> AccessToken?, save: @escaping (AccessToken?) -> Void) {
        self.load = load
        self.save = save
    }

    /// Saklanan belirteç geçerliyse o, değilse `refresh`'in verdiği (saklanır). `stale`: Google'ın reddettiği belirteç;
    /// saklanan oysa yenisi istenir, başka bir süreç yenisini çoktan aldıysa onunki kullanılır. `refresh` nil verirse
    /// (Drive'a bağlı değil) saklanan silinir; hata olduğu gibi yukarı çıkar, saklanana dokunulmaz (ağ hatası geçicidir).
    public func token(stale: String? = nil, now: Date = Date(), refresh: () async throws -> AccessToken?) async throws -> AccessToken? {
        if let stored = load(), stored.value != stale, stored.expiresAt.timeIntervalSince(now) >= Self.margin {
            return stored
        }
        let fresh = try await refresh()
        save(fresh)
        return fresh
    }

    /// Yeni girişin belirteci saklananın yerine geçer (başka bir hesapla bağlanılmış olabilir).
    public func store(_ token: AccessToken) {
        save(token)
    }
}
