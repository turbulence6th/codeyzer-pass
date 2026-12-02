/// Gelen bağlantı yuvaları: toplam ve adres başına sınır (inceleme bulgusu G8). Tek bir adres bütün yuvaları tutup gelen
/// eşitlemeyi tıkayamaz. PeerNetwork'ün sırasında (queue) kullanılır.
struct IncomingSlots {
    let max: Int
    let maxPerAddress: Int
    private var total = 0
    private var byAddress: [String: Int] = [:]

    init(max: Int, maxPerAddress: Int) {
        self.max = max
        self.maxPerAddress = maxPerAddress
    }

    /// Yuva verildiyse true; bağlantı kapanınca release ile geri verilir.
    mutating func take(_ address: String) -> Bool {
        let used = byAddress[address] ?? 0
        guard total < max, used < maxPerAddress else { return false }
        total += 1
        byAddress[address] = used + 1
        return true
    }

    mutating func release(_ address: String) {
        guard let used = byAddress[address] else { return }
        total -= 1
        byAddress[address] = used == 1 ? nil : used - 1
    }
}
