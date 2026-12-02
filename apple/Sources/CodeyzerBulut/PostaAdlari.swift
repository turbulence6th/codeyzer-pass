import Foundation

/// iCloud posta kutusunun adları (inceleme bulgusu H20; örnekler test-verileri/adlar/adlar.json): kutunun adı
/// `posta-<cihaz kimliği>`, kaydın adı mektup kimliği. Mac'in ağ ve iCloud yardımcısı (desktop/mac/ag/main.swift) yalnız bu
/// biçimleri kabul eder: onu aynı kullanıcının başka bir programı başlatabilse de (macOS 13'te başlatma kısıtı yok,
/// geliştirme derlemesinin kısıtı geliştirme Electron'unu kimliğiyle kabul eder) uygulamanın kapsayıcısında başka adla kutu
/// açamaz, kayıt yazamaz, silemez. Adları çekirdek üretir; biçimi değişirse ortak örnekler ve bu denetim birlikte değişir.
public extension IcloudPosta {
    /// Cihaz kimliği: cihazın iki açık anahtarının (ECDH ve ECDSA P-256, sıkıştırılmamış nokta) art arda SHA-256 özetinin ilk
    /// 16 baytı, base64url, 22 karakter (src/core/crypto/DeviceIdentity.ts › computeDeviceId).
    static func isDeviceId(_ text: String) -> Bool {
        base64UrlBytes(text)?.count == 16
    }

    /// Mektup kimliği: zarfın geçici ECDH açık anahtarı (epk), P-256'nın sıkıştırılmamış noktası (65 bayt, ilk bayt 0x04),
    /// base64url, 87 karakter (src/core/crypto/envelope.ts › sealEnvelope). Noktanın eğri üzerinde olduğuna bakılmaz: ad
    /// olarak biçimi yeter, zarfı açan cihaz anahtarı ayrıca doğrular.
    static func isLetterId(_ text: String) -> Bool {
        guard let bytes = base64UrlBytes(text) else { return false }
        return bytes.count == 65 && bytes[0] == 0x04
    }

    /// Dolgusuz, standart yazılışlı base64url'in baytları (src/core/encoding.ts › base64UrlToBytes ile aynı kural): yalnız
    /// A–Z, a–z, 0–9, "-" ve "_"; son karakterin kullanılmayan bitleri sıfır (aynı baytların tek yazılışı olur). Değilse nil.
    internal static func base64UrlBytes(_ text: String) -> [UInt8]? {
        let characters = text.utf8
        guard characters.count % 4 != 1 else { return nil }
        var bytes: [UInt8] = []
        bytes.reserveCapacity(characters.count * 3 / 4)
        var pending: UInt32 = 0
        var bits = 0
        for character in characters {
            guard let value = base64UrlValue(character) else { return nil }
            pending = pending << 6 | value
            bits += 6
            if bits >= 8 {
                bits -= 8
                bytes.append(UInt8(truncatingIfNeeded: pending >> UInt32(bits)))
                pending &= (1 << UInt32(bits)) - 1
            }
        }
        // Artan bitler son karakterin kullanılmayan bitleri
        return pending == 0 ? bytes : nil
    }

    private static func base64UrlValue(_ character: UInt8) -> UInt32? {
        switch character {
        case UInt8(ascii: "A") ... UInt8(ascii: "Z"): return UInt32(character - UInt8(ascii: "A"))
        case UInt8(ascii: "a") ... UInt8(ascii: "z"): return UInt32(character - UInt8(ascii: "a")) + 26
        case UInt8(ascii: "0") ... UInt8(ascii: "9"): return UInt32(character - UInt8(ascii: "0")) + 52
        case UInt8(ascii: "-"): return 62
        case UInt8(ascii: "_"): return 63
        default: return nil
        }
    }
}
