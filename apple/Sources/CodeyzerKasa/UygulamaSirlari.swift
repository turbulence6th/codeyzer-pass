import Foundation

/// Web görünümünün (iPhone'daki Keychain eklentisi) ulaşabildiği sırlar: yalnız uygulamanın kendi adları (`codeyzer.<ad>`:
/// kasa anahtarları, ağ sırları). Yerel kodun öğeleri, örneğin Google'ın uzun süreli belirteci (`google-drive`,
/// doğrulamasız öğe), arayüzdeki bir açıktan sorusuz okunamaz, üstüne yazılamaz, silinemez (inceleme bulgusu G10).
public enum UygulamaSirlari {
    public static func adIzinli(_ ad: String) -> Bool {
        ad.range(of: #"^codeyzer\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*$"#, options: .regularExpression) != nil && ad.count <= 100
    }
}
