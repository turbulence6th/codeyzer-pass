import AVFoundation
import Capacitor
import LocalAuthentication
import UIKit

/// PermissionService (iOS, Ayarlar › İzinler): kamera, Face ID / Touch ID ve arka planda yenileme izinlerinin durumu.
/// Sorulmuş bir izin uygulamanın içinden yeniden sorulamaz: uygulamanın ayarları açılır (yerel ağ, kamera, Face ID ve arka
/// planda yenileme anahtarları oradadır). Yerel ağ izni PeerNetworkPlugin'de, iCloud hesabı IcloudPostaPlugin'de öğrenilir.
@objc(PermissionsPlugin)
public class PermissionsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PermissionsPlugin"
    public let jsName = "Permissions"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    @objc func status(_ call: CAPPluginCall) {
        guard let kind = call.getString("kind") else { return call.reject("İzin türü gerekli.") }
        DispatchQueue.main.async { call.resolve(self.state(of: kind)) }
    }

    /// Kamera henüz sorulmadıysa sistem penceresiyle sorar; diğer durumlarda uygulamanın ayarlarını açar.
    @objc func request(_ call: CAPPluginCall) {
        guard let kind = call.getString("kind") else { return call.reject("İzin türü gerekli.") }
        if kind == "camera", AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            AVCaptureDevice.requestAccess(for: .video) { _ in
                DispatchQueue.main.async { call.resolve(self.state(of: kind)) }
            }
            return
        }
        openAppSettings { call.resolve(self.state(of: kind)) }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        openAppSettings { call.resolve() }
    }

    private func state(of kind: String) -> [String: Any] {
        switch kind {
        case "camera":
            // Simülatörde kamera yoktur
            guard AVCaptureDevice.default(for: .video) != nil else { return ["state": "unavailable"] }
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized: return ["state": "granted"]
            case .notDetermined: return ["state": "notDetermined"]
            case .restricted: return ["state": "restricted"]
            default: return ["state": "denied"]
            }
        case "biometry":
            let context = LAContext()
            var error: NSError?
            let usable = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
            // Tür ancak canEvaluatePolicy'den sonra bilinir
            let type: String
            switch context.biometryType {
            case .faceID: type = "face"
            case .touchID: type = "touch"
            default: return ["state": "unavailable"]
            }
            if usable { return ["state": "granted", "type": type] }
            switch error.flatMap({ LAError.Code(rawValue: $0.code) }) {
            case .biometryNotEnrolled, .passcodeNotSet: return ["state": "notSetUp", "type": type]
            // Çok deneme yapıldı: izin yerinde, cihaz parolası bir kez sorulur
            case .biometryLockout: return ["state": "granted", "type": type]
            // Kullanıcı bu uygulamaya Face ID'yi kapattı: kilit cihaz parolasıyla açılır
            default: return ["state": "denied", "type": type]
            }
        case "backgroundRefresh":
            switch UIApplication.shared.backgroundRefreshStatus {
            case .available: return ["state": "granted"]
            case .restricted: return ["state": "restricted"]
            default: return ["state": "denied"]
            }
        default:
            return ["state": "unavailable"]
        }
    }

    private func openAppSettings(_ done: @escaping () -> Void) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { return done() }
            UIApplication.shared.open(url) { _ in done() }
        }
    }
}
