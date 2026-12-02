import Foundation

/// iPhone otomatik doldurma uzantısında liste ekrandayken mektupla gelen değişiklik (inceleme bulgusu O10). Mektuplar
/// liste açıldıktan 1–4 sn sonra gelebilir; liste o an yeniden kurulunca ("Tüm hesaplar" "github.com için" ve "Diğer
/// hesaplar" diye bölünür ya da araya satır girer) eski düzene nişan alan dokunuş başka hesaba, belki başka sitenin
/// hesabına denk geliyordu. Liste yine eşitleme bitince güncellenir (bant ya da ek düğme yok); görünen satırları değişen
/// listede değişiklikten önce ya da hemen sonra başlayan dokunuş yok sayılır, kullanıcı yeni listede yeniden dokunur.
public enum AutofillListChange {
    /// Listenin bir bölümü: başlığı ve satırlarındaki hesaplar, sırasıyla.
    public typealias Section = (title: String, items: [VaultEntry])

    /// Liste değiştikten sonra dokunuşun hâlâ eski düzene nişan almış sayıldığı süre (saniye): parmak hareketi başlamış
    /// olabilir.
    public static let settleTime: TimeInterval = 0.8

    /// Görünen satırlar değişir mi: bölüm, sıra ve hesabın kimliği, başlığı, kullanıcı adı, adresi (alt satır ve simge
    /// bunlardan çizilir). Yalnız parola ya da kod değiştiyse değişmez: yeni veri listeye dokunmadan alınır.
    public static func changesRows(shown: [Section], latest: [Section]) -> Bool {
        rows(shown) != rows(latest)
    }

    /// Dokunuş kabul edilir mi: liste değişmeden önce ya da değiştikten sonraki `settleTime` içinde başlayan dokunuş eski
    /// düzene nişan almıştır.
    public static func acceptsTap(beganAt: Date, listChangedAt: Date?) -> Bool {
        guard let listChangedAt else { return true }
        return beganAt >= listChangedAt.addingTimeInterval(settleTime)
    }

    private struct Row: Equatable {
        let section: String
        let id: String
        let title: String
        let username: String
        let host: String?
    }

    private static func rows(_ sections: [Section]) -> [Row] {
        sections.flatMap { section in
            section.items.map { Row(section: section.title, id: $0.id, title: $0.title, username: $0.username, host: $0.host) }
        }
    }
}
