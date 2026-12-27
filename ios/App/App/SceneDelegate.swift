import Capacitor
import UIKit

/// Uygulamanın tek penceresi (Info.plist › UIApplicationSceneManifest; pencere Main.storyboard'dan kurulur). iOS 27 SDK'sı
/// sahne yaşam döngüsünü şart koşar: benimsemeyen uygulama açılışta durdurulur. Sahne düzeninde uygulama temsilcisinin
/// etkinlik ve arka plan yöntemleri çağrılmaz, bu yüzden gizlilik kapağı ve arka plan yenilemesi burada; eklentilerin
/// dinlediği UIApplication bildirimleri ise yine gelir.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        connectionOptions.urlContexts.forEach(open)
        connectionOptions.userActivities.forEach(continueActivity)
    }

    func sceneWillResignActive(_ scene: UIScene) {
        PrivacyCover.show(over: window, duringAuthentication: false)
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        BackgroundPosta.foreground = true
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        BackgroundPosta.foreground = false
        PrivacyCover.show(over: window, duringAuthentication: true)
        BackgroundPosta.schedule()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        PrivacyCover.hide()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        URLContexts.forEach(open)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        continueActivity(userActivity)
    }

    /// Bağlantılar Capacitor'a eskiden uygulama temsilcisinden giderdi; sahne düzeninde buradan.
    private func open(_ context: UIOpenURLContext) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
    }

    private func continueActivity(_ activity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity) { _ in }
    }
}
