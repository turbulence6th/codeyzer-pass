import CloudKit
import Foundation

/// iCloud posta kutusu (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): kullanıcının özel iCloud veritabanında her
/// cihazın kendi bölgesi (`posta-<cihaz kimliği>`) vardır; diğer cihazlar oraya mektup bırakır. Mektuplar zaten alıcıya
/// mühürlüdür, iCloud sadece taşır ve yeni mektubu Apple'ın kendi bildirimiyle haber verir; bizim sunucumuz yoktur.
/// Mektup alanları ayrıca CloudKit'in şifreli alanlarındadır (Gelişmiş Veri Koruması açıksa uçtan uca).
public final class IcloudPosta {
    public static let containerIdentifier = "iCloud.com.codeyzer.pass"
    static let recordType = "Mektup"
    /// Alındı işareti (POSTA_VE_BULUT.md 3.12 › Alındı işareti; ortak örnek test-verileri/posta/alindi.json): kasası kilitli
    /// cihaz gelen kutusuna aldığı mektubu silmez, kaydına `durum = alindi` yazar. Alan düz metindir (şifreli değil): production
    /// şemasındaki `durum` String alanı; şifreli yazmak türle uyuşmuyor, reddediliyordu (27 Aralık 2026, canlı deneme). İşaret Drive'daki
    /// `tur` gibi açıktır, mektubun içi (`zarf`) şifreli kalır. Önceki sürüm alanı okumaz.
    public static let stateField = "durum"
    public static let heldState = "alindi"

    /// Mektubun kimliği zarfın geçici anahtarıdır (epk): aynı mektup iki kez yazılırsa tek kayıt kalır.
    public struct Letter {
        public let id: String
        /// Mühürlü zarfın JSON hali; bu katman yorumlamaz.
        public let envelope: String
        /// Gönderen cihaz (kimliği zarfın içinde ayrıca doğrulanır).
        public let from: String
        /// Bu cihaz mektubu gelen kutusuna alıp işaretlemişti ama mektup gelen kutusunda yok: yeniden alınır, bir daha
        /// işaretlenmez.
        public let held: Bool

        public init(id: String, envelope: String, from: String, held: Bool = false) {
            self.id = id
            self.envelope = envelope
            self.from = from
            self.held = held
        }
    }

    /// Gönderenin sorduğu mektupların alıcının kutusundaki hali: kaydın adı ve `durum` alanı. İşaretli olan gelen kutusundadır,
    /// bilinmeyen değer mektup sayılır (önceki sürüm alanı okumaz), kaydı olmayan alınıp işlenmiştir.
    public static func boxState(_ records: [(name: String, state: String?)], ids: [String]) -> (waiting: [String], held: [String]) {
        let states = Dictionary(records.map { ($0.name, $0.state ?? "") }, uniquingKeysWith: { first, _ in first })
        let present = ids.filter { states[$0] != nil }
        let held = present.filter { states[$0] == heldState }
        return (present.filter { !held.contains($0) }, held)
    }

    private let container: CKContainer
    private let lock = NSLock()
    private var knownZones = Set<String>()

    public init(containerIdentifier: String = IcloudPosta.containerIdentifier) {
        container = CKContainer(identifier: containerIdentifier)
    }

    private var database: CKDatabase {
        container.privateCloudDatabase
    }

    /// iCloud hesabının durumu (Ayarlar › İzinler). unavailable: hesap geçici olarak kullanılamıyor (ör. parola bekliyor).
    public enum Account: String {
        case available, noAccount, restricted, unavailable, unknown
    }

    public func account(_ completion: @escaping (Account) -> Void) {
        container.accountStatus { status, _ in
            switch status {
            case .available: completion(.available)
            case .noAccount: completion(.noAccount)
            case .restricted: completion(.restricted)
            case .temporarilyUnavailable: completion(.unavailable)
            default: completion(.unknown)
            }
        }
    }

    /// Bir kutunun özeti: kaç mektup, zarfların toplam boyutu (bayt), en eski mektup.
    public struct ZoneSummary {
        public let deviceId: String
        public let letters: Int
        public let bytes: Int
        public let oldest: Date?
    }

    /// Kullanıcının iCloud'undaki bütün kutular (bu cihazınki, eşlerinki, listeden çıkarılmış cihazlarınki): ne kadar yer
    /// tuttuğunu görmek için. Mektupların içi açılmaz, sadece boyutları sayılır.
    public func summary(_ completion: @escaping (Result<[ZoneSummary], Error>) -> Void) {
        let zones = CKFetchRecordZonesOperation.fetchAllRecordZonesOperation()
        var found: [CKRecordZone.ID] = []
        let collect = NSLock()
        zones.perRecordZoneResultBlock = { zoneID, result in
            if case .success = result, zoneID.zoneName.hasPrefix("posta-") { collect.withLock { found.append(zoneID) } }
        }
        zones.fetchRecordZonesResultBlock = { [self] result in
            if case let .failure(error) = result { return completion(.failure(error)) }
            let ids = collect.withLock { found }
            guard !ids.isEmpty else { return completion(.success([])) }
            var totals: [String: (letters: Int, bytes: Int, oldest: Date?)] = [:]
            let records = CKFetchRecordZoneChangesOperation(
                recordZoneIDs: ids,
                configurationsByRecordZoneID: Dictionary(uniqueKeysWithValues: ids.map { ($0, CKFetchRecordZoneChangesOperation.ZoneConfiguration()) })
            )
            records.recordWasChangedBlock = { recordID, result in
                guard case let .success(record) = result else { return }
                let size = ((record.encryptedValues["zarf"] as? String)?.utf8.count ?? 0) + ((record.encryptedValues["gonderen"] as? String)?.utf8.count ?? 0)
                collect.withLock {
                    var total = totals[recordID.zoneID.zoneName] ?? (0, 0, nil)
                    total.letters += 1
                    total.bytes += size
                    if let created = record.creationDate, total.oldest.map({ created < $0 }) ?? true { total.oldest = created }
                    totals[recordID.zoneID.zoneName] = total
                }
            }
            records.fetchRecordZoneChangesResultBlock = { result in
                if case let .failure(error) = result { return completion(.failure(error)) }
                let summaries = collect.withLock {
                    ids.map { id -> ZoneSummary in
                        let total = totals[id.zoneName] ?? (0, 0, nil)
                        return ZoneSummary(deviceId: String(id.zoneName.dropFirst("posta-".count)), letters: total.letters, bytes: total.bytes, oldest: total.oldest)
                    }
                }
                completion(.success(summaries))
            }
            database.add(records)
        }
        database.add(zones)
    }

    /// iCloud'un kalıcı olarak reddettiği işlem: depolama dolu ya da hesap yok. Ağ hataları gibi geçici olanlar nil.
    /// Kayıt kayıt sonuçlanan işlemde hata kaydın kendisinde ya da kısmi hatanın içinde gelir.
    public static func issue(of error: Error) -> String? {
        guard let error = error as? CKError else { return nil }
        let errors = error.code == .partialFailure ? Array((error.partialErrorsByItemID ?? [:]).values) : [error]
        let codes = errors.compactMap { ($0 as? CKError)?.code }
        if codes.contains(.quotaExceeded) { return "icloud-dolu" }
        if codes.contains(.notAuthenticated) { return "icloud-hesap" }
        return nil
    }

    /// Mektupları alıcının kutusuna bırakır; kutu yoksa oluşturulur.
    public func send(to recipient: String, letters: [Letter], completion: @escaping (Error?) -> Void) {
        guard !letters.isEmpty else { return completion(nil) }
        let zoneID = Self.zone(for: recipient)
        ensureZone(zoneID) { [self] error in
            if let error { return completion(error) }
            let records = letters.map { letter -> CKRecord in
                let record = CKRecord(recordType: Self.recordType, recordID: CKRecord.ID(recordName: letter.id, zoneID: zoneID))
                record.encryptedValues["zarf"] = letter.envelope
                record.encryptedValues["gonderen"] = letter.from
                return record
            }
            // İşlem, kayıtlar tek tek başarısız olsa da "başarılı" biter: her kaydın sonucuna bakılır
            var failure: Error?
            let collect = NSLock()
            let operation = CKModifyRecordsOperation(recordsToSave: records, recordIDsToDelete: nil)
            operation.savePolicy = .allKeys
            operation.perRecordSaveBlock = { _, result in
                if let error = result.error { collect.withLock { failure = failure ?? error } }
            }
            operation.modifyRecordsResultBlock = { result in
                let error = result.error ?? collect.withLock { failure }
                if let error, Self.isMissingZone(error) {
                    // Bölge silinmiş (başka cihaz ya da kullanıcı Ayarlar'dan iCloud verisini sildi): bir sonraki denemede
                    // yeniden oluşturulur. Toplu işlemin hatası kısmi hatadır (inceleme bulgusu S20)
                    self.forget(zoneID)
                }
                completion(error)
            }
            database.add(operation)
        }
    }

    /// Bir bakışta alınan en çok mektup ve zarfların toplam boyutu (inceleme bulgusu H7; uygulamada CLOUD_FETCH_LETTERS,
    /// src/services/cloudPost/CloudPostService.ts): iCloud hesabına giren biri kutuyu binlerce kayıtla doldurursa iPhone
    /// uzantısı ve Mac'in ağ yardımcısı belleği aşmasın. Gerisi kutuda kalır, sonraki bakışta gelir. Tek kayıt zaten
    /// 1 MB'ı geçemez (CloudKit'in sınırı).
    public static let fetchLetters = 500
    public static let fetchBytes = 16 * 1024 * 1024
    /// Zarfların bir istekte indirilen kayıt sayısı: bakış dolunca durulur, fazlası indirilmez.
    static let fetchBatch = 50
    /// Bakışa bir mektup daha sığar mı: sayı ve toplam boyut; ilk mektup boyutu ne olursa olsun alınır.
    public static func fits(letters count: Int, bytes: Int, adding size: Int) -> Bool {
        count < fetchLetters && (count == 0 || bytes + size <= fetchBytes)
    }

    /// Bu cihazın kutusundaki mektuplar (silmez), en çok bir bakışın sınırı kadar. Kutu hiç oluşmadıysa boş liste. `skipping`:
    /// gelen kutusundaki mektuplar; işaretli olanlardan bunlar verilmez, bakışın sınırına girmez. Önce kayıtların yalnız adı ve
    /// `durum`u iner, zarflar yalnız istenenler için (wanted; 27 Aralık 2026 incelemesi, bulgu D): kilitli cihaz her bakışta
    /// gelen kutusundaki işaretli mektupları yeniden indirmez.
    public func fetch(for deviceId: String, skipping: Set<String> = [], completion: @escaping (Result<[Letter], Error>) -> Void) {
        let zoneID = Self.zone(for: deviceId)
        var entries: [(name: String, held: Bool)] = []
        var missing = false
        let collect = NSLock()
        let configuration = CKFetchRecordZoneChangesOperation.ZoneConfiguration()
        configuration.desiredKeys = [Self.stateField]
        let operation = CKFetchRecordZoneChangesOperation(recordZoneIDs: [zoneID], configurationsByRecordZoneID: [zoneID: configuration])
        operation.recordWasChangedBlock = { _, result in
            guard case let .success(record) = result else { return }
            let held = record[Self.stateField] as? String == Self.heldState
            collect.withLock { entries.append((record.recordID.recordName, held)) }
        }
        operation.recordZoneFetchResultBlock = { _, result in
            if case let .failure(error) = result, Self.isMissingZone(error) { collect.withLock { missing = true } }
        }
        operation.fetchRecordZoneChangesResultBlock = { [self] result in
            let (listed, gone) = collect.withLock { (entries, missing) }
            switch result {
            case .success:
                download(Self.wanted(listed, skipping: skipping), in: zoneID, completion: completion)
            case let .failure(error):
                let gone = gone || Self.isMissingZone(error)
                // Kendi kutusu silinmiş: abonelik yeniden kurulurken bölge de yeniden oluşturulur (S20)
                if gone { forget(zoneID) }
                completion(gone ? .success([]) : .failure(error))
            }
        }
        database.add(operation)
    }

    /// Zarfı indirilecek kayıtlar, kutudaki sırayla: işaretli olup gelen kutusunda duran atlanır (kasa açılınca uygulama siler),
    /// en çok bir bakışın sayısı kadar.
    public static func wanted(_ entries: [(name: String, held: Bool)], skipping: Set<String>) -> [String] {
        Array(entries.filter { !($0.held && skipping.contains($0.name)) }.prefix(fetchLetters).map(\.name))
    }

    /// İndirilen mektuplar istenen sırayla, bakışın sınırına kadar (fits); gelmeyen (bu arada silinen, zarfsız) atlanır, sınırı
    /// aşan ve sonrakiler kutuda kalır.
    public static func take(_ wanted: [String], downloaded: [String: Letter]) -> [Letter] {
        var letters: [Letter] = []
        var bytes = 0
        for name in wanted {
            guard let letter = downloaded[name] else { continue }
            let size = letter.envelope.utf8.count
            guard fits(letters: letters.count, bytes: bytes, adding: size) else { break }
            letters.append(letter)
            bytes += size
        }
        return letters
    }

    /// Zarflar fetchBatch'lik gruplarla iner: bakış dolunca (bir mektup sığmadı) durulur, gerisi indirilmez (bellek sınırı).
    private func download(
        _ names: [String], from start: Int = 0, into downloaded: [String: Letter] = [:], in zoneID: CKRecordZone.ID,
        completion: @escaping (Result<[Letter], Error>) -> Void
    ) {
        let end = min(start + Self.fetchBatch, names.count)
        guard start < end else { return completion(.success(Self.take(names, downloaded: downloaded))) }
        var merged = downloaded
        var failure: Error?
        let collect = NSLock()
        let operation = CKFetchRecordsOperation(recordIDs: names[start..<end].map { CKRecord.ID(recordName: $0, zoneID: zoneID) })
        operation.desiredKeys = ["zarf", "gonderen", Self.stateField]
        operation.perRecordResultBlock = { recordID, result in
            collect.withLock {
                switch result {
                case let .success(record):
                    guard let envelope = record.encryptedValues["zarf"] as? String else { return }
                    let held = record[Self.stateField] as? String == Self.heldState
                    merged[recordID.recordName] = Letter(id: recordID.recordName, envelope: envelope, from: record.encryptedValues["gonderen"] as? String ?? "", held: held)
                case let .failure(error):
                    if !Self.gone(error) { failure = failure ?? error }
                }
            }
        }
        operation.fetchRecordsResultBlock = { [self] result in
            let (all, error) = collect.withLock {
                (merged, result.error.flatMap { Self.isMissingZone($0) || Self.onlyUnknownItems($0) ? nil : $0 } ?? failure)
            }
            if let error { return completion(.failure(error)) }
            let fetched = Array(names[..<end])
            let taken = Self.take(fetched, downloaded: all)
            // Bakış doldu: indirilenlerden biri sığmadı
            if taken.count < fetched.filter({ all[$0] != nil }).count { return completion(.success(taken)) }
            download(names, from: end, into: all, in: zoneID, completion: completion)
        }
        database.add(operation)
    }

    /// Verilen mektuplardan alıcının kutusunda hâlâ duranlar: bekleyenler ve alıcının "alındı" diye işaretledikleri (zarf
    /// indirilmez, yalnız `durum`). Alıcı işlediği mektubu kutusundan siler: kaybolan mektup ona ulaşmıştır. Kutu hiç yoksa
    /// hiçbiri durmuyordur.
    public func remaining(for recipient: String, ids: [String], completion: @escaping (Result<(waiting: [String], held: [String]), Error>) -> Void) {
        guard !ids.isEmpty else { return completion(.success(([], []))) }
        let zoneID = Self.zone(for: recipient)
        var found: [(name: String, state: String?)] = []
        var failure: Error?
        let collect = NSLock()
        let operation = CKFetchRecordsOperation(recordIDs: ids.map { CKRecord.ID(recordName: $0, zoneID: zoneID) })
        operation.desiredKeys = [Self.stateField]
        operation.perRecordResultBlock = { recordID, result in
            collect.withLock {
                switch result {
                case let .success(record):
                    found.append((recordID.recordName, record[Self.stateField] as? String))
                case let .failure(error):
                    if (error as? CKError)?.code != .unknownItem, !Self.isMissingZone(error) { failure = failure ?? error }
                }
            }
        }
        operation.fetchRecordsResultBlock = { result in
            collect.withLock {
                // Sorgu başarısızsa hiçbir mektup alınmış sayılmaz
                let error = result.error.flatMap { Self.isMissingZone($0) || Self.onlyUnknownItems($0) ? nil : $0 } ?? failure
                completion(error.map { .failure($0) } ?? .success(Self.boxState(found, ids: ids)))
            }
        }
        database.add(operation)
    }

    /// Gelen kutusuna alınan mektuplar silinmez, "alındı" diye işaretlenir: kayda yalnız `durum` yazılır (değişen alan; zarf ve
    /// gönderen kalır). Yalnız var olan kayıt işaretlenir (27 Aralık 2026 incelemesi, bulgu D): kayıt önce okunur (yalnız `durum`),
    /// sonra değişiklik etiketiyle kaydedilir (ifServerRecordUnchanged): bu arada silinen kayıt (gönderen giden kutusundan düşürdü)
    /// yeniden oluşmaz, yok sayılır. Kalıcı olarak reddedilen (refusedForGood: ör. production şeması alanı bilmiyor) silinir, önceki
    /// sürümdeki gibi; geçici hatada mektup işaretsiz kalır ve hata döner (sonraki bakış yeniden alıp işaretler).
    public func hold(for deviceId: String, ids: [String], completion: @escaping (Error?) -> Void) {
        guard !ids.isEmpty else { return completion(nil) }
        let zoneID = Self.zone(for: deviceId)
        var records: [CKRecord] = []
        var failure: Error?
        let collect = NSLock()
        let operation = CKFetchRecordsOperation(recordIDs: ids.map { CKRecord.ID(recordName: $0, zoneID: zoneID) })
        operation.desiredKeys = [Self.stateField]
        operation.perRecordResultBlock = { _, result in
            collect.withLock {
                switch result {
                case let .success(record): records.append(record)
                case let .failure(error): if !Self.gone(error) { failure = failure ?? error }
                }
            }
        }
        operation.fetchRecordsResultBlock = { [self] result in
            let (found, error) = collect.withLock {
                (records, result.error.flatMap { Self.isMissingZone($0) || Self.onlyUnknownItems($0) ? nil : $0 } ?? failure)
            }
            mark(found, of: deviceId, failure: error, completion: completion)
        }
        database.add(operation)
    }

    private func mark(_ records: [CKRecord], of deviceId: String, failure earlier: Error?, completion: @escaping (Error?) -> Void) {
        guard !records.isEmpty else { return completion(earlier) }
        records.forEach { $0[Self.stateField] = Self.heldState as CKRecordValue }
        var refused = Set<String>()
        var failure = earlier
        let collect = NSLock()
        let operation = CKModifyRecordsOperation(recordsToSave: records, recordIDsToDelete: nil)
        operation.savePolicy = .ifServerRecordUnchanged
        operation.perRecordSaveBlock = { recordID, result in
            guard let error = result.error, !Self.gone(error) else { return }
            collect.withLock {
                if Self.refusedForGood(error) { refused.insert(recordID.recordName) } else { failure = failure ?? error }
            }
        }
        operation.modifyRecordsResultBlock = { [self] result in
            let (doomed, error) = collect.withLock { () -> ([String], Error?) in
                // Bütün işlemin hatası (kısmi değil): kayıt kayıt gelmemiş olabilir
                if let whole = result.error, (whole as? CKError)?.code != .partialFailure {
                    return Self.refusedForGood(whole) ? (records.map(\.recordID.recordName), failure) : (Array(refused), failure ?? whole)
                }
                return (Array(refused), failure)
            }
            remove(for: deviceId, ids: doomed) { removeError in completion(error ?? removeError) }
        }
        database.add(operation)
    }

    /// İşaretleme kalıcı olarak reddedildi: istek ya da alan geçersiz (production şeması alanı bilmiyorsa CloudKit "Invalid
    /// Arguments" der). Ağ, hesap, hız sınırı, kayıt değişti gibi hatalar geçicidir: mektup işaretsiz kalır.
    public static func refusedForGood(_ error: Error) -> Bool {
        guard let error = error as? CKError else { return false }
        if error.code == .partialFailure, let errors = error.partialErrorsByItemID?.values, !errors.isEmpty {
            return errors.allSatisfy { refusedForGood($0) }
        }
        return [.invalidArguments, .serverRejectedRequest].contains(error.code)
    }

    /// Kayıt ya da bölge yok: silinmiş ya da hiç oluşmamış.
    static func gone(_ error: Error) -> Bool {
        (error as? CKError)?.code == .unknownItem || isMissingZone(error)
    }

    /// İşlenen mektupları kutudan siler; zaten silinmiş olanlar sorun değildir.
    public func remove(for deviceId: String, ids: [String], completion: @escaping (Error?) -> Void) {
        guard !ids.isEmpty else { return completion(nil) }
        let zoneID = Self.zone(for: deviceId)
        var failure: Error?
        let collect = NSLock()
        let operation = CKModifyRecordsOperation(recordsToSave: nil, recordIDsToDelete: ids.map { CKRecord.ID(recordName: $0, zoneID: zoneID) })
        operation.perRecordDeleteBlock = { _, result in
            if let error = result.error, !Self.isMissingZone(error), (error as? CKError)?.code != .unknownItem {
                collect.withLock { failure = failure ?? error }
            }
        }
        operation.modifyRecordsResultBlock = { result in
            let error = result.error.flatMap { Self.isMissingZone($0) || Self.onlyUnknownItems($0) ? nil : $0 }
            completion(error ?? collect.withLock { failure })
        }
        database.add(operation)
    }

    /// Kutuya mektup gelince sessiz bildirim: iOS uygulamayı arka planda uyandırır. Kutu yoksa oluşturulur; tekrar
    /// çağrılması zararsızdır.
    public func subscribe(for deviceId: String, completion: @escaping (Error?) -> Void) {
        let zoneID = Self.zone(for: deviceId)
        ensureZone(zoneID) { [self] error in
            if let error { return completion(error) }
            let subscription = CKRecordZoneSubscription(zoneID: zoneID, subscriptionID: "posta-\(deviceId)")
            let info = CKSubscription.NotificationInfo()
            info.shouldSendContentAvailable = true
            subscription.notificationInfo = info
            var failure: Error?
            let operation = CKModifySubscriptionsOperation(subscriptionsToSave: [subscription], subscriptionIDsToDelete: nil)
            operation.perSubscriptionSaveBlock = { _, result in failure = failure ?? result.error }
            operation.modifySubscriptionsResultBlock = { result in
                let error = result.error ?? failure
                // Bölge bu arada silindiyse bir sonraki denemede yeniden oluşturulur (S20)
                if let error, Self.isMissingZone(error) { self.forget(zoneID) }
                completion(error)
            }
            database.add(operation)
        }
    }

    /// Gelen sessiz bildirim bu cihazın kutusuna mı ait.
    public static func isLetterNotification(_ userInfo: [AnyHashable: Any], for deviceId: String) -> Bool {
        guard let notification = CKNotification(fromRemoteNotificationDictionary: userInfo) as? CKRecordZoneNotification else { return false }
        return notification.recordZoneID?.zoneName == zone(for: deviceId).zoneName
    }

    static func zone(for deviceId: String) -> CKRecordZone.ID {
        CKRecordZone.ID(zoneName: "posta-\(deviceId)", ownerName: CKCurrentUserDefaultName)
    }

    private func ensureZone(_ zoneID: CKRecordZone.ID, completion: @escaping (Error?) -> Void) {
        if lock.withLock({ knownZones.contains(zoneID.zoneName) }) { return completion(nil) }
        let operation = CKModifyRecordZonesOperation(recordZonesToSave: [CKRecordZone(zoneID: zoneID)], recordZoneIDsToDelete: nil)
        operation.modifyRecordZonesResultBlock = { [self] result in
            if case .success = result { lock.withLock { _ = knownZones.insert(zoneID.zoneName) } }
            completion(result.error)
        }
        database.add(operation)
    }

    private func forget(_ zoneID: CKRecordZone.ID) {
        lock.withLock { _ = knownZones.remove(zoneID.zoneName) }
    }

    /// Bölge yok: silinmiş (başka cihaz ya da kullanıcı Ayarlar'dan), hiç oluşmamış; toplu işlemde kısmi hatanın içinde.
    public static func isMissingZone(_ error: Error) -> Bool {
        guard let error = error as? CKError else { return false }
        if error.code == .zoneNotFound || error.code == .userDeletedZone { return true }
        guard error.code == .partialFailure, let errors = error.partialErrorsByItemID?.values, !errors.isEmpty else { return false }
        return errors.allSatisfy { isMissingZone($0) }
    }

    private static func onlyUnknownItems(_ error: Error) -> Bool {
        guard let error = error as? CKError, error.code == .partialFailure, let errors = error.partialErrorsByItemID?.values else { return false }
        return errors.allSatisfy { ($0 as? CKError)?.code == .unknownItem }
    }
}

private extension Result {
    var error: Failure? {
        if case let .failure(error) = self { return error }
        return nil
    }
}
