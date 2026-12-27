import CodeyzerAg
import CodeyzerKasa
import Foundation

/// Kasa kilitliyken eşitlemenin iPhone tarafı (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): ağ sırlarıyla aynı ağdaki
/// eşleri bulur, bu cihaza bırakılmış mektupları ister (`getir`) ve açmadan gelen kutusuna yazar. Kasa anahtarı
/// gerekmez. Otomatik doldurma uzantısı (Face ID'den sonra listeyi tazelemek için) ve arka plan yenilemesi kullanır;
/// mektupları uygulama kasa açılınca birleştirir.
final class PostaFetcher {
    static let secretsKey = "codeyzer.ag-sirlari"
    private static let recordsKey = "codeyzer.kayitlar"
    private static let registryKey = "codeyzer.cihaz-listesi"
    private static let maxRounds = 5

    private let queue = DispatchQueue(label: "com.codeyzer.pass.posta")
    private let network = PeerNetwork()
    private let browseId = UUID().uuidString
    private var secrets: NetworkSecrets?
    /// Kayıtların ve cihaz listesinin özeti: bakış başına bir kez, ilk eş bulununca (istek başına değil; inceleme bulgusu O5).
    private var summary: (records: [[String]], ops: [String])?
    private var contacted = Set<String>()
    private var pending = 0
    /// Gönderilen "ayrılıyorum"lar: bakış onları da bekler, ama bakışın tamamlanmasını etkilemezler.
    private var farewells = 0
    private var added = 0
    /// Bir eşle konuşma yarıda kaldı ya da bakış kesildi: bakış tamamlanmış sayılmaz.
    private var incomplete = false
    private var finished = false
    private var completion: ((Int, Bool) -> Void)?

    private let knownRecords: [String: String]?
    /// Uygulama şu an önde mi (ayrılıyorumdan hemen önce sorulur; PostRequests.farewell). Uzantıda uygulama önde değildir.
    private let foreground: () -> Bool

    /// Kasayı açan uzantı okuduklarını verir (Anahtar Zinciri ve kayıt dosyası bir kez okunsun): ağ sırları ve kayıtların
    /// damgaları (VaultCrypto.index). Verilmezse fetch okur.
    init(secrets: NetworkSecrets? = nil, records: [String: String]? = nil, foreground: @escaping () -> Bool = { false }) {
        self.secrets = secrets
        knownRecords = records
        self.foreground = foreground
    }

    /// Ağ sırları var mı (eşleşmiş cihaz yoksa aramaya gerek yok).
    static var hasPeers: Bool {
        loadSecrets().map { !$0.peers.isEmpty } ?? false
    }

    static func loadSecrets() -> NetworkSecrets? {
        ((try? VaultStore.loadBackgroundSecret(secretsKey)) ?? nil).flatMap(NetworkSecrets.init(json:))
    }

    /// Eşleri en çok `timeout` saniye arar; her eşle konuşunca ya da süre dolunca döner: gelen kutusuna eklenen mektup
    /// sayısı ve bakışın tamamlanıp tamamlanmadığı (kesilmedi, bulunan her eşle konuşma bitti; ağda olmayan eş bakışı
    /// eksik bırakmaz). Ana iş parçacığında değil.
    func fetch(timeout: TimeInterval, completion: @escaping (_ added: Int, _ complete: Bool) -> Void) {
        queue.async {
            self.completion = completion
            guard let secrets = self.secrets ?? Self.loadSecrets(), !secrets.peers.isEmpty else { return self.finish() }
            self.secrets = secrets
            self.network.onFound = { [weak self] _, address, txt in
                self?.queue.async { self?.found(address: address, txt: txt) }
            }
            self.network.browse(id: self.browseId)
            self.queue.asyncAfter(deadline: .now() + timeout) { self.finish() }
        }
    }

    func cancel() {
        queue.async {
            self.incomplete = true
            self.finish()
        }
    }

    private func found(address: String, txt: [String: String]) {
        guard !finished, let secrets, let peer = Discovery.identify(txt: txt, peers: secrets.peers, at: Date()),
              contacted.insert(peer.info.deviceId).inserted else { return }
        pending += 1
        request(peer, address: address, round: 0)
    }

    private func request(_ peer: PeerSecret, address: String, round: Int) {
        guard !finished, let secrets else { return }
        let summary = self.summary ?? ((knownRecords ?? Self.recordIndex()).map { [$0.key, $0.value] }, Self.opIds())
        self.summary = summary
        let sealed: (body: String, id: String)
        do {
            sealed = try PostFrame.sealRequest(key: peer.post, from: secrets.selfId, request: [
                "type": "getir",
                "records": summary.records,
                "ops": summary.ops,
                "have": Inbox.ids(),
            ])
        } catch {
            incomplete = true
            return done()
        }
        network.exchange(address: address, body: sealed.body) { [weak self] result in
            self?.queue.async {
                guard let self, !self.finished else { return }
                // Taşıma katmanının cevabı {"envelope": …, "failed": …}; "envelope" posta çerçevesidir
                guard case let .success(text) = result,
                      let response = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
                      response["failed"] as? Bool != true,
                      let reply = try? PostFrame.openReply(key: peer.post, id: sealed.id, frame: response["envelope"]),
                      let letters = reply["letters"] as? [[String: Any]] else {
                    self.incomplete = true
                    return self.done()
                }
                self.added += Inbox.append(letters, from: peer.info.deviceId).added
                if reply["more"] as? Bool == true, round + 1 < Self.maxRounds {
                    return self.request(peer, address: address, round: round + 1)
                }
                self.sayGoodbye(peer, address: address)
                self.done()
            }
        }
    }

    /// Eşle konuşma bitti: "ayrılıyorum" (PostRequests.away). Konuşma eşin kartında bu iPhone'u bağlı gösterdi; uygulama
    /// uyumaya dönünce hemen kalksın (POSTA_VE_BULUT.md 3.8 › Kart; kaybolursa eşte bir dakikada düşer). Bu arada uygulama
    /// açıldıysa denmez: arayüz eşle konuşuyordur. Cevabı bir şey değiştirmez; süre dolarsa beklenmez.
    private func sayGoodbye(_ peer: PeerSecret, address: String) {
        guard !finished, let secrets, let farewell = PostRequests.farewell(answered: true, foreground: foreground()),
              let sealed = try? PostFrame.sealRequest(key: peer.post, from: secrets.selfId, request: farewell) else { return }
        farewells += 1
        network.exchange(address: address, body: sealed.body) { [weak self] _ in
            self?.queue.async {
                guard let self, !self.finished else { return }
                self.farewells -= 1
                self.finishIfDone()
            }
        }
    }

    private func done() {
        pending -= 1
        finishIfDone()
    }

    private func finishIfDone() {
        if let secrets, pending == 0, farewells == 0, contacted.count == secrets.peers.count { finish() }
    }

    private func finish() {
        guard !finished else { return }
        finished = true
        network.stopBrowse(id: browseId)
        network.stop {}
        // Süre dolduğunda konuşması süren eş: bakış eksik
        completion?(added, !incomplete && pending == 0)
        completion = nil
    }

    /// Kayıt deposundaki kimlik → hlc (özet [kimlik, hlc] listesidir): depoda zaten açıktır.
    private static func recordIndex() -> [String: String] {
        VaultCrypto.index(recordsJson: (try? VaultStore.read(recordsKey)) ?? nil)
    }

    /// Cihaz listesi işlemlerinin kimlikleri (imzalı işlemler depoda açık durur).
    private static func opIds() -> [String] {
        guard let raw = (try? VaultStore.read(registryKey)) ?? nil,
              let ops = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [[String: Any]] else { return [] }
        return ops.compactMap { $0["opId"] as? String }
    }
}

/// Kutulara son tamamlanan bakış (CodeyzerKasa.LetterFetchLog; inceleme bulgusu O5): App Group'un ortak ayarlarında,
/// uygulama (arka plan yenilemesi, iCloud bildirimi) ve uzantı aynı kaydı görür. Uzantı son dakikada bakılmış kutuya
/// yeniden bakmaz.
extension LetterFetchLog {
    static let shared: LetterFetchLog = {
        let defaults = UserDefaults(suiteName: VaultStore.appGroup)
        return LetterFetchLog(read: { defaults?.object(forKey: $0) as? Double }, write: { defaults?.set($1, forKey: $0) })
    }()
}

/// Gelen kutusu (CodeyzerKasa.InboxFile): uygulamanın kullandığı dosyanın aynısı (src/app/postOffice.ts). Uzantı aynı
/// ağdan, iCloud'dan ve Drive'dan aynı anda, uygulama iCloud bildiriminde ve arka plan yenilemesinde yazar; uygulamanın
/// arayüzü kutuyu karşılaştırarak yazar (SharedStoragePlugin.replace). Okuma ve yazma süreçler arası kilitle tek iştir:
/// biri ötekinin eklediği mektubu ezmez (inceleme bulgusu O3).
enum Inbox {
    private static var file: InboxFile? {
        (try? VaultStore.directory()).map { InboxFile(directory: $0) }
    }

    static func letters() -> [Any] {
        file?.letters() ?? []
    }

    static func ids() -> [String] {
        file?.ids() ?? []
    }

    /// Eklenen mektup sayısı ve verilenlerden kutuda duranlar: buluttan yalnız bunlar silinir.
    static func append(_ envelopes: [[String: Any]], from: String) -> (added: Int, stored: Set<String>) {
        file?.append(envelopes, from: from) ?? (0, [])
    }
}
