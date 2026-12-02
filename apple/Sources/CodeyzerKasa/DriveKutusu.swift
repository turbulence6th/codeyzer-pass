import Foundation

/// Drive kutusundaki bir mektup dosyası: Drive'ın dosya kimliği, uygulamaya özel özelliklerdeki mektup kimliği (`kimlik`)
/// ve gönderen (`gonderen`). Biçim uygulamanınkiyle aynı (src/services/cloudPost/DriveCloudPostService.ts).
public struct DriveLetterFile: Equatable, Sendable {
    public let fileId: String
    public let letterId: String?
    public let from: String?
    /// Dosyanın bayt cinsinden boyutu (Drive'ın listesinden); bilinmiyorsa nil.
    public let size: Int?

    public init(fileId: String, letterId: String?, from: String?, size: Int? = nil) {
        self.fileId = fileId
        self.letterId = letterId
        self.from = from
        self.size = size
    }
}

/// Bir bakışta buluttan alınan en çok mektup ve zarfların toplam boyutu: gelen kutusunun sınırı (inceleme bulgusu H7;
/// uygulamada CLOUD_FETCH_LETTERS, src/services/cloudPost/CloudPostService.ts). Bulut hesabına giren biri kutuyu binlerce
/// büyük dosyayla doldurursa iPhone uzantısı belleği aşmasın; gerisi kutuda kalır, sonraki bakışta gelir. Tek mektup
/// eşitleme motorunun zarf sınırını geçemez: daha büyüğü açılamaz, indirilmeden silinir.
public enum CloudFetchLimit {
    public static let letters = 500
    public static let bytes = 16 * 1024 * 1024
    public static let letterBytes = 16 * 1024 * 1024

    /// Sırayla, bakışın sınırına kadar: en çok `letters` mektup, toplamı en çok `bytes` (ilk mektup her zaman alınır).
    public static func select<T>(_ items: [T], size: (T) -> Int) -> [T] {
        var total = 0
        var selected: [T] = []
        for item in items {
            let next = size(item)
            guard selected.count < letters, selected.isEmpty || total + next <= bytes else { break }
            selected.append(item)
            total += next
        }
        return selected
    }
}

/// Buluttan inen mektupların gelen kutusuna girişi (iCloud ve Drive ortak). Zarflar gönderen başına eklenir; buluttan
/// silinecekler kutuda duranlar (yazmanın içinde bakılır: aynı anda yazan ezemez; duramayanı gönderen buluttan öğrenir)
/// ve okunamayanlar (geçerli zarf değil ya da geçici anahtarı yok: kutuya hiç giremez, her bakışta yeniden inerdi).
/// Mektubun kimliği zarfın geçici anahtarıdır (`epk`), buluttaki kimlik özelliği değil.
public enum LetterIntake {
    /// `items`: buluttaki kimlik (Drive'da dosya, iCloud'da kayıt), zarfın baytları, gönderen. Dönüş: eklenen sayı,
    /// buluttan silinecek kimlikler ve gelen kutusu dolu olduğu için bulutta kalan okunabilir mektup sayısı.
    public static func take(
        _ items: [(key: String, data: Data, from: String)],
        append: ([[String: Any]], String) -> (added: Int, stored: Set<String>)
    ) -> (added: Int, removable: [String], kept: Int) {
        var senders: [(from: String, envelopes: [[String: Any]])] = []
        var letterOf: [String: String] = [:]
        var removable: [String] = []
        for item in items {
            guard let envelope = (try? JSONSerialization.jsonObject(with: item.data)) as? [String: Any],
                  let epk = envelope["epk"] as? String else {
                removable.append(item.key)
                continue
            }
            letterOf[item.key] = epk
            if let index = senders.firstIndex(where: { $0.from == item.from }) {
                senders[index].envelopes.append(envelope)
            } else {
                senders.append((item.from, [envelope]))
            }
        }
        var added = 0
        var stored = Set<String>()
        for sender in senders {
            let appended = append(sender.envelopes, sender.from)
            added += appended.added
            stored.formUnion(appended.stored)
        }
        removable += items.map(\.key).filter { letterOf[$0].map(stored.contains) == true }
        let kept = items.filter { letterOf[$0.key].map(stored.contains) == false }.count
        return (added, removable, kept)
    }
}

/// Bu cihazın Drive kutusu (iPhone'da Drive'ın REST'i, ios/App/Shared/DriveInbox.swift; testte bellekte).
public protocol DriveLetterFiles: Sendable {
    func list() async throws -> [DriveLetterFile]
    func download(_ fileId: String) async throws -> Data
    /// Zaten silinmiş dosya hata değildir.
    func delete(_ fileId: String) async throws
}

/// Drive kutusundaki mektupları açmadan gelen kutusuna alır (inceleme bulgusu O5). Önceden mektuplar tek tek indiriliyor,
/// kutuya hepsi bitince ekleniyordu: uzantı işini bitirip kapanınca indirilenler boşa gidiyordu, tek bir indirme hatası
/// bütün bakışı düşürüyordu. Şimdi dörder dörder aynı anda indirilir, her grup kutuya eklenir ve kutuda duranlar
/// Drive'dan silinir (gönderen ulaştığını böyle öğrenir).
public enum DriveInboxPull {
    public static let parallel = 4

    /// `append`: gönderen başına zarflar → eklenen sayı ve kutuda duranların kimlikleri (zarfın `epk`'sı; InboxFile.append).
    /// Dönüş: eklenen mektup sayısı ve kutunun tamamen boşaltılıp boşaltılmadığı (indirilemeyen ya da silinemeyen dosya
    /// kaldıysa false: bir sonraki bakış yeniden dener). Liste alınamazsa hata.
    public static func run(
        _ drive: DriveLetterFiles,
        append: ([[String: Any]], String) -> (added: Int, stored: Set<String>)
    ) async throws -> (added: Int, complete: Bool) {
        // Özellikleri eksik dosya bu biçimin değil: dokunulmaz
        let listed = try await drive.list().filter { $0.letterId != nil && $0.from != nil }
        var added = 0
        var complete = true
        // Açılamayacak kadar büyük mektup indirilmez, okunamayan gibi silinir (inceleme bulgusu H7)
        let oversized = listed.filter { ($0.size ?? 0) > CloudFetchLimit.letterBytes }
        if await !delete(oversized.map(\.fileId), from: drive) { complete = false }
        // Eskiden yeniye, bir bakışın sınırına kadar: gerisi Drive'da kalır
        let files = CloudFetchLimit.select(listed.filter { ($0.size ?? 0) <= CloudFetchLimit.letterBytes }) { $0.size ?? 0 }
        for start in stride(from: 0, to: files.count, by: parallel) {
            let chunk = Array(files[start..<min(start + parallel, files.count)])
            let contents = await download(chunk, from: drive)
            var items: [(key: String, data: Data, from: String)] = []
            for (file, data) in zip(chunk, contents) {
                // Ağ hatası: dosya Drive'da kalır
                guard let data, let from = file.from else { complete = false; continue }
                items.append((file.fileId, data, from))
            }
            let taken = LetterIntake.take(items, append: append)
            added += taken.added
            if await !delete(taken.removable, from: drive) { complete = false }
            // Gelen kutusu doldu: gerisi Drive'da kalır, indirilmez; kasa açılınca uygulama alır. Hata değildir.
            if taken.kept > 0 { break }
        }
        return (added, complete)
    }

    /// Grubun dosyaları aynı anda; indirilemeyen nil.
    private static func download(_ chunk: [DriveLetterFile], from drive: DriveLetterFiles) async -> [Data?] {
        await withTaskGroup(of: (Int, Data?).self) { group in
            for (index, file) in chunk.enumerated() {
                group.addTask { (index, try? await drive.download(file.fileId)) }
            }
            var contents = [Data?](repeating: nil, count: chunk.count)
            for await (index, data) in group { contents[index] = data }
            return contents
        }
    }

    /// Hepsi silindiyse true.
    private static func delete(_ fileIds: [String], from drive: DriveLetterFiles) async -> Bool {
        await withTaskGroup(of: Bool.self) { group in
            for fileId in fileIds {
                group.addTask { (try? await drive.delete(fileId)) != nil }
            }
            var all = true
            for await deleted in group where !deleted { all = false }
            return all
        }
    }
}
