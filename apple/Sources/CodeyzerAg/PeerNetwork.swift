import dnssd
import Foundation
import Network

/// Cihazlar arası ağ, masaüstündeki Node sürümüyle aynı protokol (desktop/src/network.ts, framing.ts). iOS uygulaması
/// (PeerNetworkPlugin) ve Mac uygulamasının ağ yardımcısı (Codeyzer Pass Sync) bu sınıfı kullanır:
/// - "_codeyzer._tcp" Bonjour ilanı ve taraması; örnek adı her keşif döneminde değişir, TXT kaydı etiketleri taşır.
/// - TCP'de bağlantı başına tek istek–tek cevap; mesaj 4 bayt (büyük endian) uzunluk + UTF-8 JSON.
/// - İstek mühürlü zarftır, cevap {"envelope": …, "failed": …} nesnesidir. Bu katman JSON'u yorumlamaz, sadece taşır.
/// - Yerel ağ izni (macOS 15+, iOS) taramanın sonucundan öğrenilir ve onAccess ile bildirilir.
/// Bütün durum tek sıra (queue) üzerinde değişir.
public final class PeerNetwork {
    public static let serviceType = "_codeyzer._tcp"
    /// Çekirdeğin zarf sınırı (16 MB karakter) ve JSON payı.
    public static let maxFrameBytes = 17 * 1024 * 1024
    /// Eşleştirmede QR sahibi kullanıcının onayını bekler (en çok 2 dk); bağlantı o kadar açık kalır.
    public static let exchangeTimeout: TimeInterval = 180
    /// Aynı ağdaki cihaza bağlantı bir saniyeden kısa sürer. İlanı geri çekilmiş ya da ağdan çıkmış cihaza bağlanma
    /// denemesi (ad çözülemez, SYN'e cevap gelmez) bu sürede düşer; mektup beklemeden iCloud'a bırakılır.
    public static let connectTimeout: TimeInterval = 5
    /// İzin yokken tarama bu aralıkla yeniden kurulur: kullanıcı izni açınca uygulama yeniden başlatılmadan eşleri bulur
    /// (beklemedeki tarayıcı izin değişikliğini kendiliğinden fark etmeyebilir).
    public static let deniedRetry: TimeInterval = 15
    /// İzin yokken tarayıcı önce hazır olur, hemen ardından PolicyDenied ile beklemeye geçer: bu kadar hazır kalırsa izin vardır.
    static let grantedAfter: TimeInterval = 1
    private static let maxConnections = 16
    /// Tek bir adres bütün yuvaları tutamaz: aynı ağdaki biri gelen eşitlemeyi tıkayamasın (inceleme bulgusu G8).
    private static let maxPerAddress = 4
    /// Bağlanan isteğini bu sürede göndermeli: boşta ya da damla damla bayt göndererek tutulan bağlantı yuvayı en çok bu
    /// kadar tutar (G8). İstek geldikten sonra cevap exchangeTimeout boyunca beklenebilir.
    public static let firstFrameTimeout: TimeInterval = 15
    /// Kendi ilanlarımız taramada da görünür; son dönemlerin adları hatırlanıp süzülür.
    private static let ownNameMemory = 8
    /// Taramada en çok bu kadar servis bilinir (inceleme bulgusu G8; FoundServices): Windows ve Linux'un mDNS'iyle aynı sınır
    /// (desktop/src/mdns.ts › MAX_INSTANCES). Bir evde ya da iş yerinde bu kadar cihaz olmaz.
    static let maxServices = 256
    /// Eşin adresinin öneki (isPeerAddress): adres uygulama katmanı için opaktır.
    static let addressPrefix = "bonjour:"

    /// Yerel ağ izni. Sistem izni sormadıysa (ilk kullanım) soru açıkken de reddedilmiş görünür.
    public enum Access: String {
        case granted, denied
    }

    public struct Advertisement: Equatable {
        public let instanceName: String
        public let txt: [String: String]

        public init(instanceName: String, txt: [String: String]) {
            self.instanceName = instanceName
            self.txt = txt
        }
    }

    public enum Failure: LocalizedError {
        case tooLarge, closed, unreadable, timeout, badAddress

        public var errorDescription: String? {
            switch self {
            case .tooLarge: return "Mesaj çok büyük."
            case .closed: return "Bağlantı erken kapandı."
            case .unreadable: return "Mesaj okunamadı."
            case .timeout: return "Karşı cihaz cevap vermedi."
            case .badAddress: return "Geçersiz cihaz adresi."
            }
        }
    }

    /// Gelen istek: cevap reply(id:body:) ile verilir.
    public var onRequest: ((_ id: String, _ envelope: String) -> Void)?
    public var onFound: ((_ browseId: String, _ address: String, _ txt: [String: String]) -> Void)?
    /// İlan geri çekildi (ör. iPhone uygulaması arka plana geçti): o adres artık yakında sayılmaz.
    public var onLost: ((_ browseId: String, _ address: String) -> Void)?
    /// Yerel ağ izninin durumu öğrenildi ya da değişti.
    public var onAccess: ((Access) -> Void)?

    private let queue = DispatchQueue(label: "com.codeyzer.pass.ag")
    /// Taramanın ve bağlantıların izni ayrı öğrenilir: macOS'ta ağ yardımcısının taraması kendi iznine ("Codeyzer Pass Sync"),
    /// eşe açtığı bağlantılar onu başlatan uygulamanın iznine ("Codeyzer Pass") sayılır. Biri yoksa eşitleme yerel ağdan
    /// yürümez: izin yok sayılır.
    private var browseAccess: Access?
    private var connectAccess: Access?
    private var probing = false
    private var access: Access? {
        browseAccess == .denied || connectAccess == .denied ? .denied : browseAccess
    }
    private var advertisement: Advertisement?
    private var listener: NWListener?
    private var browseIds = Set<String>()
    private var browsers: [String: NWBrowser] = [:]
    private var ownNames: [String] = []
    /// Taramada bulunan servisler ve bağlanırken kullanılan uç noktaları (sınırlı, kaybolan silinir).
    private var services = FoundServices<NWEndpoint>(max: PeerNetwork.maxServices)
    private var incoming: [String: NWConnection] = [:]
    /// Gelen bağlantının yuvasını aldığı adres ve isteği gelmiş bağlantılar.
    private var incomingAddress: [String: String] = [:]
    private var requested = Set<String>()
    private var slots = IncomingSlots(max: PeerNetwork.maxConnections, maxPerAddress: PeerNetwork.maxPerAddress)
    /// İlk çerçevenin beklendiği süre (testler kısaltır).
    var firstFrameWait = PeerNetwork.firstFrameTimeout
    private var suspended = false

    public init() {}

    // MARK: - İlan ve dinleme

    public func serve(_ advertisement: Advertisement, completion: @escaping (Error?) -> Void) {
        queue.async {
            self.probeConnectAccess()
            self.publish(advertisement)
            if self.listener != nil || self.suspended {
                completion(nil)
            } else {
                self.startListener(completion: completion)
            }
        }
    }

    public func updateAdvertisement(_ advertisement: Advertisement) {
        queue.async {
            guard self.advertisement != nil else { return }
            self.publish(advertisement)
        }
    }

    public func stop(completion: @escaping () -> Void) {
        queue.async {
            self.advertisement = nil
            self.listener?.cancel()
            self.listener = nil
            self.browseIds.removeAll()
            self.browsers.values.forEach { $0.cancel() }
            self.browsers.removeAll()
            Array(self.incoming.keys).forEach(self.close)
            self.services.removeAll()
            completion()
        }
    }

    /// Uygulama arka plana geçince ilan geri çekilir: askıdaki uygulama cevap veremez, eşler boşuna beklemesin.
    public func suspend() {
        queue.async {
            self.suspended = true
            self.listener?.cancel()
            self.listener = nil
            // Taramaların sonuçları onlarla gider; geri gelince yeniden bildirilir
            self.browsers.forEach { id, browser in
                browser.cancel()
                self.services.forget(browseId: id)
            }
            self.browsers.removeAll()
        }
    }

    public func resume() {
        queue.async {
            guard self.suspended else { return }
            self.suspended = false
            if self.advertisement != nil { self.startListener(completion: nil) }
            self.browseIds.forEach { self.startBrowser($0) }
            self.probeConnectAccess()
        }
    }

    /// Bilgisayar uykudan uyandı (Mac; inceleme bulgusu S3): uykuda ağ arayüzleri gider. Dinleyici (ilanıyla) ve taramalar
    /// yeniden kurulur: düşen dinleyici kendiliğinden gelmiyordu, ilan da onunla gidiyordu; yeni taramalar ağdaki eşleri
    /// yeniden bildirir. Askıdaysa bir şey yapmaz (öne gelince resume kurar).
    public func refresh() {
        queue.async {
            guard !self.suspended else { return }
            if self.advertisement != nil {
                self.listener?.cancel()
                self.listener = nil
                self.startListener(completion: nil)
            }
            self.browseIds.forEach { id in
                self.browsers.removeValue(forKey: id)?.cancel()
                self.startBrowser(id)
            }
            self.probeConnectAccess()
        }
    }

    private func publish(_ advertisement: Advertisement) {
        guard advertisement != self.advertisement else { return }
        self.advertisement = advertisement
        ownNames.removeAll { $0 == advertisement.instanceName }
        ownNames.append(advertisement.instanceName)
        if ownNames.count > Self.ownNameMemory { ownNames.removeFirst() }
        listener?.service = service(for: advertisement)
    }

    private func service(for advertisement: Advertisement) -> NWListener.Service {
        var txt = NWTXTRecord()
        advertisement.txt.forEach { txt[$0.key] = $0.value }
        return NWListener.Service(name: advertisement.instanceName, type: Self.serviceType, domain: nil, txtRecord: txt.data)
    }

    private func startListener(completion: ((Error?) -> Void)?) {
        guard let advertisement else {
            completion?(nil)
            return
        }
        let listener: NWListener
        do {
            listener = try NWListener(using: .tcp)
        } catch {
            completion?(error)
            return
        }
        listener.service = service(for: advertisement)
        listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
        var reported = false
        listener.stateUpdateHandler = { [weak self, weak listener] state in
            switch state {
            case .ready, .waiting:
                // waiting: ağ yok veya yerel ağ izni verilmedi; kasa yine çalışır, ilan ağ gelince başlar
                if !reported {
                    reported = true
                    completion?(nil)
                }
            case let .failed(error):
                if !reported {
                    reported = true
                    completion?(error)
                }
                listener?.cancel()
                if let self, self.listener === listener {
                    self.listener = nil
                    // Düşen dinleyici aralıkla yeniden kurulur (inceleme bulgusu S3): yoksa ilan uygulama yeniden başlayana
                    // kadar gitmez, eşler bu cihazı bulamazdı
                    self.queue.asyncAfter(deadline: .now() + Self.deniedRetry) { [weak self] in
                        guard let self, self.listener == nil, self.advertisement != nil, !self.suspended else { return }
                        self.startListener(completion: nil)
                    }
                }
            default:
                break
            }
        }
        self.listener = listener
        listener.start(queue: queue)
    }

    private func accept(_ connection: NWConnection) {
        let address = Self.remoteAddress(of: connection)
        guard slots.take(address) else {
            connection.cancel()
            return
        }
        let id = UUID().uuidString
        incoming[id] = connection
        incomingAddress[id] = address
        connection.stateUpdateHandler = { [weak self] state in
            switch state {
            case .failed, .cancelled:
                self?.forget(id)
            default:
                break
            }
        }
        connection.start(queue: queue)
        queue.asyncAfter(deadline: .now() + firstFrameWait) { [weak self] in
            guard let self, !self.requested.contains(id) else { return }
            self.close(id)
        }
        queue.asyncAfter(deadline: .now() + Self.exchangeTimeout) { [weak self] in self?.close(id) }
        readFrame(connection) { [weak self] result in
            guard let self, self.incoming[id] != nil else { return }
            switch result {
            case let .success(body):
                self.requested.insert(id)
                self.onRequest?(id, body)
            case .failure:
                self.close(id)
            }
        }
    }

    /// Yuvanın sayıldığı adres: bağlananın IP'si (bağlantı yerel IPv6'da arayüz ekiyle).
    static func remoteAddress(of connection: NWConnection) -> String {
        if case let .hostPort(host, _) = connection.endpoint { return "\(host)" }
        return "\(connection.endpoint)"
    }

    /// Dinlenen port (testler doğrudan bağlanır).
    var listenerPort: UInt16? {
        queue.sync { listener?.port?.rawValue }
    }

    /// İsteğin cevabını gönderip bağlantıyı kapatır.
    public func reply(id: String, body: String) {
        queue.async {
            guard let connection = self.incoming[id] else { return }
            guard let frame = Self.frame(body) else { return self.close(id) }
            connection.send(content: frame, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { [weak self] _ in
                self?.close(id)
            })
        }
    }

    private func close(_ id: String) {
        incoming[id]?.cancel()
        forget(id)
    }

    /// Bağlantının kayıtlarını bırakır, yuvasını geri verir (bir kez).
    private func forget(_ id: String) {
        guard incoming.removeValue(forKey: id) != nil else { return }
        requested.remove(id)
        if let address = incomingAddress.removeValue(forKey: id) { slots.release(address) }
    }

    // MARK: - Tarama

    public func browse(id: String) {
        queue.async {
            guard self.browseIds.insert(id).inserted, !self.suspended else { return }
            self.startBrowser(id)
        }
    }

    public func stopBrowse(id: String) {
        queue.async {
            self.browseIds.remove(id)
            self.browsers.removeValue(forKey: id)?.cancel()
            self.services.forget(browseId: id)
        }
    }

    /// Yerel ağ izni yoksa tarama ve bağlantı izni hemen yeniden denenir (kullanıcı ayarlardan döndü); izin varsa bir şey
    /// yapmaz.
    public func recheck() {
        queue.async {
            guard !self.suspended else { return }
            if self.browseAccess == .denied {
                self.browseIds.forEach { id in
                    self.browsers.removeValue(forKey: id)?.cancel()
                    self.startBrowser(id)
                }
            }
            if self.connectAccess == .denied { self.probeConnectAccess() }
        }
    }

    /// Bilinen yerel ağ izni; henüz tarama yapılmadıysa nil.
    public func currentAccess(_ completion: @escaping (Access?) -> Void) {
        queue.async { completion(self.access) }
    }

    /// Taramayı (yeniden) kurar. Önceki tarayıcı kapatılmıştır: onun sonuçları bırakılır, yenisi bulduklarını yeniden bildirir
    /// (kapanırken "kayboldu" gelmez, kapanan tarayıcının sonucu da beklenmez).
    private func startBrowser(_ id: String) {
        services.forget(browseId: id)
        let browser = NWBrowser(for: .bonjourWithTXTRecord(type: Self.serviceType, domain: nil), using: .tcp)
        browser.stateUpdateHandler = { [weak self, weak browser] state in
            guard let self, let browser, self.browsers[id] === browser else { return }
            switch state {
            case .ready:
                self.queue.asyncAfter(deadline: .now() + Self.grantedAfter) { [weak self, weak browser] in
                    guard let self, let browser, self.browsers[id] === browser, case .ready = browser.state else { return }
                    self.setBrowseAccess(.granted)
                }
            case let .waiting(error):
                // Ağ yoksa Network.framework kendisi bekler; izin yoksa beklemedeki tarayıcı yeniden kurulur
                guard Self.isPolicyDenied(error) else { return }
                self.setBrowseAccess(.denied)
                self.retry(browser, id)
            case let .failed(error):
                if Self.isPolicyDenied(error) { self.setBrowseAccess(.denied) }
                self.retry(browser, id)
            default:
                break
            }
        }
        browser.browseResultsChangedHandler = { [weak self, weak browser] _, changes in
            // Yerine yenisi kurulan tarayıcının geç kalan sonucu yenisinin bulduğunu silmesin
            guard let self, let browser, self.browsers[id] === browser else { return }
            // Sonuç (kendi ilanımız da) ancak tarama izinliyse gelir
            if !changes.isEmpty { self.setBrowseAccess(.granted) }
            for change in changes {
                switch change {
                case let .added(result), let .changed(old: _, new: result, flags: _):
                    self.report(result, browseId: id)
                case let .removed(result):
                    self.reportLost(result, browseId: id)
                default:
                    break
                }
            }
        }
        browsers[id] = browser
        browser.start(queue: queue)
    }

    private func retry(_ browser: NWBrowser, _ id: String) {
        queue.asyncAfter(deadline: .now() + Self.deniedRetry) { [weak self, weak browser] in
            guard let self, let browser, self.browsers[id] === browser, !self.suspended else { return }
            if case .ready = browser.state { return }
            browser.cancel()
            self.startBrowser(id)
        }
    }

    private func setBrowseAccess(_ value: Access) {
        let regained = browseAccess == .denied && value == .granted
        updateAccess { browseAccess = value }
        // Tarama izni sonradan açıldı: reddedilmiş ilan da yeniden kurulur
        if regained, listener != nil, !suspended {
            listener?.cancel()
            listener = nil
            startListener(completion: nil)
        }
    }

    private func setConnectAccess(_ value: Access) {
        let regained = connectAccess == .denied && value == .granted
        updateAccess { connectAccess = value }
        // Bağlantı izni sonradan açıldı: tarama yeniden kurulur ki bulunmuş eşler yeniden bildirilsin (bağlanılamayan eş
        // uygulama katmanında yakından düşer, aynı ilanı yeniden duymadan denenmez; keşif dönemi 10 dk sürer)
        if regained, !suspended {
            browseIds.forEach { id in
                browsers.removeValue(forKey: id)?.cancel()
                startBrowser(id)
            }
        }
    }

    private func updateAccess(_ change: () -> Void) {
        let before = access
        change()
        guard let after = access, after != before else { return }
        onAccess?(after)
    }

    /// Bağlantı izni: alt ağdaki bir adrese UDP yolu açılır. UDP "bağlantısı" paket göndermez, sistem sadece yolun yerel ağ
    /// iznini değerlendirir (izin sorulmadıysa soru da burada çıkar). Ağ geçidi izinden muaftır (ona giden yol izin yokken de
    /// açılır): adres ağ geçidi ve bu cihaz dışından seçilir. İzin yokken aralıklarla yeniden bakılır; eşe bağlanılamayınca
    /// da bakılır.
    private func probeConnectAccess() {
        guard !probing, !suspended else { return }
        probing = true
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] path in
            monitor.cancel()
            guard let self else { return }
            let gateway = path.gateways.lazy.compactMap { endpoint -> IPv4Address? in
                if case let .hostPort(.ipv4(address), _) = endpoint { return address }
                return nil
            }.first
            let interface = path.availableInterfaces.first { $0.type == .wifi || $0.type == .wiredEthernet }
            // Yerel ağ yok (hücresel, ağ yok): izin bilinemez, ağ gelince taramayla birlikte yeniden bakılır
            guard let interface, let target = Self.probeAddress(interface: interface.name, gateway: gateway) else {
                self.probing = false
                return
            }
            let probe = NWConnection(host: .ipv4(target), port: 9, using: .udp)
            var finished = false
            let finish = { (result: Access?) in
                guard !finished else { return }
                finished = true
                probe.cancel()
                self.probing = false
                guard let result else { return }
                self.setConnectAccess(result)
                if result == .denied {
                    self.queue.asyncAfter(deadline: .now() + Self.deniedRetry) {
                        if self.connectAccess == .denied { self.probeConnectAccess() }
                    }
                }
            }
            probe.stateUpdateHandler = { state in
                switch state {
                case .ready:
                    finish(.granted)
                case .waiting, .failed:
                    finish(probe.currentPath?.unsatisfiedReason == .localNetworkDenied ? .denied : nil)
                default:
                    break
                }
            }
            probe.start(queue: self.queue)
            self.queue.asyncAfter(deadline: .now() + Self.connectTimeout) { finish(nil) }
        }
        monitor.start(queue: queue)
    }

    /// Arayüzün IPv4 alt ağında yoklanacak adres (getifaddrs).
    static func probeAddress(interface: String, gateway: IPv4Address?) -> IPv4Address? {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0, let first = list else { return nil }
        defer { freeifaddrs(list) }
        let value = { (address: IPv4Address) in address.rawValue.reduce(UInt32(0)) { $0 << 8 | UInt32($1) } }
        for entry in sequence(first: first, next: { $0.pointee.ifa_next }).map(\.pointee) {
            guard String(cString: entry.ifa_name) == interface, let address = entry.ifa_addr, let netmask = entry.ifa_netmask,
                  address.pointee.sa_family == UInt8(AF_INET) else { continue }
            let ipv4 = { (pointer: UnsafeMutablePointer<sockaddr>) in
                pointer.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) }
            }
            guard let target = probeCandidate(address: ipv4(address), netmask: ipv4(netmask), gateway: gateway.map(value)) else { return nil }
            return IPv4Address(Data([24, 16, 8, 0].map { UInt8(target >> $0 & 0xFF) }))
        }
        return nil
    }

    /// Alt ağın ilk adreslerinden ağ geçidi ve bu cihaz olmayanı (paket gönderilmez, adreste cihaz olması gerekmez).
    static func probeCandidate(address: UInt32, netmask: UInt32, gateway: UInt32?) -> UInt32? {
        let network = address & netmask
        let broadcast = network | ~netmask
        return (1 ... 3).lazy.map { network + $0 }.first { $0 < broadcast && $0 != address && $0 != gateway }
    }

    static func isPolicyDenied(_ error: NWError) -> Bool {
        if case let .dns(code) = error { return code == DNSServiceErrorType(kDNSServiceErr_PolicyDenied) }
        return false
    }

    private func report(_ result: NWBrowser.Result, browseId: String) {
        guard case let .service(name, _, _, _) = result.endpoint, !ownNames.contains(name) else { return }
        // Adres uygulama katmanı için opaktır; bağlanırken Bonjour adı Network.framework'e çözdürülür. Geri kabul edilmeyecek
        // ad (denetim karakteri, 63 bayttan uzun; isPeerAddress) bildirilmez. Sınır doluysa yeni servis bildirilmez (G8).
        let address = Self.addressPrefix + name
        guard Self.isPeerAddress(address), services.found(address, endpoint: result.endpoint, browseId: browseId) else { return }
        var txt: [String: String] = [:]
        if case let .bonjour(record) = result.metadata {
            txt = record.dictionary
        }
        onFound?(browseId, address, txt)
    }

    /// Kaybolan servis unutulur; bu taramanın bildirdiği bir servisse uygulamaya da söylenir.
    private func reportLost(_ result: NWBrowser.Result, browseId: String) {
        guard case let .service(name, _, _, _) = result.endpoint, !ownNames.contains(name) else { return }
        let address = Self.addressPrefix + name
        guard services.lost(address, browseId: browseId) else { return }
        onLost?(browseId, address)
    }

    /// Taramanın bu adresi bilip bilmediği (testler kaybolan servisin unutulduğunu dener).
    func knows(_ address: String) -> Bool {
        queue.sync { services.endpoint(for: address) != nil }
    }

    // MARK: - Zarf alışverişi

    public func exchange(address: String, body: String, completion: @escaping (Result<String, Error>) -> Void) {
        queue.async {
            guard let frame = Self.frame(body) else { return completion(.failure(Failure.tooLarge)) }
            guard let endpoint = self.endpoint(for: address) else { return completion(.failure(Failure.badAddress)) }
            let connection = NWConnection(to: endpoint, using: .tcp)
            var finished = false
            let finish: (Result<String, Error>) -> Void = { result in
                guard !finished else { return }
                finished = true
                connection.cancel()
                completion(result)
            }
            connection.stateUpdateHandler = { [weak self] state in
                switch state {
                case .ready:
                    self?.setConnectAccess(.granted)
                    connection.send(content: frame, completion: .contentProcessed { error in
                        if let error { return finish(.failure(error)) }
                        self?.readFrame(connection) { finish($0) }
                    })
                case let .waiting(error), let .failed(error):
                    // Bağlantı reddedildi ya da ad çözülemedi: tekrar denemeyi eşitleme zamanlayıcısı yapar
                    finish(.failure(error))
                    self?.probeConnectAccess()
                default:
                    break
                }
            }
            connection.start(queue: self.queue)
            self.queue.asyncAfter(deadline: .now() + Self.connectTimeout) {
                guard connection.state != .ready else { return }
                finish(.failure(Failure.timeout))
                // Bonjour bağlantısı yerel ağ izni yokken hata vermeden bekler: sebep izin mi, bakılır
                self.probeConnectAccess()
            }
            self.queue.asyncAfter(deadline: .now() + Self.exchangeTimeout) { finish(.failure(Failure.timeout)) }
        }
    }

    private func endpoint(for address: String) -> NWEndpoint? {
        if let known = services.endpoint(for: address) { return known }
        if address.hasPrefix(Self.addressPrefix) {
            return .service(name: String(address.dropFirst(Self.addressPrefix.count)), type: Self.serviceType, domain: "local.", interface: nil)
        }
        // "host:port" veya "[ipv6]:port"
        guard let colon = address.lastIndex(of: ":"), let port = NWEndpoint.Port(String(address[address.index(after: colon)...])) else {
            return nil
        }
        let host = address[..<colon].trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        return host.isEmpty ? nil : .hostPort(host: NWEndpoint.Host(host), port: port)
    }

    // MARK: - Çerçeve

    public static func frame(_ body: String) -> Data? {
        let data = Data(body.utf8)
        guard data.count <= maxFrameBytes else { return nil }
        let length = UInt32(data.count)
        var frame = Data([UInt8(length >> 24 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length & 0xFF)])
        frame.append(data)
        return frame
    }

    private func readFrame(_ connection: NWConnection, completion: @escaping (Result<String, Error>) -> Void) {
        connection.receive(minimumIncompleteLength: 4, maximumLength: 4) { [weak self] header, _, _, error in
            if let error { return completion(.failure(error)) }
            guard let header, header.count == 4 else { return completion(.failure(Failure.closed)) }
            let length = header.reduce(0) { $0 << 8 | Int($1) }
            guard length <= Self.maxFrameBytes else { return completion(.failure(Failure.tooLarge)) }
            self?.readBody(connection, length: length, body: Body(), completion: completion)
        }
    }

    /// Gelen gövde: parçalar tek tampona eklenir. Tampon her parçada kopyalanıyordu (kapanış eski değeri tuttuğu için
    /// ekleme kopyalıyordu): büyük çerçevede iş karesel büyüyordu (inceleme bulgusu G8). Bellek gelen bayt kadar büyür.
    private final class Body {
        var data = Data()
    }

    private func readBody(_ connection: NWConnection, length: Int, body: Body, completion: @escaping (Result<String, Error>) -> Void) {
        if body.data.count == length {
            guard let text = String(data: body.data, encoding: .utf8) else { return completion(.failure(Failure.unreadable)) }
            return completion(.success(text))
        }
        connection.receive(minimumIncompleteLength: 1, maximumLength: length - body.data.count) { [weak self] data, _, isComplete, error in
            if let error { return completion(.failure(error)) }
            if let data { body.data.append(data) }
            if body.data.count < length, isComplete { return completion(.failure(Failure.closed)) }
            self?.readBody(connection, length: length, body: body, completion: completion)
        }
    }
}
