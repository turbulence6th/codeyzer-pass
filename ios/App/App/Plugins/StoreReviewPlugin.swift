import Capacitor
import StoreKit
import UIKit

/// Mağaza değerlendirmesi, iPhone ve iPad (arayüzde StoreReview; IOS_UYGULAMASI.md 8.6): App Store'un kendi penceresini ister
/// (`AppStore.requestReview(in:)`, iOS 16 ve sonrası). Ne zaman isteneceği arayüzde (`src/app/reviewPrompt.ts`): yalnız
/// kullanıcının işi iyi bittiği anda, seyrek. Pencereyi gösterip göstermemeye iOS karar verir (yılda en çok üç gösterim) ve
/// söylemez; TestFlight'ta hiç göstermez, Xcode'dan kurulan geliştirme derlemesinde hep gösterir (gönderilmez). Ön planda etkin
/// bir sahne yoksa istenmez (`requested: false`, arayüz sorulmuş saymaz). Ağ, kimlik ya da veri yok: puanı ve yorumu kullanıcı
/// doğrudan Apple'a verir, uygulama görmez.
@objc(StoreReviewPlugin)
public class StoreReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreReviewPlugin"
    public let jsName = "StoreReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
    ]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let scene = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .first { $0.activationState == .foregroundActive }
            guard let scene else {
                call.resolve(["requested": false])
                return
            }
            AppStore.requestReview(in: scene)
            call.resolve(["requested": true])
        }
    }
}
