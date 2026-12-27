import Foundation

/// Drive kutusundaki bir mektup dosyası: Drive'ın dosya kimliği, uygulamaya özel özelliklerdeki mektup kimliği (`kimlik`)
/// ve gönderen (`gonderen`). Biçim uygulamanınkiyle aynı (src/services/cloudPost/DriveCloudPostService.ts).
public struct DriveLetterFile: Equatable, Sendable {
    /// Mektup dosyasının türü (`tur`): bekleyen mektup ve alıcının "alındı" diye işaretlediği (POSTA_VE_BULUT.md 3.12 ›
    /// Alındı işareti; ortak örnek test-verileri/posta/alindi.json).
    public static let letterKind = "mektup"
    public static let heldKind = "alindi"

    public let fileId: String
    public let letterId: String?
    public let from: String?
    /// Dosyanın bayt cinsinden boyutu (Drive'ın listesinden); bilinmiyorsa nil.
    public let size: Int?
    /// Bu cihaz mektubu gelen kutusuna alıp işaretlemişti (`tur: alindi`).
    public let held: Bool

    public init(fileId: String, letterId: String?, from: String?, size: Int? = nil, held: Bool = false) {
        self.fileId = fileId
        self.letterId = letterId
        self.from = from
        self.size = size
        self.held = held
    }

    /// Drive'ın listesindeki dosya; türü mektup ya da alındı değilse kutunun değildir: nil.
    public init?(fileId: String, properties: [String: String], size: Int?) {
        guard let kind = properties["tur"], kind == Self.letterKind || kind == Self.heldKind else { return nil }
        self.init(fileId: fileId, letterId: properties["kimlik"], from: properties["gonderen"], size: size, held: kind == Self.heldKind)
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
    /// Bir bakışta listelenen en çok dosya: bekleyenler ve işaretlenip gelen kutusunda duranlar (en çok gelen kutusu kadar;
    /// uygulamada CLOUD_LIST_FILES). İşaretliler indirilmez, mektup sınırına girmez.
    public static let listed = 1000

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

/// Buluttan inen mektupların gelen kutusuna girişi (iCloud ve Drive ortak). Zarflar gönderen başına eklenir. Kutuda
/// duranlar (yazmanın içinde bakılır: aynı anda yazan ezemez; duramayanı gönderen buluttan öğrenir) bulutta "alındı" diye
/// işaretlenir (POSTA_VE_BULUT.md 3.12 › Alındı işareti; işaretlenemezse silinir), okunamayanlar (geçerli zarf değil ya da
/// geçici anahtarı yok: kutuya hiç giremez, her bakışta yeniden inerdi) silinir. Mektubun kimliği zarfın geçici anahtarıdır
/// (`epk`), buluttaki kimlik özelliği değil.
public enum LetterIntake {
    /// `items`: buluttaki kimlik (Drive'da dosya, iCloud'da kayıt), zarfın baytları, gönderen. Dönüş: eklenen sayı, buluttan
    /// silinecek okunamayanlar, gelen kutusunda duranlar (işaretlenecek) ve gelen kutusu dolu olduğu için bulutta kalan
    /// okunabilir mektup sayısı.
    public static func take(
        _ items: [(key: String, data: Data, from: String)],
        append: ([[String: Any]], String) -> (added: Int, stored: Set<String>)
    ) -> (added: Int, unreadable: [String], stored: [String], kept: Int) {
        var senders: [(from: String, envelopes: [[String: Any]])] = []
        var letterOf: [String: String] = [:]
        var unreadable: [String] = []
        for item in items {
            guard let envelope = (try? JSONSerialization.jsonObject(with: item.data)) as? [String: Any],
                  let epk = envelope["epk"] as? String else {
                unreadable.append(item.key)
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
        let inInbox = items.map(\.key).filter { letterOf[$0].map(stored.contains) == true }
        let kept = items.filter { letterOf[$0.key].map(stored.contains) == false }.count
        return (added, unreadable, inInbox, kept)
    }
}

/// Drive isteği durum koduyla reddetti (işaretleme kalıcı ret mi: DriveInboxPull.holdRefusedForGood).
public struct DriveRejected: Error {
    public let status: Int

    public init(status: Int) {
        self.status = status
    }
}

/// Bu cihazın Drive kutusu (iPhone'da Drive'ın REST'i, ios/App/Shared/DriveInbox.swift; testte bellekte).
public protocol DriveLetterFiles: Sendable {
    func list() async throws -> [DriveLetterFile]
    func download(_ fileId: String) async throws -> Data
    /// Zaten silinmiş dosya hata değildir.
    func delete(_ fileId: String) async throws
    /// Dosyanın türü "alindi" olur (tek PATCH; içerik ve öteki özellikler kalır).
    func hold(_ fileId: String) async throws
}

/// Drive kutusundaki mektupları açmadan gelen kutusuna alır (inceleme bulgusu O5). Önceden mektuplar tek tek indiriliyor,
/// kutuya hepsi bitince ekleniyordu: uzantı işini bitirip kapanınca indirilenler boşa gidiyordu, tek bir indirme hatası
/// bütün bakışı düşürüyordu. Şimdi dörder dörder aynı anda indirilir, her grup kutuya eklenir ve kutuda duranlar Drive'da
/// "alındı" diye işaretlenir (POSTA_VE_BULUT.md 3.12 › Alındı işareti; 27 Aralık 2026): gönderen mektubun gelen kutusunda
/// beklediğini böyle öğrenir, kasa açılınca uygulama siler. Yalnız kalıcı olarak işaretlenemeyen silinir (önceki sürümün davranışı);
/// geçici hatada (ağ, sunucu) mektup işaretsiz kalır, sonraki bakış yeniden alır.
public enum DriveInboxPull {
    public static let parallel = 4

    /// Kutunun dosyalarından indirilecekler ve atlananlar (uygulamada planDriveFetch, Kotlin'de DriveLetters.plan; ortak örnek
    /// test-verileri/posta/alindi.json): kimliği ya da göndereni olmayan dosyaya dokunulmaz; işaretli mektuptan gelen kutusunda
    /// duran atlanır, olmayan (kutu kayboldu, hesaba giren biri işaretledi) yeniden indirilir; bekleyen her zaman indirilir.
    public static func plan(_ files: [DriveLetterFile], inbox: Set<String>) -> (download: [DriveLetterFile], skip: [DriveLetterFile]) {
        var download: [DriveLetterFile] = []
        var skip: [DriveLetterFile] = []
        for file in files {
            guard let letterId = file.letterId, file.from != nil else { continue }
            if file.held && inbox.contains(letterId) { skip.append(file) } else { download.append(file) }
        }
        return (download, skip)
    }

    /// `inbox`: gelen kutusundaki mektupların kimlikleri (InboxFile.ids). `append`: gönderen başına zarflar → eklenen sayı ve
    /// kutuda duranların kimlikleri (zarfın `epk`'sı; InboxFile.append). Dönüş: eklenen mektup sayısı ve bakışın tamamlanıp
    /// tamamlanmadığı (indirilemeyen, işaretlenemeyen ya da silinemeyen dosya kaldıysa false: bir sonraki bakış yeniden dener).
    /// Liste alınamazsa hata.
    public static func run(
        _ drive: DriveLetterFiles,
        inbox: Set<String> = [],
        append: ([[String: Any]], String) -> (added: Int, stored: Set<String>)
    ) async throws -> (added: Int, complete: Bool) {
        let listed = plan(try await drive.list(), inbox: inbox).download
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
            if await !delete(taken.unreadable, from: drive) { complete = false }
            // Zaten işaretli olan (gelen kutusunda yoktu, yeniden alındı) bir daha işaretlenmez
            let heldFiles = Set(chunk.filter(\.held).map(\.fileId))
            if await !hold(taken.stored.filter { !heldFiles.contains($0) }, from: drive) { complete = false }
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

    /// İşaretleme kalıcı olarak reddedildi (istek ya da alan geçersiz): mektup silinir. Ağ hatası (durum yok), belirteç, izin ya da
    /// hız sınırı (401, 403, 408, 429), zaten olmayan dosya (404) ve sunucu hatası geçicidir: mektup işaretsiz kalır (uygulamada
    /// holdRefusedForGood; ortak örnek alindi.json › isaretlenemeyince).
    public static func holdRefusedForGood(_ status: Int?) -> Bool {
        guard let status else { return false }
        return (400..<500).contains(status) && ![401, 403, 404, 408, 429].contains(status)
    }

    /// Kalıcı olarak işaretlenemeyen silinir; hepsi işaretlendiyse ya da silindiyse true (geçici hatada false: yeniden denenir).
    private static func hold(_ fileIds: [String], from drive: DriveLetterFiles) async -> Bool {
        await withTaskGroup(of: Bool.self) { group in
            for fileId in fileIds {
                group.addTask {
                    do {
                        try await drive.hold(fileId)
                        return true
                    } catch {
                        guard holdRefusedForGood((error as? DriveRejected)?.status) else { return false }
                        return (try? await drive.delete(fileId)) != nil
                    }
                }
            }
            var all = true
            for await done in group where !done { all = false }
            return all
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
