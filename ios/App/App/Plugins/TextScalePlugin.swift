import Capacitor
import Foundation
import UIKit

/// Sistemin yazı boyutu, iPhone (arayüzde TextScale; ARAYUZ_KURALLARI.md 5.6, IOS_UYGULAMASI.md 8.2): Dynamic Type'ın
/// seçili boyutunda gövde yazısının (varsayılanda 17 pt) kaç katı. Erişilebilirlik boyutları dahil olduğu gibi gider; sınırı
/// arayüz koyar (`src/ui/theme/textScale.ts`). Kullanıcı uygulama açıkken boyutu değiştirince `changed` ile bildirilir.
@objc(TextScalePlugin)
public class TextScalePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TextScalePlugin"
    public let jsName = "TextScale"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
    ]

    /// Varsayılan boyutta (Large) gövde yazısı.
    private static let bodySize: CGFloat = 17
    private var observer: NSObjectProtocol?

    override public func load() {
        observer = NotificationCenter.default.addObserver(forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self else { return }
            self.notifyListeners("changed", data: ["scale": Self.currentScale()])
        }
    }

    deinit {
        if let observer { NotificationCenter.default.removeObserver(observer) }
    }

    @objc func get(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["scale": Self.currentScale()])
        }
    }

    private static func currentScale() -> Double {
        let traits = UITraitCollection(preferredContentSizeCategory: UIApplication.shared.preferredContentSizeCategory)
        return Double(UIFontMetrics(forTextStyle: .body).scaledValue(for: bodySize, compatibleWith: traits) / bodySize)
    }
}
