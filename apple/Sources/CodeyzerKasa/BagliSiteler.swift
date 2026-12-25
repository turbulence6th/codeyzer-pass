import Foundation

/// Kaydın sitesi sayfanınkiyle aynı (same) ya da bağlı listesinde (linked; öneride kaydın kendi sitesi gösterilir).
public enum SiteMatch: Equatable, Sendable {
    case same
    case linked
}

/// Bağlı siteler (CHROME_EKLENTISI.md 6.15): aynı hesap sistemini paylaşan siteler, Apple'ın açık listesinden (MIT). Liste
/// uzantının içindedir (BagliSitelerListesi.swift, Android'deki assets/linked_sites.json'ın aynısı; scripts/bagli-siteler.mjs
/// yazar), indirilmez. Uygulamadaki src/app/linkedSites.ts'in ve Android'deki LinkedSites.kt'nin kuralı, aynı örneklerle
/// (test-verileri/bagli-siteler/eslesme.json):
/// - shared: grubun her sitesinin hesabı öbürlerinde önerilir,
/// - oneWay: from'daki sitenin hesabı to'dakinde önerilir, tersi değil.
/// Adlar kayıt edilebilir alan adıdır (PublicSuffixList.site; sitenin her alt alanı uyar); başında "=" olan ad Apple'ın yalnız
/// o alt alanını yazdığı addır (=verify.salesforce.com): sayfada o alan ve alt alanları uyar, kayıtta kaydın alanı o alan ya da
/// alt alanı olmalı; sitenin geri kalanı (evilcorp.my.salesforce.com) uymaz. Aynı site her zaman aynıdır: liste yalnız
/// eşdeğerlik ekler, alt alan ve ortak sonek kuralları değişmez. Okunamayan liste boş sayılır: uzantı düşmez, yalnız bağlı
/// siteler önerilmez.
public struct LinkedSites: Sendable {
    /// Kaydın listedeki adı → önerilebileceği adlar.
    private let reach: [String: Set<String>]

    public init(json: Data) {
        var reach: [String: Set<String>] = [:]
        func add(_ from: String, _ to: String) {
            guard from != to, !from.isEmpty, !to.isEmpty else { return }
            reach[from, default: []].insert(to)
        }
        let root = (try? JSONSerialization.jsonObject(with: json)) as? [String: Any] ?? [:]
        for group in root["shared"] as? [[String]] ?? [] {
            for from in group { for to in group { add(from.lowercased(), to.lowercased()) } }
        }
        for link in root["oneWay"] as? [[String: Any]] ?? [] {
            let targets = link["to"] as? [String] ?? []
            for from in link["from"] as? [String] ?? [] { for to in targets { add(from.lowercased(), to.lowercased()) } }
        }
        self.reach = reach
    }

    /// Paketteki liste: ilk kullanımda bir kez okunur (40 KB).
    public static let shared = LinkedSites(json: bundled.withUTF8Buffer { Data($0) })

    /// Kaydın alan adı (record) sayfanınkine (page) uyuyor mu; uymuyorsa nil.
    public func match(record: String, page: String) -> SiteMatch? {
        guard let record = Self.place(record), let page = Self.place(page) else { return nil }
        if record.site == page.site { return .same }
        let linked = record.names.contains { name in reach[name].map { targets in page.names.contains(where: targets.contains) } ?? false }
        return linked ? .linked : nil
    }

    /// Kaydın sitesi sayfanınkine bağlı (aynı değil).
    public func linked(record: String, page: String) -> Bool {
        match(record: record, page: page) == .linked
    }

    /// Kaydın (alan adı) önerilebileceği bağlı alan adları, sıralı; kaydın kendi sitesindekiler hariç.
    public func targets(_ record: String) -> [String] {
        guard let place = Self.place(record) else { return [] }
        let hosts = place.names.flatMap { reach[$0] ?? [] }.map { $0.hasPrefix("=") ? String($0.dropFirst()) : $0 }
        return Set(hosts).filter { $0 != place.site && !$0.hasSuffix("." + place.site) }.sorted()
    }

    /// Alanın sitesi ve listedeki adları: site ve siteden uzun her son eki "=" ile (giris.verify.salesforce.com →
    /// salesforce.com, =verify.salesforce.com, =giris.verify.salesforce.com). Alan sitesiyle bitmiyorsa yalnız site.
    private static func place(_ host: String) -> (site: String, names: [String])? {
        var name = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        while name.hasSuffix(".") { name.removeLast() }
        if name.hasPrefix("www.") { name.removeFirst(4) }
        if name.isEmpty { return nil }
        let site = PublicSuffixList.shared.site(name)
        if site.isEmpty { return nil }
        var names = [site]
        var tail = name
        while tail != site, tail.hasSuffix("." + site), let dot = tail.firstIndex(of: ".") {
            names.append("=" + tail)
            tail = String(tail[tail.index(after: dot)...])
        }
        return (site, names)
    }
}
