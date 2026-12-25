import Foundation

/// Mac otomatik doldurma uzantısının listesindeki hesap (uygulamanın `hesaplar` cevabı): parola ve kod anahtarı gelmez,
/// sadece olup olmadıkları; simge de gelmez.
public struct AutofillAccount: Identifiable, Equatable {
    public let id: String
    public let title: String
    public let username: String
    /// Kaydın adresindeki alan adı (listede gösterilir).
    public let host: String?
    public let hasPassword: Bool
    public let hasCode: Bool
    /// Sayfanın sitesine uyuyor: uygulama Chrome eklentisinin eşleştirmesiyle (kayıt edilebilir alan adı) işaretler.
    public let matched: Bool
    /// Bağlı siteden uyuyor (CHROME_EKLENTISI.md 6.15; matched de işaretli): listede kaydın kendi alan adı yazılır.
    public let linked: Bool

    public init(id: String, title: String, username: String, host: String?, hasPassword: Bool, hasCode: Bool, matched: Bool, linked: Bool = false) {
        self.id = id
        self.title = title
        self.username = username
        self.host = host
        self.hasPassword = hasPassword
        self.hasCode = hasCode
        self.matched = matched
        self.linked = linked
    }
}

/// Mac uygulamasından gelen ret.
public enum DesktopFailure: LocalizedError, Equatable {
    /// Uygulama çalışmıyor.
    case notRunning
    case locked
    case refused(String)

    public var errorDescription: String? {
        switch self {
        case .notRunning: return Loc.t("Codeyzer Pass açık değil.")
        case .locked: return Loc.t("Kasa kilitli.")
        case let .refused(message): return message
        }
    }
}

/// Uzantının Mac uygulamasına istekleri (uzantıdaki `Desktop`; testlerde bellek). İstekler engelleyicidir.
public protocol AutofillDesktop {
    func status() throws -> (unlocked: Bool, deviceName: String)
    /// Bütün hesaplar; sites (sayfanın kökenleri) onlara uyanları işaretletir.
    func accounts(sites: [String]) throws -> [AutofillAccount]
    func credential(_ id: String) throws -> (user: String, password: String)
    /// Hesabın o anki doğrulama kodu; anahtar uygulamada kalır.
    func code(_ id: String) throws -> String
    /// Uygulama sistemin önerilerini ancak son yazma başarısızsa ya da eskiyse yeniden yazar. Cevabı beklenmez.
    func refreshStaleSuggestions()
}

/// Uzantının açılışı (inceleme bulgusu O6). Kasa kilitliyse kilit ekranı. Öneriden gelen istekte (pending) liste
/// alınmaz, o hesabın parolası ya da kodu istenir; hesap o arada silindiyse (ya da parolası, kodu kalmadıysa) liste
/// açılır. Liste tek istekle gelir, siteye uyanlar işaretli (site başına ayrı istek ve simgeler yok). Liste açılınca
/// önerileri yeniden yazdırmaya uygulama karar verir: her gösterimde yazmak Apple'ın öneri deposunu okuduğu ana denk
/// geliyordu ("database is locked").
public enum AutofillLoad: Equatable {
    case locked(device: String)
    case password(user: String, password: String)
    case code(String)
    case list([AutofillAccount])

    /// Uygulamalar birden çok alan adı bildirebilir; fazlası gönderilmez (uygulamanın sınırı: MAX_AUTOFILL_SITES).
    public static let maxSites = 16

    /// code: doğrulama kodu istendi (macOS 15, kod alanı); sites: sistemin verdiği kimliklerin kökenleri (SiteOrigin).
    public static func run(_ desktop: AutofillDesktop, code: Bool, sites: [String], pending: String?) throws -> AutofillLoad {
        let status = try desktop.status()
        guard status.unlocked else { return .locked(device: status.deviceName) }
        if let id = pending {
            do {
                if code { return .code(try desktop.code(id)) }
                let credential = try desktop.credential(id)
                return .password(user: credential.user, password: credential.password)
            } catch DesktopFailure.refused(_) {
                // Öneri artık olmayan bir hesaba ait: kullanıcı listeden seçer
            }
        }
        let accounts = try desktop.accounts(sites: origins(sites))
        desktop.refreshStaleSuggestions()
        return .list(accounts)
    }

    /// Boşlar (web adresi olmayan kimlik) ve tekrarlar atılır; sıra korunur, en çok maxSites.
    static func origins(_ sites: [String]) -> [String] {
        var seen = Set<String>()
        return Array(sites.filter { !$0.isEmpty && seen.insert($0).inserted }.prefix(maxSites))
    }
}
