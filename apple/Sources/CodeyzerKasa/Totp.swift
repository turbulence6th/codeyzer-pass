import CryptoKit
import Foundation

/// Doğrulama kodu (iki adımlı doğrulama, RFC 6238): uygulamadaki src/core/otp.ts ile birebir. Anahtar kaydın gizli
/// kısmında otpauth bağlantısı olarak durur; kod her istekte yeniden hesaplanır.
public struct Totp: Equatable {
    public enum Algorithm: String {
        case sha1 = "SHA1"
        case sha256 = "SHA256"
        case sha512 = "SHA512"
    }

    public let secret: Data
    public let algorithm: Algorithm
    public let digits: Int
    public let period: Int
    public let issuer: String?
    public let account: String?

    private static let base32Alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")
    private static let minSecretBytes = 10

    /// otpauth://totp/Site:hesap?secret=…; okunamayan ya da sayaç tabanlı (hotp) bağlantı nil.
    public init?(uri: String) {
        guard let components = URLComponents(string: uri.trimmingCharacters(in: .whitespacesAndNewlines)),
              components.scheme?.lowercased() == "otpauth", components.host?.lowercased() == "totp" else { return nil }
        let query = Dictionary((components.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { first, _ in first })
        guard let secret = Self.base32(query["secret"] ?? ""), secret.count >= Self.minSecretBytes,
              let algorithm = Algorithm(rawValue: (query["algorithm"] ?? "SHA1").uppercased().replacingOccurrences(of: "-", with: "")),
              let digits = Self.integer(query["digits"], default: 6), (6...8).contains(digits),
              let period = Self.integer(query["period"], default: 30), (10...3600).contains(period) else { return nil }
        // Etiket "Site:hesap" ya da yalnız "hesap"; issuer parametresi önceliklidir
        let label = String(components.path.drop { $0 == "/" })
        let parts = label.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        let prefix = parts.count == 2 ? parts[0].trimmingCharacters(in: .whitespaces) : ""
        let account = (parts.count == 2 ? parts[1] : label).trimmingCharacters(in: .whitespaces)
        let issuer = (query["issuer"] ?? "").trimmingCharacters(in: .whitespaces)
        self.secret = secret
        self.algorithm = algorithm
        self.digits = digits
        self.period = period
        self.issuer = issuer.isEmpty ? (prefix.isEmpty ? nil : prefix) : issuer
        self.account = account.isEmpty ? nil : account
    }

    /// Verilen andaki kod ve süresinin dolacağı an.
    public func code(at date: Date) -> (code: String, expiresAt: Date) {
        let counter = UInt64(max(date.timeIntervalSince1970, 0)) / UInt64(period)
        let expiresAt = Date(timeIntervalSince1970: TimeInterval((counter + 1) * UInt64(period)))
        return (Self.hotp(secret: secret, counter: counter, algorithm: algorithm, digits: digits), expiresAt)
    }

    /// RFC 4226: anahtar ve sayaçtan kod.
    public static func hotp(secret: Data, counter: UInt64, algorithm: Algorithm, digits: Int) -> String {
        var bigEndian = counter.bigEndian
        let message = Data(bytes: &bigEndian, count: 8)
        let key = SymmetricKey(data: secret)
        let mac: [UInt8]
        switch algorithm {
        case .sha1: mac = Array(HMAC<Insecure.SHA1>.authenticationCode(for: message, using: key))
        case .sha256: mac = Array(HMAC<SHA256>.authenticationCode(for: message, using: key))
        case .sha512: mac = Array(HMAC<SHA512>.authenticationCode(for: message, using: key))
        }
        let offset = Int(mac[mac.count - 1] & 0x0f)
        let binary = (UInt32(mac[offset] & 0x7f) << 24) | (UInt32(mac[offset + 1]) << 16) | (UInt32(mac[offset + 2]) << 8) | UInt32(mac[offset + 3])
        var modulus: UInt32 = 1
        for _ in 0..<digits { modulus *= 10 }
        let value = String(binary % modulus)
        return String(repeating: "0", count: max(digits - value.count, 0)) + value
    }

    /// RFC 4648 Base32 (kurulum anahtarı): boşluk, tire, dolgu ve küçük harf yok sayılır.
    public static func base32(_ text: String) -> Data? {
        let clean = text.uppercased().filter { !$0.isWhitespace && $0 != "-" }.reversed().drop { $0 == "=" }.reversed()
        guard !clean.isEmpty else { return nil }
        var bytes: [UInt8] = []
        var buffer: UInt32 = 0
        var bits = 0
        for char in clean {
            guard let index = base32Alphabet.firstIndex(of: char) else { return nil }
            buffer = (buffer << 5) | UInt32(index)
            bits += 5
            if bits >= 8 {
                bits -= 8
                bytes.append(UInt8((buffer >> UInt32(bits)) & 0xff))
            }
            buffer &= (1 << UInt32(bits)) - 1
        }
        return Data(bytes)
    }

    private static func integer(_ value: String?, default fallback: Int) -> Int? {
        guard let value, !value.isEmpty else { return fallback }
        guard value.allSatisfy(\.isASCII), value.allSatisfy(\.isNumber) else { return nil }
        return Int(value)
    }
}
