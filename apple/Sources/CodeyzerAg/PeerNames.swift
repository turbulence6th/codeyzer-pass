import Foundation

/// Ağın adları (inceleme bulgusu H20; örnekler test-verileri/adlar/adlar.json). Mac'in ağ ve iCloud yardımcısı
/// (desktop/mac/ag/main.swift) yalnız bunları kabul eder: onu aynı kullanıcının başka bir programı başlatabilse de (macOS
/// 13'te başlatma kısıtı yok, geliştirme derlemesinin kısıtı geliştirme Electron'unu kimliğiyle kabul eder) yardımcının yerel
/// ağ izniyle ağdaki başka bir adrese bağlanamaz (yalnız `_codeyzer._tcp` servisleri), uygulama adına çekirdeğin
/// biçiminden başka ilan veremez.
public extension PeerNetwork {
    /// Eşin adresi: `bonjour:` ve taramada bulunan servisin örnek adı. Adresleri bu sınıf verir (onFound), uygulama katmanı
    /// değiştirmeden geri getirir. Örnek adı başka cihazın verdiği addır (Bonjour, Android'in NSD'si ad çakışınca " (2)" gibi
    /// ek koyabilir): yalnız DNS-SD'nin kuralına bakılır (RFC 6763 4.1.1: 1–63 bayt UTF-8, ASCII denetim karakteri yok).
    /// "host:port" biçimi kabul edilmez.
    static func isPeerAddress(_ address: String) -> Bool {
        let bytes = Array(address.utf8)
        let prefix = Array(addressPrefix.utf8)
        guard bytes.starts(with: prefix) else { return false }
        let name = bytes.dropFirst(prefix.count)
        return (1 ... 63).contains(name.count) && !name.contains { $0 < 0x20 || $0 == 0x7F }
    }

    /// Taramanın ve gelen isteğin kimliği: UUID (uygulama crypto.randomUUID ile, bu sınıf UUID() ile üretir).
    static func isRequestId(_ text: String) -> Bool {
        UUID(uuidString: text) != nil
    }
}

public extension PeerNetwork.Advertisement {
    /// Etiketin uzunluğu: 8 baytın base64url'i (src/core/discovery.ts › TAG_BYTES, pairing.ts › pairingTag).
    private static let tagLength = 11
    /// Bir TXT alanındaki en çok etiket (discovery.ts › TAGS_PER_ENTRY).
    private static let tagsPerEntry = 20
    /// Ters yönün şifreli açık bilgisinin parçası ve en çok parça (pairing.ts › OFFER_CHUNK, MAX_OFFER_CHUNKS).
    private static let offerChunk = 200
    private static let offerChunks = 4

    /// Bu cihazın ilanı çekirdeğin biçiminde mi (src/core/discovery.ts, pairing.ts): örnek adı 9 baytın base64url'i
    /// (12 karakter, her keşif döneminde yeni). TXT'de v=1 (zorunlu), etiket grupları t0, t1, … (bir grupta 11 karakterlik
    /// 1–20 etiket), eşleştirme etiketi p (11 karakter) ve ters yönde şifreli açık bilgi o0–o3 (1–200 karakter); değerler
    /// base64url, başka alan yok.
    var isValid: Bool {
        instanceName.utf8.count == 12 && Self.isBase64Url(instanceName) && txt["v"] == "1"
            && txt.allSatisfy { Self.fits(key: $0.key, value: $0.value) }
    }

    private static func fits(key: String, value: String) -> Bool {
        guard isBase64Url(value) else { return false }
        let length = value.utf8.count
        if key == "v" { return value == "1" }
        if key == "p" { return length == tagLength }
        // Numaralı alanlar: harf ve onluk sıra numarası (t0, t12, o3)
        let name = Array(key.utf8)
        let digits = name.dropFirst()
        guard let kind = name.first, !digits.isEmpty, digits.allSatisfy({ (UInt8(ascii: "0") ... UInt8(ascii: "9")).contains($0) }) else {
            return false
        }
        switch kind {
        case UInt8(ascii: "t") where digits.count <= 2:
            return length % tagLength == 0 && (1 ... tagsPerEntry).contains(length / tagLength)
        case UInt8(ascii: "o") where digits.count == 1:
            return Int(digits[digits.startIndex] - UInt8(ascii: "0")) < offerChunks && (1 ... offerChunk).contains(length)
        default:
            return false
        }
    }

    /// Yalnız base64url alfabesi (A–Z, a–z, 0–9, "-", "_").
    private static func isBase64Url(_ text: String) -> Bool {
        text.utf8.allSatisfy { character in
            switch character {
            case UInt8(ascii: "A") ... UInt8(ascii: "Z"), UInt8(ascii: "a") ... UInt8(ascii: "z"), UInt8(ascii: "0") ... UInt8(ascii: "9"),
                 UInt8(ascii: "-"), UInt8(ascii: "_"):
                return true
            default:
                return false
            }
        }
    }
}
