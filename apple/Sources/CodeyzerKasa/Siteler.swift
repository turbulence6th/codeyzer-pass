import Foundation

/// Kayıt edilebilir alan adı, Public Suffix List'le (özel bölüm dahil): uygulamadaki siteOf'un (src/app/recordView.ts, tldts)
/// ve Android'deki listenin (android/.../autofill/Sites.kt) kuralı. accounts.github.com ile github.com aynı sitedir;
/// herkesin alt alan adı aldığı ortak alanlarda (github.io, vercel.app, blogspot.com) her alt alan ayrı sitedir:
/// deniz.github.io'nun parolası kotu.github.io'da önerilmez. Önceden son iki etiketle (kısa bir ikinci düzey listesiyle)
/// yaklaşılıyordu, deniz.github.io github.io sayılıyordu (inceleme bulgusu O2).
///
/// Liste Android'deki dosyanın aynısıdır (OrtakSonekListesi.swift; scripts/android-listeleri.mjs ikisini birlikte yazar,
/// testler aynı olduklarını denetler): punycode'a çevrilmiş, bayt sırasıyla dizilmiş kurallar, satır başına bir kural
/// ("!www.ck" istisna, "*.ck" joker). Liste ayrıştırılmaz, kural baytların üstünde ikili aramayla bulunur.
public struct PublicSuffixList: Sendable {
    private static let newline = UInt8(ascii: "\n")
    private let rules: [UInt8]
    /// Baştaki açıklama boş satırla biter, kurallar ondan sonradır.
    private let start: Int

    public init(rules: [UInt8]) {
        self.rules = rules
        start = Self.headerEnd(rules)
    }

    /// Paketteki liste: ilk kullanımda bir kez kopyalanır (150 KB).
    public static let shared = PublicSuffixList(rules: bundled.withUTF8Buffer { Array($0) })

    /// Sayfanın ya da kaydın sitesi: kayıt edilebilir alan adı; yoksa (IP, localhost, ortak sonekin kendisi) adın kendisi.
    public func site(_ host: String) -> String {
        guard let name = Self.normalize(host) else { return host.lowercased() }
        return registrable(name) ?? name
    }

    /// Ortak sonek ve bir etiket daha ("giris.isbank.com.tr" → "isbank.com.tr"); IP adresi ya da kendisi ortak sonekse nil.
    public func registrableDomain(_ host: String) -> String? {
        Self.normalize(host).flatMap(registrable)
    }

    /// Adres (kaydın ya da sayfanın alan adı) bu sitenin mi. Site adın sonu değilse listeye hiç bakılmaz: liste açılınca
    /// bütün kasa denetlenir.
    public func isSite(_ site: String, of host: String?) -> Bool {
        guard let host, let name = Self.normalize(host), let site = Self.normalize(site) else { return false }
        guard name == site || name.hasSuffix("." + site) else { return false }
        return (registrable(name) ?? name) == site
    }

    private func registrable(_ name: String) -> String? {
        if Self.isAddress(name) { return nil }
        let labels = name.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
        if labels.contains(where: \.isEmpty) { return nil }
        // Listede kural yoksa son etiket ("*" kuralı)
        let suffix = listedSuffix(labels) ?? 1
        guard labels.count > suffix else { return nil }
        return labels.suffix(suffix + 1).joined(separator: ".")
    }

    /// Listedeki kuralın tuttuğu ortak sonekin etiket sayısı: istisna kuralı her şeyden önce gelir ve bir etiket kısalır
    /// ("!www.ck"), sonra en uzun kural ("*.ck" her etiketi tutar); hiçbiri tutmazsa nil.
    private func listedSuffix(_ labels: [String]) -> Int? {
        let tails = labels.indices.map { labels[$0...].joined(separator: ".") }
        for (index, tail) in tails.enumerated() where listed("!" + tail) {
            return labels.count - index - 1
        }
        for (index, tail) in tails.enumerated() {
            if listed(tail) { return labels.count - index }
            if index + 1 < tails.count, listed("*." + tails[index + 1]) { return labels.count - index }
        }
        return nil
    }

    /// Kural listede mi: ortadaki satırın başı ve sonu bulunur, karşılaştırmaya göre yarısı atılır.
    private func listed(_ rule: String) -> Bool {
        let key = Array(rule.utf8)
        var low = start
        var high = rules.count
        while low < high {
            var lineStart = (low + high) / 2
            while lineStart > low, rules[lineStart - 1] != Self.newline { lineStart -= 1 }
            var lineEnd = lineStart
            while lineEnd < high, rules[lineEnd] != Self.newline { lineEnd += 1 }
            let order = compare(key, from: lineStart, to: lineEnd)
            if order < 0 {
                high = lineStart
            } else if order > 0 {
                low = lineEnd + 1
            } else {
                return true
            }
        }
        return false
    }

    private func compare(_ key: [UInt8], from: Int, to: Int) -> Int {
        let length = to - from
        for index in 0..<min(key.count, length) {
            let difference = Int(key[index]) - Int(rules[from + index])
            if difference != 0 { return difference }
        }
        return key.count - length
    }

    private static func headerEnd(_ rules: [UInt8]) -> Int {
        guard rules.first == UInt8(ascii: "/") else { return 0 }
        for index in 1..<rules.count where rules[index] == newline && rules[index - 1] == newline {
            return index + 1
        }
        return rules.count
    }

    private static func normalize(_ host: String) -> String? {
        var name = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        while name.hasSuffix(".") { name.removeLast() }
        if name.isEmpty { return nil }
        return name.unicodeScalars.allSatisfy(\.isASCII) ? name : ascii(name)
    }

    /// Türkçe ya da başka yazıdaki adlar punycode'la karşılaştırılır: tarayıcı sayfanın adını öyle verir, liste de öyledir;
    /// kayıtta Türkçe yazılmış olabilir, iOS 17 ve sonrasında URLComponents.host da Türkçe verir. Çeviri Foundation'ın
    /// (IDNA, uygulamadaki URL ile aynı sonuç); adda adresin başka parçaları varsa çevrilmez.
    private static func ascii(_ name: String) -> String? {
        guard name.rangeOfCharacter(from: CharacterSet(charactersIn: "/?#@:[]%\\")) == nil,
              let encoded = URLComponents(string: "https://\(name)")?.encodedHost?.lowercased(),
              !encoded.isEmpty, encoded.unicodeScalars.allSatisfy(\.isASCII) else { return nil }
        return encoded
    }

    /// IPv4 (dört sayı) ya da IPv6 (iki nokta üst üste): alan adı değil.
    private static func isAddress(_ name: String) -> Bool {
        if name.contains(":") { return true }
        let parts = name.split(separator: ".", omittingEmptySubsequences: false)
        return parts.count == 4 && parts.allSatisfy { part in (1...3).contains(part.count) && part.allSatisfy { $0.isASCII && $0.isNumber } }
    }
}

/// iPhone otomatik doldurma uzantısının site kuralları (inceleme bulgusu O2): listenin üstündeki "github.com için"
/// bölümü, öneri deposuna yazılan site ve öneri seçilince doldurulacak kayıt. Uygulamadaki src/app/autofill.ts ile aynı
/// kural (siteOf): uygulama kilit açılınca bütün önerileri yeniden yazar, uzantı mektupla gelen hesapları ekler.
/// Parola önerisinin sitesi ve öneride görünen adı (AutofillSite.password).
public struct PasswordSuggestion: Equatable {
    public let site: String
    public let user: String

    public init(site: String, user: String) {
        self.site = site
        self.user = user
    }
}

public enum AutofillSite {
    /// Sayfanın siteleri: sistemin verdiği adreslerin ve alan adlarının (geçiş anahtarında sitenin kimliği de) siteleri.
    public static func sites(_ hosts: [String]) -> Set<String> {
        Set(hosts.map(PublicSuffixList.shared.site))
    }

    /// Sayfanın alan adları (bağlı sitelerin eşleşmesi alan adıyla: Apple'ın yalnız alt alanını yazdığı ad, 6.15): küçük harfle,
    /// sondaki nokta ve baştaki www. atılarak.
    public static func pages(_ hosts: [String]) -> Set<String> {
        Set(hosts.compactMap { host in
            var name = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            while name.hasSuffix(".") { name.removeLast() }
            if name.hasPrefix("www.") { name.removeFirst(4) }
            return name.isEmpty ? nil : name
        })
    }

    /// Sitesi sayfanın sitelerinden biri olan kayıtlar (sıra korunur), sonra bağlı sitelerin kayıtları (CHROME_EKLENTISI.md
    /// 6.15; listede kaydın kendi sitesiyle gösterilir, isLinked). pages: sayfanın alan adları (pages(_:)).
    public static func matching(_ credentials: [VaultEntry], pages: Set<String>) -> [VaultEntry] {
        let list = PublicSuffixList.shared
        let sites = Set(pages.map(list.site))
        let own = credentials.filter { credential in sites.contains { list.isSite($0, of: credential.host) } }
        let ids = Set(own.map(\.id))
        return own + credentials.filter { !ids.contains($0.id) && isLinked($0, pages: pages) }
    }

    /// Kaydın alan adı sayfanın alan adlarından birine bağlı (aynı site değil; CHROME_EKLENTISI.md 6.15).
    public static func isLinked(_ credential: VaultEntry, pages: Set<String>) -> Bool {
        guard let host = credential.host else { return false }
        let list = PublicSuffixList.shared
        if pages.contains(where: { list.isSite(list.site($0), of: host) }) { return false }
        return pages.contains { LinkedSites.shared.linked(record: host, page: $0) }
    }

    /// Bağlı sitelerin önerileri (iPhone'un öneri deposu alan adıyla eşleştirir): öneri kaydın önerilebileceği her bağlı alan
    /// adıyla da yazılır, görünen adın yanında kaydın kendi sitesiyle ("oyuncu · steampowered.com"). Bağlı alan kaydın alan
    /// adına (host) göre bulunur; Apple yalnız alt alanı yazdıysa öneri o alanla yazılır (verify.salesforce.com: iOS öneriyi
    /// alanın alt alanlarında da gösterir, salesforce.com'la yazılsa her kiracıda çıkardı). Uygulamadaki src/app/autofill.ts ›
    /// linkedIdentities ile aynı.
    public static func linked(_ suggestion: PasswordSuggestion, host: String?) -> [PasswordSuggestion] {
        guard let host else { return [] }
        return LinkedSites.shared.targets(host).map { PasswordSuggestion(site: $0, user: "\(suggestion.user) · \(suggestion.site)") }
    }

    /// Listeden seçilen hesap sayfanın sitesine uymuyor (inceleme bulgusu H5; Chrome eklentisinin kuralı, src/ui/fillNotice.ts):
    /// site biliniyorsa ve hesap sitenin eşleşenleri arasında değilse sayfa o sitenin taklidi olabilir, doldurmadan önce
    /// sorulur. Oltalama sayfasında öneri çıkmaz; arama bu korumayı sessizce aşmasın.
    public static func needsConfirm(_ credential: VaultEntry, matched: [VaultEntry], sites: Set<String>) -> Bool {
        !sites.isEmpty && !matched.contains { $0.id == credential.id }
    }

    /// Parola önerisi (ASPasswordCredentialIdentity): kayıt edilebilir alan adı ve öneride görünen ad. Kullanıcı adı olmayan
    /// kayıtta (yalnız parolalı, banka PIN'i gibi) ad kaydın adıdır: boş kullanıcı adı öneri şeridinde boş görünürdü. Parola
    /// öneriye girmez; öneri seçilince uzantı kaydı kimliğiyle açar, kutuya kaydın kendi kullanıcı adını yazar. Adresi ya da
    /// parolası olmayan kayıtta nil (uygulamadaki src/app/autofill.ts › passwordLabel ile aynı kural).
    public static func password(for credential: VaultEntry) -> PasswordSuggestion? {
        guard credential.hasPassword, let site = suggestion(for: credential) else { return nil }
        return PasswordSuggestion(site: site, user: credential.username.isEmpty ? credential.title : credential.username)
    }

    /// Öneri deposuna yazılacak site; adresi olmayan kayıtta nil. iOS öneriyi bu alan adında ve alt alanlarında gösterir.
    public static func suggestion(for credential: VaultEntry) -> String? {
        credential.host.map(PublicSuffixList.shared.site)
    }

    /// Öneri seçildi (domain: önerinin alan adı): kaydı hâlâ önerinin sitesindeyse ya da ona bağlı sitedeyse (6.15; öneride
    /// kaydın sitesi yazıyordu) o kayıt sorulmadan doldurulur. Değilse
    /// nil, liste açılır: öneri önceki sürümün yaklaşık alan adıyla yazılmış (github.io; iOS onu kotu.github.io'da da
    /// gösterir) ya da kaydın adresi öneri yazıldıktan sonra başka cihazda değişmiş olabilir.
    public static func suggested(_ id: String, domain: String?, in credentials: [VaultEntry]) -> VaultEntry? {
        guard let domain, let credential = credentials.first(where: { $0.id == id }) else { return nil }
        let list = PublicSuffixList.shared
        return list.isSite(list.site(domain), of: credential.host) || isLinked(credential, pages: pages([domain])) ? credential : nil
    }
}
