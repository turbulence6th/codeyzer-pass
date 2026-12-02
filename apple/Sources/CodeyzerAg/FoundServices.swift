/// Taramada bulunan servisler (inceleme bulgusu G8): adres (`bonjour:<örnek adı>`) → bağlanırken kullanılan uç nokta ve onu
/// gören taramalar. Aynı ağdaki biri sınırsız sahte ilanla belleği ve uygulamaya giden "bulundu" olaylarını şişiremesin: en
/// çok `max` servis bilinir (Windows ve Linux'un mDNS'iyle aynı sınır: desktop/src/mdns.ts › MAX_INSTANCES). Dolunca yeni
/// servis, bilinenlerden biri kaybolana kadar alınmaz ve bildirilmez; bilinen servis güncellenmeye devam eder. Kaybolan servis
/// unutulur: eşlerin örnek adı her keşif döneminde (10 dk) değişir, eski adlar birikmez (önceden hiç silinmiyordu, uzun açık
/// kalan Mac'te sınır gerçek eşleri de dışarıda bırakırdı). Bir servisi birden çok tarama görebilir (eşitleme ve eşleştirme);
/// servis onu gören son tarama da kaybedince ya da durunca unutulur. Uç nokta tipi testte basit bir değerdir.
struct FoundServices<Endpoint> {
    private struct Entry {
        var endpoint: Endpoint
        var browseIds: Set<String>
    }

    let max: Int
    private var entries: [String: Entry] = [:]

    init(max: Int) {
        self.max = max
    }

    var count: Int {
        entries.count
    }

    func endpoint(for address: String) -> Endpoint? {
        entries[address]?.endpoint
    }

    /// Bulunan ya da değişen servis; uygulamaya bildirilecekse true. Sınır doluyken yeni servis alınmaz.
    mutating func found(_ address: String, endpoint: Endpoint, browseId: String) -> Bool {
        guard var entry = entries[address] ?? (entries.count < max ? Entry(endpoint: endpoint, browseIds: []) : nil) else { return false }
        entry.endpoint = endpoint
        entry.browseIds.insert(browseId)
        entries[address] = entry
        return true
    }

    /// Kaybolan servis; bu tarama onu biliyorduysa true (kayboldu bildirilir). Onu gören tarama kalmayınca unutulur.
    mutating func lost(_ address: String, browseId: String) -> Bool {
        guard var entry = entries[address], entry.browseIds.remove(browseId) != nil else { return false }
        entries[address] = entry.browseIds.isEmpty ? nil : entry
        return true
    }

    /// Tarama durdu ya da yeniden kuruluyor: onun gördükleri bırakılır (bildirilmeden). Yeniden kurulan tarama bulduklarını
    /// yeniden bildirir.
    mutating func forget(browseId: String) {
        for address in Array(entries.keys) {
            _ = lost(address, browseId: browseId)
        }
    }

    mutating func removeAll() {
        entries.removeAll()
    }
}
