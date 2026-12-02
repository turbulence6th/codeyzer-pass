import AVFoundation
import Capacitor
import UIKit
import Vision

/// QrScannerService (iOS): tarama ekranını platform açar (usesPreview: false). İptal edilirse değer dönmez.
/// Görüntüdeki QR'lar (Google Authenticator'ın aktarma kodunun ekran görüntüsü) Vision ile cihazda okunur.
@objc(QrScannerPlugin)
public class QrScannerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QrScannerPlugin"
    public let jsName = "QrScanner"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readImage", returnType: CAPPluginReturnPromise),
    ]

    private weak var scanner: QrScannerViewController?

    @objc func isSupported(_ call: CAPPluginCall) {
        // Simülatörde kamera yoktur; arayüz kodu yapıştırmayı önerir
        call.resolve(["supported": AVCaptureDevice.default(for: .video) != nil])
    }

    @objc func scan(_ call: CAPPluginCall) {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            present(call)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                if granted { self.present(call) } else { self.rejectDenied(call) }
            }
        default:
            rejectDenied(call)
        }
    }

    @objc func readImage(_ call: CAPPluginCall) {
        guard let base64 = call.getString("data"), let data = Data(base64Encoded: base64), let image = CIImage(data: data) else {
            return call.reject("Görüntü okunamadı.")
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNDetectBarcodesRequest()
            request.symbologies = [.qr]
            do {
                try VNImageRequestHandler(ciImage: image, options: [:]).perform([request])
                call.resolve(["values": (request.results ?? []).compactMap(\.payloadStringValue)])
            } catch {
                call.reject("Görüntüdeki QR okunamadı.")
            }
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.scanner?.cancelScan()
            call.resolve()
        }
    }

    private func present(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, self.scanner == nil else {
                return call.reject("Tarayıcı açılamadı.")
            }
            // Metinler uygulamanın o anki dilinde JS'ten gelir (AGENTS.md 16); gelmezse İngilizce
            let scanner = QrScannerViewController(texts: .init(
                title: call.getString("title") ?? "Scan QR code",
                hint: call.getString("hint") ?? "",
                cancel: call.getString("cancel") ?? "Cancel"
            ))
            scanner.modalPresentationStyle = .fullScreen
            scanner.onFinish = { value in
                if let value { call.resolve(["value": value]) } else { call.resolve([:]) }
            }
            self.scanner = scanner
            host.present(scanner, animated: true)
        }
    }

    private func rejectDenied(_ call: CAPPluginCall) {
        call.reject("Kamera izni yok. Ayarlar › Codeyzer Pass'ten kameraya izin ver ya da kodu yapıştır.", "kamera-izni")
    }
}
