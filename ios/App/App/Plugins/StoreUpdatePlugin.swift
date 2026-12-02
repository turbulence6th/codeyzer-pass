import Capacitor
import Foundation
import UIKit

/// Yeni sürüm denetimi, iPhone (arayüzde StoreUpdate; DUYURU_BILDIRIMLERI.md 17): App Store'da yayındaki sürüm, GitHub'daki son
/// sürümün ortak sürüm dosyasından (`surumler.json` › appStore) okunur; masaüstü de güncellemesini aynı yerden denetler.
/// Dosyayı mağaza yeni sürümü onaylayınca biz güncelleriz: onaydan önce kimseye "yeni sürüm var" denmez. Dosya yalnız sürüm
/// numarası taşır; "Güncelle" her zaman aşağıdaki sabit App Store sayfasını açar. Kurulu sürümle karşılaştırma arayüzde
/// (src/services/update/storeUpdateService.ts). İstekte hesap, çerez ve cihaza özgü kimlik yok, cevap önbelleğe yazılmaz;
/// arka plan işi yok, yalnız arayüz sorunca çalışır.
@objc(StoreUpdatePlugin)
public class StoreUpdatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreUpdatePlugin"
    public let jsName = "StoreUpdate"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
    ]

    /// Ortak sürüm dosyası: yayın deposunun (desktop/package.json › build.publish) son sürümünde. Test adresi depoyla kilitler.
    static let versionsUrl = URL(string: "https://github.com/turbulence6th/codeyzer-pass/releases/latest/download/surumler.json")!
    /// Dosyada bu mağazanın satırı.
    static let storeKey = "appStore"
    /// App Store'daki sayfa (magaza/app-store.md; sitenin indirme bağlantısı da bu).
    static let pageUrl = URL(string: "https://apps.apple.com/app/id6829391247")!
    private static let maxBytes = 64 * 1024

    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 15
        configuration.httpAdditionalHeaders = ["User-Agent": "codeyzer-pass"]
        return URLSession(configuration: configuration)
    }()

    /// App Store'dan ya da TestFlight'tan kurulan uygulama her zaman denetlenebilir.
    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": true])
    }

    /// found: App Store'da yayındaki sürüm; none: dosya ya da bu mağazanın satırı yok (henüz yayımlanmadı); error: istek düştü.
    @objc func check(_ call: CAPPluginCall) {
        session.dataTask(with: Self.versionsUrl) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode
            guard error == nil, let data, data.count <= Self.maxBytes else { return call.resolve(["state": "error"]) }
            if status == 404 { return call.resolve(["state": "none"]) }
            guard status == 200, let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                return call.resolve(["state": "error"])
            }
            guard let version = object[Self.storeKey] as? String, Self.isVersion(version) else { return call.resolve(["state": "none"]) }
            call.resolve(["state": "found", "version": version])
        }.resume()
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.open(Self.pageUrl) { opened in
                opened ? call.resolve() : call.reject("App Store açılamadı.", "magaza-yok")
            }
        }
    }

    /// Noktalı sayılar (4.0.1); dosyadan başka bir şey arayüze geçmez.
    static func isVersion(_ text: String) -> Bool {
        text.count <= 32 && text.range(of: "^[0-9]+(\\.[0-9]+){0,3}$", options: .regularExpression) != nil
    }
}
