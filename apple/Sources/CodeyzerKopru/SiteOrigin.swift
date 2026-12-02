import Foundation

/// Sitenin hesapları sorulurken Mac uygulamasına giden adres: yalnız sayfanın kökeni (şema, alan adı, kapı). Uygulama
/// sadece siteye ve şifrelenmemiş bağlantıya bakar; tam adres (sorgu dizesindeki belirteçler) ona gitmez. Microsoft,
/// Okta ve SAML girişlerinin 2 KB'ı geçen adresleri isteği geçersiz kılıyordu (inceleme bulgusu C3). Chrome eklentisinin
/// karşılığı `pageOrigin` (src/services/desktopLink/protocol.ts).
public enum SiteOrigin {
    /// isURL: sistemin verdiği kimlik bir adres (`ASCredentialServiceIdentifier.type == .URL`); değilse alan adıdır ve
    /// https sayılır. Web adresi olmayan kimlik boş döner: site eşleşmesi olmaz, liste yine açılır.
    public static func of(_ identifier: String, isURL: Bool) -> String {
        guard isURL else { return "https://\(identifier)" }
        guard var components = URLComponents(string: identifier),
              let scheme = components.scheme?.lowercased(), scheme == "https" || scheme == "http",
              components.host?.isEmpty == false
        else { return "" }
        components.user = nil
        components.password = nil
        components.path = ""
        components.query = nil
        components.fragment = nil
        return components.string?.lowercased() ?? ""
    }
}
