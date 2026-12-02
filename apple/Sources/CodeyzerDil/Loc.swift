import Foundation

/// Yerel arayüzlerin dil desteği (AGENTS.md 16; uygulamanın `src/i18n`'iyle aynı düzen, Codeyzer Screen'in Swift `Loc`'u):
/// Türkçe metnin kendisi anahtardır ve çağrı yerinde durur (`Loc.t("Kasa kilitli")`), İngilizcesi `enCatalog`'da.
/// `{ad}` jetonları değerleriyle değişir. Kullananlar: iPhone'un ve Mac'in otomatik doldurma uzantıları, ortak paketin
/// gösterilen metinleri (liste başlıkları, kaydın adsız başlığı). Kataloğun kapsaması ve jeton eşliği
/// `src/__tests__/i18n/yerel.test.ts`'te denetlenir.
public enum Loc {
    /// Arayüzün dili: "tr" ya da "en". Varsayılanı sistemin ilk dilidir; iPhone uzantısı açılışta uygulamanın dil
    /// ayarını uygular (`resolve(setting:system:)`).
    public static var locale = resolve(Locale.preferredLanguages.first ?? "en")

    /// Dilin alt etiketi Türkçeyse Türkçe, değilse İngilizce (uygulamanın `resolveLocale`'iyle aynı kural).
    public static func resolve(_ language: String) -> String {
        language.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" }).first == "tr" ? "tr" : "en"
    }

    /// Uygulamanın Ayarlar › Dil seçimi (`codeyzer.ayarlar` › language: system, tr, en) varsa o, yoksa sistemin dili.
    public static func resolve(setting: String?, system: String) -> String {
        if let setting, setting == "tr" || setting == "en" { return setting }
        return resolve(system)
    }

    /// Uygulamanın ayar dosyasındaki (JSON) dil seçimi; okunamazsa nil.
    public static func languageSetting(json: String?) -> String? {
        guard let data = json?.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return nil }
        return object["language"] as? String
    }

    public static func t(_ key: String, _ params: [String: String] = [:]) -> String {
        interpolate(locale == "tr" ? key : (enCatalog[key] ?? key), params)
    }

    static func interpolate(_ text: String, _ params: [String: String]) -> String {
        params.reduce(text) { result, item in result.replacingOccurrences(of: "{\(item.key)}", with: item.value) }
    }
}
