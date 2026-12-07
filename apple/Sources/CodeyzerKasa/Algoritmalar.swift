import Foundation

/// Kuantuma dayanıklı algoritmaların tablosu (KARMA_MUHUR.md 3.14 › Algoritma çevikliği; çekirdekteki tablonun Swift
/// karşılığı): anahtarlar, KEM şifreli metinleri ve imzalar algoritmanın adıyla listelenir. Yeni bir algoritma tabloya bir
/// satır ve CryptoKit'te bir arka uç (MlKem, MlDsa) olarak eklenir; biçim değişmez. Tablo yalnız bilgidir: bir algoritmanın
/// bu sistemde çalışıp çalışmadığını MlKem.supports ve MlDsa.supports söyler (CryptoKit'in ML-KEM ve ML-DSA'sı iOS 26 ve
/// macOS 26'dan itibaren).
public struct QuantumAlgorithm: Equatable {
    public enum Kind: Equatable {
        case kem
        case signature
    }

    /// Algoritmanın adı (aynı zamanda WebCrypto adı).
    public let id: String
    public let kind: Kind
    /// Yalnız KEM: mühürlerken ortak algoritmaların en büyüğü seçilir.
    public let rank: Int
    public let publicKeyBytes: Int
    /// KEM'de şifreli metin, imzada imza.
    public let outputBytes: Int
    public let seedBytes: Int
    /// Yalnız KEM.
    public let sharedSecretBytes: Int

    public static let mlKem1024 = QuantumAlgorithm(
        id: "ML-KEM-1024", kind: .kem, rank: 1, publicKeyBytes: 1568, outputBytes: 1568, seedBytes: 64, sharedSecretBytes: 32
    )
    public static let mlDsa87 = QuantumAlgorithm(
        id: "ML-DSA-87", kind: .signature, rank: 0, publicKeyBytes: 2592, outputBytes: 4627, seedBytes: 32, sharedSecretBytes: 0
    )

    public static let table: [QuantumAlgorithm] = [mlKem1024, mlDsa87]

    /// Tablodaki algoritma; bilinmeyen adda nil.
    public static func named(_ id: String) -> QuantumAlgorithm? {
        table.first { $0.id == id }
    }
}

/// Algoritma adıyla liste (cihaz bilgisinin `algKeys`'i, zarfın `kem` ve `sg`'si): her sürümün uyduğu genel biçim kuralları,
/// bilinmeyen algoritmalar için de geçerli. Nesnelerden oluşur, algoritma adına göre kesin artan sıralıdır (UTF-8 baytları),
/// aynı ad iki kez geçmez; ad 1–24 ASCII karakter (`^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$`); değer dolgusuz base64url, üst
/// sınırın altında; nesnenin diğer alanları okunmaz. Boş liste yok sayılır. Uymayan liste biçim hatasıdır.
enum AlgorithmList {
    struct Item {
        let alg: String
        let value: Data
        /// Değerin yazıldığı metin (base64url).
        let text: String
    }

    enum Failure: Error {
        case malformed
    }

    /// Listenin alanı ve üst sınırları (öğe sayısı, çözülmüş değerin baytı).
    struct Shape {
        let field: String
        let maxItems: Int
        let maxBytes: Int
    }

    /// Cihaz bilgisinin açık anahtarları.
    static let algKeys = Shape(field: "key", maxItems: 8, maxBytes: 16_384)
    /// Zarfın KEM şifreli metinleri (bağlamları HKDF'nin 1024 baytlık bağlam alanında kalsın diye en çok 4).
    static let envelopeKem = Shape(field: "ct", maxItems: 4, maxBytes: 32_768)
    /// Zarfın şifreli imzaları (iv ‖ şifreli ‖ etiket).
    static let envelopeSignatures = Shape(field: "sig", maxItems: 8, maxBytes: 65_600)

    static let maxNameLength = 24

    /// - value: alanın JSON değeri; alan yoksa nil.
    static func parse(_ value: Any?, _ shape: Shape) throws -> [Item] {
        guard let value else { return [] }
        guard let list = value as? [Any], list.count <= shape.maxItems else { throw Failure.malformed }
        var items: [Item] = []
        for element in list {
            guard let object = element as? [String: Any], let alg = object["alg"] as? String, validName(alg),
                  let text = object[shape.field] as? String, let data = Base64URL.decodeCanonical(text), data.count <= shape.maxBytes
            else { throw Failure.malformed }
            if let previous = items.last, !previous.alg.utf8.lexicographicallyPrecedes(alg.utf8) { throw Failure.malformed }
            items.append(Item(alg: alg, value: data, text: text))
        }
        return items
    }

    static func validName(_ name: String) -> Bool {
        let bytes = Array(name.utf8)
        guard (1...maxNameLength).contains(bytes.count), isAlphanumeric(bytes[0]) else { return false }
        return bytes.dropFirst().allSatisfy { isAlphanumeric($0) || $0 == UInt8(ascii: ".") || $0 == UInt8(ascii: "_") || $0 == UInt8(ascii: "-") }
    }

    private static func isAlphanumeric(_ byte: UInt8) -> Bool {
        (UInt8(ascii: "A")...UInt8(ascii: "Z")).contains(byte) || (UInt8(ascii: "a")...UInt8(ascii: "z")).contains(byte)
            || (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(byte)
    }
}
