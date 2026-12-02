import Capacitor
import UIKit
import UniformTypeIdentifiers

/// FileService (iOS): dosyalar Dosyalar'ın pencereleriyle kaydedilir ve açılır (bu iPhone, USB bellek, iCloud Drive).
/// Kaydederken dosya önce uygulamanın geçici klasörüne yazılır, pencere kopyasını alır, geçici dosya hemen silinir.
/// Açarken pencere seçilen dosyanın kopyasını verir; metni okunup kopya silinir.
@objc(FilesPlugin)
public class FilesPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "FilesPlugin"
    public let jsName = "Files"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
    ]

    /// Açılan dosyanın üst sınırı (src/services/files/FileService.ts › MAX_OPENED_FILE_BYTES).
    private static let maxOpenedBytes = 64 * 1024 * 1024

    private enum Pending {
        case save(CAPPluginCall, directory: URL)
        case open(CAPPluginCall)
    }

    private var pending: Pending?
    /// Son kaydedilen dosyanın klasörü (uygulama açıkken): sonraki kaydetme penceresi orada açılır, yedekten sonra
    /// kaydedilen yedek açıcı yedeğin yanına düşer (YEDEK_VE_KURTARMA.md 3.13). Diske yazılmaz.
    private var lastDirectory: URL?

    @objc func save(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let text = call.getString("text"),
              !name.isEmpty, name.count <= 100, !name.contains("/"), !name.hasPrefix(".")
        else { return call.reject("Geçersiz dosya.") }
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else { return call.reject("Kaydetme penceresi açılamadı.") }
            self.cancelPending()
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let url = directory.appendingPathComponent(name)
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try Data(text.utf8).write(to: url, options: [.atomic, .completeFileProtection])
            } catch {
                try? FileManager.default.removeItem(at: directory)
                return call.reject("Dosya hazırlanamadı.")
            }
            let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
            picker.directoryURL = self.lastDirectory
            picker.delegate = self
            self.pending = .save(call, directory: directory)
            presenter.present(picker, animated: true)
        }
    }

    @objc func open(_ call: CAPPluginCall) {
        let extensions = call.getArray("extensions", String.self) ?? []
        let types = extensions.compactMap { UTType(filenameExtension: $0) }
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else { return call.reject("Dosya penceresi açılamadı.") }
            self.cancelPending()
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types.isEmpty ? [.item] : types, asCopy: true)
            picker.allowsMultipleSelection = false
            picker.delegate = self
            self.pending = .open(call)
            presenter.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let pending else { return }
        self.pending = nil
        switch pending {
        case let .save(call, directory):
            try? FileManager.default.removeItem(at: directory)
            // Dışa aktarmada adresler dosyanın kaydedildiği yerdir
            if let saved = urls.first { lastDirectory = saved.deletingLastPathComponent() }
            call.resolve(["saved": !urls.isEmpty])
        case let .open(call):
            guard let url = urls.first else { return call.resolve([:]) }
            // Kopya uygulamanın kendi klasöründedir (asCopy); okunduktan sonra kalmasın
            defer { try? FileManager.default.removeItem(at: url) }
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            guard size <= Self.maxOpenedBytes else { return call.reject("Dosya çok büyük.", "buyuk") }
            guard let data = try? Data(contentsOf: url), let text = String(data: data, encoding: .utf8) else {
                return call.reject("Dosya okunamadı.")
            }
            call.resolve(["name": url.lastPathComponent, "text": text])
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        cancelPending()
    }

    /// Pencere kapandı ya da bir yoldan kapanıp haber vermediyse önceki istek vazgeçilmiş sayılır.
    private func cancelPending() {
        guard let pending else { return }
        self.pending = nil
        switch pending {
        case let .save(call, directory):
            try? FileManager.default.removeItem(at: directory)
            call.resolve(["saved": false])
        case let .open(call):
            call.resolve([:])
        }
    }
}
