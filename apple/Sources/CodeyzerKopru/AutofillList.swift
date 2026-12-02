import Foundation

/// Mac otomatik doldurma uzantısının listesi: siteye uyan hesaplar üstte, diğerleri altta, arama bütün kasada; arama
/// kutusunda Enter'ın seçeceği hesap da burada (inceleme bulgusu O9). Hesaplar isteğe uyanlardır (parola isteğinde
/// parolası, kod isteğinde kodu olanlar) ve başlığa göre sıralı gelir.
public enum AutofillList {
    public struct Section: Identifiable, Equatable {
        public let title: String
        public let accounts: [AutofillAccount]
        public var id: String { title }

        public init(title: String, accounts: [AutofillAccount]) {
            self.title = title
            self.accounts = accounts
        }
    }

    /// Arama yazılmışsa bütün kasadaki sonuçlar; yazılmamışsa siteye uyanlar ("github.com için") ve diğerleri, siteye uyan
    /// yoksa "Tüm hesaplar".
    public static func sections(_ accounts: [AutofillAccount], query: String, siteName: String?) -> [Section] {
        let query = query.trimmingCharacters(in: .whitespaces)
        if !query.isEmpty {
            let results = accounts.filter { account in
                [account.title, account.host ?? "", account.username].contains {
                    $0.range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) != nil
                }
            }
            return [Section(title: Loc.t("Sonuçlar"), accounts: results)]
        }
        let site = accounts.filter(\.matched)
        let others = accounts.filter { !$0.matched }
        if site.isEmpty { return [Section(title: Loc.t("Tüm hesaplar"), accounts: accounts)] }
        let title = siteName.map { Loc.t("{site} için", ["site": $0]) } ?? Loc.t("Bu site için")
        return others.isEmpty
            ? [Section(title: title, accounts: site)]
            : [Section(title: title, accounts: site), Section(title: Loc.t("Diğer hesaplar"), accounts: others)]
    }

    /// Arama kutusunda Enter: arama yazılmışsa ilk sonuç, yazılmamışsa siteye uyan ilk hesap. Siteye uyan hesap yokken bir
    /// şey seçilmez: liste o zaman bütün kasadır ve alışkanlıkla basılan Enter, alfabedeki ilk hesabı (ör. Adobe) kaydı
    /// olmayan siteye (`paypa1.com` gibi bir oltalama sayfasına) veriyordu.
    public static func enterChoice(_ accounts: [AutofillAccount], query: String) -> AutofillAccount? {
        let query = query.trimmingCharacters(in: .whitespaces)
        if query.isEmpty { return accounts.first(where: \.matched) }
        return sections(accounts, query: query, siteName: nil).first?.accounts.first
    }
}
