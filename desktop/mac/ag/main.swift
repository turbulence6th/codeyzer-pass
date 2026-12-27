// Mac uygulamasının ağ yardımcısı: iOS uygulamasıyla aynı ağ çekirdeğini (CodeyzerAg) ve iCloud posta kutusunu
// (CodeyzerBulut) Electron ana sürecine bağlar. Bonjour Apple'ın kendi API'siyle (Network.framework) yapılır; macOS
// yerel ağ iznini bu yolla sorar. iCloud yetkisi imza profili istediği için yardımcı kendi profili olan küçük bir
// uygulama paketidir (Codeyzer Pass Sync.app, Xcode ile derlenir: desktop/derleme/build.mjs).
// Protokol: stdin/stdout'ta satır başına bir JSON (desktop/src/mac/nativeNetwork.ts).
// - Komut: {op, id?, ...}; id varsa cevap {id, ok} | {id, reply} | {id, letters} | {id, ids} | {id, state} | {id, zones} |
//   {id, error, code?} döner. code: iCloud'un reddettiği gönderim ("icloud-dolu", "icloud-hesap"). "bulut-ozet" tanı içindir
//   (kutuların mektup sayısı ve boyutu); uygulama kullanmaz, yalnız geliştirme derlemesinde vardır: bütün kutuları listeler,
//   macOS 13'te (başlatma kısıtı yok) yardımcıyı başlatan bir program onunla kutuları göremesin (inceleme bulgusu H20).
// - Olay: {event: "istek", requestId, envelope}, {event: "bulundu", browseId, address, txt}, {event: "kayboldu", browseId, address},
//   {event: "yerel-ag", state} (yerel ağ izni: "granted" | "denied") ve {event: "bulut"} (iCloud kutusuna mektup geldi;
//   CloudKit bildirimi, bu yüzden yardımcı görünmez bir NSApplication olarak çalışır).
// - Adlar yalnız çekirdeğin biçiminde (inceleme bulgusu H20; örnekler test-verileri/adlar/adlar.json): cihaz kimliği (kutu
//   posta-<cihaz kimliği>) ve mektup kimliği (kaydın adı; IcloudPosta.isDeviceId, isLetterId), bu cihazın ilanı
//   (PeerNetwork.Advertisement.isValid), eşin adresi yalnız bonjour:<örnek adı> (PeerNetwork.isPeerAddress: "host:port" yok),
//   tarama ve istek kimliği UUID. Biri uymayan komut bir şey yapmadan "Geçersiz komut." döner. Yardımcıyı başka bir program
//   başlatabilse de (macOS 13'te başlatma kısıtı yok, geliştirme derlemesinin kısıtı geliştirme Electron'unu kimliğiyle kabul
//   eder) onunla iCloud'da başka adla kutuya ve kayda dokunamaz, yardımcının yerel ağ izniyle ağdaki başka bir adrese
//   bağlanamaz, uygulama adına başka biçimde ilan veremez.
// Zarflar JSON metni olarak taşınır; bu program içeriklerini yorumlamaz.
import AppKit
import CodeyzerAg
import CodeyzerBulut
import Foundation
import Security

/// Yardımcıyı başlatan süreç Codeyzer Pass mı: Apple'ın verdiği sertifika, takımımız ve uygulamanın kimliği (inceleme
/// bulgusu G10). iCloud yetkisi yardımcının kendi imzasındadır: aynı kullanıcının başka bir programı onu başlatıp
/// uygulamanın iCloud kutularını listeleyemesin, mektup silemesin, ağda uygulama adına ilan veremesin. Üst süreç kapanırsa
/// yardımcı launchd'nin çocuğu olur, denetim de tutmaz. macOS 14 ve sonrasında üst süreci çekirdek de denetler (imzadaki
/// başlatma kısıtı, desktop/derleme/baslatma-kisitlari.mjs; inceleme bulgusu H20): açılışta bir kez yapılan bu denetim
/// exec yarışına açıktır, macOS 13 için ve ikinci kat olarak kalır.
func startedByCodeyzerPass() -> Bool {
    // Yalnız Developer ID (dağıtım) imzası: Apple'ın ara sertifikasındaki ve yaprak sertifikadaki işaretler (inceleme bulgusu
    // H23; desktop/src/codeSignatures.ts). Geliştirme derlemesinde bu denetim hiç yapılmaz (aşağıda, GELISTIRME).
    let text = "anchor apple generic and identifier \"com.codeyzer.pass\" and certificate leaf[subject.OU] = \"4JNG5348BY\""
        + " and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists"
    var requirement: SecRequirement?
    guard SecRequirementCreateWithString(text as CFString, [], &requirement) == errSecSuccess, let requirement else { return false }
    var parent: SecCode?
    let attributes = [kSecGuestAttributePid: NSNumber(value: getppid())] as CFDictionary
    guard SecCodeCopyGuestWithAttributes(nil, attributes, [], &parent) == errSecSuccess, let parent else { return false }
    return SecCodeCheckValidity(parent, [], requirement) == errSecSuccess
}

// Geliştirme derlemesinde (desktop/derleme/build.mjs --gelistirme) üst süreç takım imzası olmayan geliştirme Electron'udur;
// başlatma kısıtı onu kimliğiyle ("Electron") kabul eder.
// Sıkı denetim varsayılandır: bayrağı unutan derleme yardımcıyı yalnız imzalı uygulamaya açar.
#if !GELISTIRME
if !startedByCodeyzerPass() {
    FileHandle.standardError.write(Data("Codeyzer Pass Sync yalnız Codeyzer Pass tarafından başlatılabilir.\n".utf8))
    exit(78)
}
#endif

let network = PeerNetwork()
let posta = IcloudPosta()
let outputLock = NSLock()

func emit(_ message: [String: Any]) {
    guard var data = try? JSONSerialization.data(withJSONObject: message) else { return }
    data.append(0x0A)
    outputLock.lock()
    defer { outputLock.unlock() }
    var offset = 0
    while offset < data.count {
        let written = data[offset...].withUnsafeBytes { write(STDOUT_FILENO, $0.baseAddress, $0.count) }
        if written < 0 {
            if errno == EINTR { continue }
            // Ana süreç kapandı
            exit(0)
        }
        offset += written
    }
}

network.onRequest = { requestId, envelope in
    emit(["event": "istek", "requestId": requestId, "envelope": envelope])
}
network.onFound = { browseId, address, txt in
    emit(["event": "bulundu", "browseId": browseId, "address": address, "txt": txt])
}
network.onLost = { browseId, address in
    emit(["event": "kayboldu", "browseId": browseId, "address": address])
}
network.onAccess = { access in
    emit(["event": "yerel-ag", "state": access.rawValue])
}

/// Bu cihazın ilanı, çekirdeğin biçimindeyse.
func advertisement(_ value: Any?) -> PeerNetwork.Advertisement? {
    guard let object = value as? [String: Any], let name = object["instanceName"] as? String,
          let txt = object["txt"] as? [String: String] else { return nil }
    let advertisement = PeerNetwork.Advertisement(instanceName: name, txt: txt)
    return advertisement.isValid ? advertisement : nil
}

/// Cihaz kimliği (iCloud kutusu posta-<cihaz kimliği>), çekirdeğin biçimindeyse.
func deviceId(_ value: Any?) -> String? {
    guard let text = value as? String, IcloudPosta.isDeviceId(text) else { return nil }
    return text
}

/// Mektup kimlikleri (iCloud'da kayıtların adı); biri bile uymazsa nil.
func letterIds(_ value: Any?) -> [String]? {
    guard let ids = value as? [String], ids.allSatisfy(IcloudPosta.isLetterId) else { return nil }
    return ids
}

/// Taramanın ya da gelen isteğin kimliği (UUID).
func requestId(_ value: Any?) -> String? {
    guard let text = value as? String, PeerNetwork.isRequestId(text) else { return nil }
    return text
}

func handle(_ command: [String: Any]) {
    let id = command["id"]
    let respond = { (fields: [String: Any]) in
        guard let id else { return }
        emit(fields.merging(["id": id]) { current, _ in current })
    }
    let failure = { (error: Error) -> [String: Any] in
        var fields: [String: Any] = ["error": error.localizedDescription]
        if let code = IcloudPosta.issue(of: error) { fields["code"] = code }
        return fields
    }
    let done = { (error: Error?) in respond(error.map(failure) ?? ["ok": true]) }
    let invalid = { respond(["error": "Geçersiz komut."]) }

    switch command["op"] as? String {
    case "serve":
        guard let advertisement = advertisement(command["advertisement"]) else { return invalid() }
        network.serve(advertisement, completion: done)
    case "update":
        guard let advertisement = advertisement(command["advertisement"]) else { return invalid() }
        network.updateAdvertisement(advertisement)
        done(nil)
    case "stop":
        network.stop { done(nil) }
    case "browse":
        guard let browseId = requestId(command["browseId"]) else { return invalid() }
        network.browse(id: browseId)
        done(nil)
    case "stopBrowse":
        guard let browseId = requestId(command["browseId"]) else { return invalid() }
        network.stopBrowse(id: browseId)
        done(nil)
    case "yerel-ag":
        network.currentAccess { respond(["state": $0?.rawValue ?? "unknown"]) }
    case "yeniden-dene":
        network.recheck()
        done(nil)
    case "uyandi":
        // Bilgisayar uykudan uyandı: dinleyici ve taramalar yeniden kurulur (inceleme bulgusu S3)
        network.refresh()
        done(nil)
    case "exchange":
        // Yalnız taramada bulunan _codeyzer._tcp servisi: "host:port" ile ağdaki başka bir adrese bağlanılmaz
        guard let address = command["address"] as? String, PeerNetwork.isPeerAddress(address),
              let envelope = command["envelope"] as? String else { return invalid() }
        network.exchange(address: address, body: envelope) { result in
            switch result {
            case let .success(reply): respond(["reply": reply])
            case let .failure(error): respond(failure(error))
            }
        }
    case "reply":
        guard let request = requestId(command["requestId"]), let reply = command["reply"] as? String else { return invalid() }
        network.reply(id: request, body: reply)
        done(nil)
    case "bulut-gonder":
        guard let recipient = deviceId(command["recipient"]), let items = command["letters"] as? [[String: Any]] else { return invalid() }
        var letters: [IcloudPosta.Letter] = []
        for item in items {
            guard let id = item["id"] as? String, IcloudPosta.isLetterId(id), let envelope = item["envelope"] as? String,
                  let from = deviceId(item["from"]) else { return invalid() }
            letters.append(IcloudPosta.Letter(id: id, envelope: envelope, from: from))
        }
        posta.send(to: recipient, letters: letters, completion: done)
    case "bulut-getir":
        guard let device = deviceId(command["deviceId"]) else { return invalid() }
        // Gelen kutusundakiler (isteğe bağlı): işaretli olanlardan bunlar verilmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti).
        // Yalnız süzgeçtir: mektup kimliği biçiminde olmayan atlanır, komut reddedilmez
        let have = Set((command["have"] as? [String] ?? []).filter(IcloudPosta.isLetterId))
        posta.fetch(for: device, skipping: have) { result in
            switch result {
            case let .success(letters):
                // Adı mektup kimliği olmayan kayıt bizim bıraktığımız mektup değildir: uygulamaya verilmez. Silme komutu onu kabul
                // etmez; verilseydi aynı bakışta alınan diğer mektuplar da silinemezdi
                let ours = letters.filter { IcloudPosta.isLetterId($0.id) }
                respond(["letters": ours.map { ["id": $0.id, "envelope": $0.envelope, "from": $0.from, "held": $0.held] }])
            case let .failure(error): respond(failure(error))
            }
        }
    case "bulut-kalan":
        guard let recipient = deviceId(command["recipient"]), let ids = letterIds(command["ids"]) else { return invalid() }
        posta.remaining(for: recipient, ids: ids) { result in
            switch result {
            case let .success(state): respond(["ids": state.waiting, "held": state.held])
            case let .failure(error): respond(failure(error))
            }
        }
    case "bulut-isaretle":
        guard let device = deviceId(command["deviceId"]), let ids = letterIds(command["ids"]) else { return invalid() }
        posta.hold(for: device, ids: ids, completion: done)
    case "bulut-sil":
        guard let device = deviceId(command["deviceId"]), let ids = letterIds(command["ids"]) else { return invalid() }
        posta.remove(for: device, ids: ids, completion: done)
    case "bulut-abone":
        guard let device = deviceId(command["deviceId"]) else { return invalid() }
        posta.subscribe(for: device, completion: done)
    case "bulut-durum":
        posta.account { respond(["state": $0.rawValue]) }
    #if GELISTIRME
    case "bulut-ozet":
        posta.summary { result in
            switch result {
            case let .success(zones):
                respond(["zones": zones.map { zone -> [String: Any] in
                    var fields: [String: Any] = ["deviceId": zone.deviceId, "letters": zone.letters, "bytes": zone.bytes]
                    if let oldest = zone.oldest { fields["oldest"] = oldest.timeIntervalSince1970 * 1000 }
                    return fields
                }])
            case let .failure(error): respond(failure(error))
            }
        }
    #endif
    default:
        invalid()
    }
}

/// iCloud'un sessiz bildirimi: kutuya mektup geldi. Ana süreç kutuyu hemen boşaltır.
final class CloudNotifications: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.registerForRemoteNotifications()
    }

    func application(_ application: NSApplication, didReceiveRemoteNotification userInfo: [String: Any]) {
        emit(["event": "bulut"])
    }
}

// Ana süreç çıkışı kapatınca (uygulama kapandı) yazma sinyali programı yarıda kesmesin; okuma döngüsü sonu yakalar
signal(SIGPIPE, SIG_IGN)
DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine(strippingNewline: true) {
        guard let command = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
        handle(command)
    }
    exit(0)
}
// Bildirim almak için uygulama döngüsü gerekir; Dock'ta ve menüde görünmez (LSUIElement, yasaklı etkinleştirme)
let application = NSApplication.shared
let notifications = CloudNotifications()
application.delegate = notifications
application.setActivationPolicy(.prohibited)
application.run()
