import Capacitor
import UIKit
import WebKit

/// Uygulamanın kendi eklentileri köprüye burada kaydedilir (Capacitor yerel eklentileri kendiliğinden bulmaz).
class ViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SharedStoragePlugin())
        bridge?.registerPluginInstance(KeychainPlugin())
        bridge?.registerPluginInstance(PeerNetworkPlugin())
        bridge?.registerPluginInstance(QrScannerPlugin())
        bridge?.registerPluginInstance(AutofillPlugin())
        bridge?.registerPluginInstance(SecureClipboardPlugin())
        bridge?.registerPluginInstance(IcloudPostaPlugin())
        bridge?.registerPluginInstance(StoreUpdatePlugin())
        bridge?.registerPluginInstance(StoreReviewPlugin())
        bridge?.registerPluginInstance(PermissionsPlugin())
        bridge?.registerPluginInstance(GoogleDrivePlugin())
        bridge?.registerPluginInstance(FilesPlugin())
        bridge?.registerPluginInstance(MlKemPlugin())
        bridge?.registerPluginInstance(MlDsaPlugin())
        bridge?.registerPluginInstance(TextScalePlugin())
    }

    /// Kasanın metinleri Yazma Araçları'na (Apple Intelligence, iOS 18) gitmez.
    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        if #available(iOS 18.0, *) {
            configuration.writingToolsBehavior = .none
        }
        return configuration
    }
}
