import UIKit

/// Uygulama değiştiricide ve Denetim Merkezi'nin arkasında kasa görünmesin: uygulama etkin değilken pencerenin üstüne
/// açılış ekranının marka görseli konur, uygulama yeniden etkin olunca kalkar. Face ID penceresi de uygulamayı etkinlikten
/// çıkarır; kilidi açarken kapak gelip gitmesin diye doğrulama sürerken konmaz. Arka plana geçerken her durumda konur:
/// sistem uygulama değiştiricideki görüntüyü o an alır.
enum PrivacyCover {
    private static let lock = NSLock()
    private static var authentications = 0
    private static var cover: UIView?

    /// Anahtar zincirinden doğrulamalı okuma (Face ID ya da parola penceresi) süresince; herhangi bir iş parçacığından.
    static func whileAuthenticating<T>(_ body: () throws -> T) rethrows -> T {
        lock.withLock { authentications += 1 }
        defer { lock.withLock { authentications -= 1 } }
        return try body()
    }

    /// Ana iş parçacığından.
    static func show(over window: UIWindow?, duringAuthentication: Bool) {
        guard cover == nil, let window else { return }
        if !duringAuthentication, lock.withLock({ authentications > 0 }) { return }
        let view = UIImageView(image: UIImage(named: "Splash"))
        view.frame = window.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.contentMode = .scaleAspectFill
        view.backgroundColor = UIColor(red: 14 / 255, green: 16 / 255, blue: 19 / 255, alpha: 1)
        window.addSubview(view)
        cover = view
    }

    static func hide() {
        cover?.removeFromSuperview()
        cover = nil
    }
}
