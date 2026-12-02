import Foundation

/// Mektup kutularına son bakışın kaydı (inceleme bulgusu O5): iPhone'un otomatik doldurma uzantısı her liste açılışında
/// aynı ağda 4 sn tarıyor, iCloud ve Google Drive kutusuna soruyordu; bir dakikada beş açılış hepsini beş kez yapıyordu.
/// Kaynak başına son tamamlanan bakışın zamanı uygulama ile uzantının ortak deposunda durur (iPhone'da App Group); son
/// dakikada bakılmış kaynağa yeniden bakılmaz. Bakılmayan kaynaktan gelmiş mektuplar yine görünür: liste gelen kutusunu
/// her açılışta okur, iCloud'un sessiz bildirimi kutuyu uygulama kapalıyken de boşaltır.
public struct LetterFetchLog {
    public enum Source: String, CaseIterable, Sendable {
        /// Aynı ağdaki cihazlar (Bonjour taraması ve `getir`).
        case network = "ag"
        case icloud
        case drive
    }

    /// Aynı kaynağa en sık bu aralıkla bakılır (saniye).
    public static let interval: TimeInterval = 60

    private let read: (String) -> Double?
    private let write: (String, Double) -> Void

    /// Depo: anahtar başına bir zaman (1970'ten beri saniye).
    public init(read: @escaping (String) -> Double?, write: @escaping (String, Double) -> Void) {
        self.read = read
        self.write = write
    }

    /// Bakılacak kaynaklar: hiç bakılmamış, son bakışından bir dakika geçmiş ya da saati geri alınmış olanlar.
    public func due(at now: Date = Date()) -> [Source] {
        Source.allCases.filter { source in
            guard let last = read(Self.key(source)) else { return true }
            let elapsed = now.timeIntervalSince1970 - last
            return elapsed < 0 || elapsed >= Self.interval
        }
    }

    /// Bakış tamamlandı (yarıda kesilen ya da eksik kalan bakış yazılmaz: bir sonraki açılış yeniden dener).
    public func succeeded(_ source: Source, at now: Date = Date()) {
        write(Self.key(source), now.timeIntervalSince1970)
    }

    static func key(_ source: Source) -> String {
        "codeyzer.posta.son-bakis.\(source.rawValue)"
    }
}
