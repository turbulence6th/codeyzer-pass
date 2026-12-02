import Foundation

/// Süreçler arasında paylaşılan dosya: iPhone'da uygulama ile otomatik doldurma uzantısı aynı App Group klasörüne yazar
/// (inceleme bulgusu O3). Okuma, değiştirme ve yazma yanındaki kilit dosyasıyla (`<ad>.kilit`, flock) tek iştir: başka
/// bir süreç ya da iş parçacığı arada yazamaz. Kilit açık dosya başınadır: aynı süreçte ayrı açılan dosyalar da birbirini
/// bekler. Kilit yalnız bu kısa iş boyunca tutulur (askıya alınan uygulama paylaşılan klasörde kilit tutmamalı). Yazma
/// geçici dosya + yeniden adlandırmayla yapılır: kilitsiz okuyan da yarım dosya görmez.
public struct LockedFile {
    public let url: URL

    public init(url: URL) {
        self.url = url
    }

    public enum Failure: Error {
        case lock(Int32)
    }

    public func read() throws -> String? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try String(contentsOf: url, encoding: .utf8)
    }

    /// Okuma, değiştirme ve yazma tek işte. Değer nil olursa dosya silinir; değişmezse dosyaya dokunulmaz.
    public func update<T>(_ change: (inout String?) throws -> T) throws -> T {
        try locked {
            let before = try read()
            var value = before
            let result = try change(&value)
            if value != before { try write(value) }
            return result
        }
    }

    /// Karşılaştırarak yazma: dosya hâlâ `expected` ise `value` yazılır (nil: silinir) ve true döner; arada başka biri
    /// yazdıysa dokunulmaz, false döner. Uygulama (JS) okuduğu kutuyu böyle yazar (SharedStoragePlugin.replace).
    public func replace(with value: String?, expected: String?) throws -> Bool {
        try update { current in
            guard current == expected else { return false }
            current = value
            return true
        }
    }

    private func locked<T>(_ work: () throws -> T) throws -> T {
        let descriptor = open(url.path + ".kilit", O_RDWR | O_CREAT | O_CLOEXEC, 0o600)
        guard descriptor >= 0 else { throw Failure.lock(errno) }
        defer { close(descriptor) }
        while flock(descriptor, LOCK_EX) != 0 {
            guard errno == EINTR else { throw Failure.lock(errno) }
        }
        defer { flock(descriptor, LOCK_UN) }
        return try work()
    }

    private func write(_ value: String?) throws {
        guard let value else {
            if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
            return
        }
        try Data(value.utf8).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

/// Gelen kutusu: uygulamanın kullandığı dosyanın aynısı (src/app/postOffice.ts), { v: 1, letters: [{ envelope, from,
/// receivedAt }] }. Mektuplar mühürlüdür; kasa açılınca uygulama birleştirir, otomatik doldurma listede gösterir.
public struct InboxFile {
    public static let key = "codeyzer.gelen"
    /// Kutunun sınırı (uygulamadaki gibi): 500 mektup ya da zarfların toplamı 16 MB.
    public static let limit = 500
    public static let maxBytes = 16 * 1024 * 1024

    public let file: LockedFile

    public init(directory: URL) {
        file = LockedFile(url: directory.appendingPathComponent(Self.key, isDirectory: false))
    }

    /// Kutudaki zarflar (sırayla).
    public func letters() -> [Any] {
        Self.entries((try? file.read()) ?? nil).compactMap { $0["envelope"] }
    }

    /// Kutudaki mektupların kimlikleri (zarfın geçici anahtarı, epk).
    public func ids() -> [String] {
        Self.ids(Self.entries((try? file.read()) ?? nil))
    }

    /// Aynı mektup ikinci kez eklenmez. Kutu doluysa mektup eklenmez, eskisi de atılmaz (inceleme bulgusu H7; uygulamada
    /// postOffice.ts › receive): sahte zarflarla doldurulan kutu gerçek mektupları düşürmesin. Mektuplar sırayla alınır,
    /// sığmayanla birlikte gerisi bulutta kalır, kasa açılıp kutu boşalınca gelir. Okuma ve yazma tek işte. Dönüş: eklenen
    /// mektup sayısı ve verilenlerden yazmadan sonra kutuda duranlar (eklenen ya da zaten olan): buluttan yalnız bunlar
    /// silinir. Yazılamazsa hiçbiri durmuyor sayılır.
    public func append(_ envelopes: [[String: Any]], from: String, at date: Date = Date()) -> (added: Int, stored: Set<String>) {
        let given = Set(envelopes.compactMap { $0["epk"] as? String })
        guard !given.isEmpty else { return (0, []) }
        do {
            return try file.update { raw in
                var letters = Self.entries(raw)
                var known = Set(Self.ids(letters))
                var bytes = letters.reduce(0) { $0 + Self.size(of: $1["envelope"]) }
                let receivedAt = Int((date.timeIntervalSince1970 * 1000).rounded())
                var added = 0
                for envelope in envelopes {
                    guard let epk = envelope["epk"] as? String, !known.contains(epk) else { continue }
                    let size = Self.size(of: envelope)
                    if letters.count >= Self.limit || bytes + size > Self.maxBytes { break }
                    known.insert(epk)
                    letters.append(["envelope": envelope, "from": from, "receivedAt": receivedAt])
                    bytes += size
                    added += 1
                }
                if added > 0 {
                    let data = try JSONSerialization.data(withJSONObject: ["v": 1, "letters": letters])
                    raw = String(decoding: data, as: UTF8.self)
                }
                return (added, given.intersection(Self.ids(letters)))
            }
        } catch {
            return (0, [])
        }
    }

    /// Zarfın JSON halinin boyutu (uygulamada JSON.stringify(envelope).length).
    private static func size(of envelope: Any?) -> Int {
        guard let envelope, JSONSerialization.isValidJSONObject(envelope) else { return 0 }
        return (try? JSONSerialization.data(withJSONObject: envelope))?.count ?? 0
    }

    private static func ids(_ letters: [[String: Any]]) -> [String] {
        letters.compactMap { ($0["envelope"] as? [String: Any])?["epk"] as? String }
    }

    private static func entries(_ raw: String?) -> [[String: Any]] {
        guard let raw,
              let object = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any],
              object["v"] as? Int == 1,
              let letters = object["letters"] as? [[String: Any]] else { return [] }
        return letters
    }
}
