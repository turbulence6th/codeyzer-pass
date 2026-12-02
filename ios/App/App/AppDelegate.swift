import Capacitor
import CodeyzerKasa
import UIKit
import WebKit

@UIApplicationMain
/// Uygulama düzeyindeki işler: arka plan yenilemesi kaydı ve iCloud bildirimleri. Pencere, kapak ve bağlantılar sahnede
/// (SceneDelegate).
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        refuseCookies()
        BackgroundPosta.register()
        // iCloud posta kutusunun sessiz bildirimleri için (kullanıcıya bildirim izni sorulmaz)
        application.registerForRemoteNotifications()
        IcloudInbox.subscribe()
        return true
    }

    /// Uygulamanın yerel HTTP'si (Capacitor; site simgesi istekleri, 3.11) çerez saklamaz ve göndermez. Capacitor cevabın
    /// çerezini paylaşılan depoya yazar, URLSession da sonraki istekte gönderir: site, simgesini isteyen telefonu tanırdı
    /// (inceleme bulgusu G7, ayrıca bulunan; bir iPhone'da 74 siteden 153 çerez birikmişti). Depo hiçbir çerezi kabul etmez.
    /// Capacitor'ın WebView gözlemcisi WebView'deki çerezleri bu kurala bakmadan yazar (`setCookie`): önceki sürümün
    /// WebView'e kopyaladıkları geri gelmesin diye o depo da boşaltılır. Uygulamanın kendisi çerez kullanmaz.
    private func refuseCookies() {
        HTTPCookieStorage.shared.cookieAcceptPolicy = .never
        HTTPCookieStorage.shared.removeCookies(since: .distantPast)
        WKWebsiteDataStore.default().removeData(ofTypes: [WKWebsiteDataTypeCookies], modifiedSince: .distantPast) {}
    }

    /// iCloud'un sessiz bildirimi: başka cihaz bu iPhone'un kutusuna mektup bıraktı; açılmadan gelen kutusuna alınır.
    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        guard IcloudInbox.isLetterNotification(userInfo) else { return completionHandler(.noData) }
        // Uygulama açıkken kutuyu arayüz boşaltır: kasa açıksa mektup hemen birleşir
        if application.applicationState == .active {
            NotificationCenter.default.post(name: IcloudPostaPlugin.incoming, object: nil)
            return completionHandler(.newData)
        }
        IcloudInbox.pull { added, complete in
            if complete { LetterFetchLog.shared.succeeded(.icloud) }
            completionHandler(added > 0 ? .newData : .noData)
        }
    }
}
