import CloudKit
import Foundation

/// iCloud posta kutusu (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): kullanıcının özel iCloud veritabanında her
/// cihazın kendi bölgesi (`posta-<cihaz kimliği>`) vardır; diğer cihazlar oraya mektup bırakır. Mektuplar zaten alıcıya
/// mühürlüdür, iCloud sadece taşır ve yeni mektubu Apple'ın kendi bildirimiyle haber verir; bizim sunucumuz yoktur.
/// Mektup alanları ayrıca CloudKit'in şifreli alanlarındadır (Gelişmiş Veri Koruması açıksa uçtan uca).
public final class IcloudPosta {
    public static let containerIdentifier = "iCloud.com.codeyzer.pass"
    static let recordType = "Mektup"

    /// Mektubun kimliği zarfın geçici anahtarıdır (epk): aynı mektup iki kez yazılırsa tek kayıt kalır.
    public struct Letter {
        public let id: String
        /// Mühürlü zarfın JSON hali; bu katman yorumlamaz.
        public let envelope: String
        /// Gönderen cihaz (kimliği zarfın içinde ayrıca doğrulanır).
        public let from: String

        public init(id: String, envelope: String, from: String) {
            self.id = id
            self.envelope = envelope
            self.from = from
        }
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
    /// CloudKit'in bir istekte verdiği kayıt sayısı: bakış dolunca işlem durdurulur, fazlası indirilmez.
    static let fetchBatch = 50

    /// Bakışa bir mektup daha sığar mı: sayı ve toplam boyut; ilk mektup boyutu ne olursa olsun alınır.
    public static func fits(letters count: Int, bytes: Int, adding size: Int) -> Bool {
        count < fetchLetters && (count == 0 || bytes + size <= fetchBytes)
    }

    /// Bu cihazın kutusundaki mektuplar (silmez), en çok bir bakışın sınırı kadar. Kutu hiç oluşmadıysa boş liste.
    public func fetch(for deviceId: String, completion: @escaping (Result<[Letter], Error>) -> Void) {
        let zoneID = Self.zone(for: deviceId)
        var letters: [Letter] = []
        var bytes = 0
        var full = false
        var missing = false
        let collect = NSLock()
        let configuration = CKFetchRecordZoneChangesOperation.ZoneConfiguration()
        configuration.resultsLimit = Self.fetchBatch
        let operation = CKFetchRecordZoneChangesOperation(recordZoneIDs: [zoneID], configurationsByRecordZoneID: [zoneID: configuration])
        operation.recordWasChangedBlock = { [weak operation] _, result in
            guard case let .success(record) = result, let envelope = record.encryptedValues["zarf"] as? String else { return }
            let letter = Letter(id: record.recordID.recordName, envelope: envelope, from: record.encryptedValues["gonderen"] as? String ?? "")
            let stop: Bool = collect.withLock {
                if full { return false }
                let size = envelope.utf8.count
                guard Self.fits(letters: letters.count, bytes: bytes, adding: size) else {
                    full = true
                    return true
                }
                letters.append(letter)
                bytes += size
                return false
            }
            // Bakış doldu: gerisi kutuda kalır, indirilmez
            if stop { operation?.cancel() }
        }
        operation.recordZoneFetchResultBlock = { _, result in
            if case let .failure(error) = result, Self.isMissingZone(error) { collect.withLock { missing = true } }
        }
        operation.fetchRecordZoneChangesResultBlock = { result in
            collect.withLock {
                // Bakış dolunca durdurulan işlem iptal hatasıyla biter: alınanlar döner
                if full { return completion(.success(letters)) }
                switch result {
                case .success:
                    completion(.success(letters))
                case let .failure(error):
                    let gone = missing || Self.isMissingZone(error)
                    // Kendi kutusu silinmiş: abonelik yeniden kurulurken bölge de yeniden oluşturulur (S20)
                    if gone { self.forget(zoneID) }
                    completion(gone ? .success([]) : .failure(error))
                }
            }
        }
        database.add(operation)
    }

    /// Verilen mektuplardan alıcının kutusunda hâlâ duranlar (alanları indirilmez). Alıcı aldığı mektubu kutusundan
    /// siler: kaybolan mektup ona ulaşmıştır. Kutu hiç yoksa hiçbiri durmuyordur.
    public func remaining(for recipient: String, ids: [String], completion: @escaping (Result<[String], Error>) -> Void) {
        guard !ids.isEmpty else { return completion(.success([])) }
        let zoneID = Self.zone(for: recipient)
        var left: [String] = []
        var failure: Error?
        let collect = NSLock()
        let operation = CKFetchRecordsOperation(recordIDs: ids.map { CKRecord.ID(recordName: $0, zoneID: zoneID) })
        operation.desiredKeys = []
        operation.perRecordResultBlock = { recordID, result in
            collect.withLock {
                switch result {
                case .success:
                    left.append(recordID.recordName)
                case let .failure(error):
                    if (error as? CKError)?.code != .unknownItem, !Self.isMissingZone(error) { failure = failure ?? error }
                }
            }
        }
        operation.fetchRecordsResultBlock = { result in
            collect.withLock {
                // Sorgu başarısızsa hiçbir mektup alınmış sayılmaz
                let error = result.error.flatMap { Self.isMissingZone($0) || Self.onlyUnknownItems($0) ? nil : $0 } ?? failure
                completion(error.map { .failure($0) } ?? .success(left))
            }
        }
        database.add(operation)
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
