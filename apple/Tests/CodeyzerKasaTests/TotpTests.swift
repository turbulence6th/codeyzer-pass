import CodeyzerKasa
import XCTest

final class TotpTests: XCTestCase {
    // RFC 6238 Ek B: her algoritma için anahtar uzunluğu özetin boyu kadardır
    private let secrets: [Totp.Algorithm: Data] = [
        .sha1: Data("12345678901234567890".utf8),
        .sha256: Data("12345678901234567890123456789012".utf8),
        .sha512: Data("1234567890123456789012345678901234567890123456789012345678901234".utf8),
    ]

    func testRfc6238TestVektörleri() {
        let vectors: [(UInt64, [Totp.Algorithm: String])] = [
            (59, [.sha1: "94287082", .sha256: "46119246", .sha512: "90693936"]),
            (1111111109, [.sha1: "07081804", .sha256: "68084774", .sha512: "25091201"]),
            (1111111111, [.sha1: "14050471", .sha256: "67062674", .sha512: "99943326"]),
            (1234567890, [.sha1: "89005924", .sha256: "91819424", .sha512: "93441116"]),
            (2000000000, [.sha1: "69279037", .sha256: "90698825", .sha512: "38618901"]),
            (20000000000, [.sha1: "65353130", .sha256: "77737706", .sha512: "47863826"]),
        ]
        for (seconds, expected) in vectors {
            for (algorithm, code) in expected {
                XCTAssertEqual(Totp.hotp(secret: secrets[algorithm]!, counter: seconds / 30, algorithm: algorithm, digits: 8), code, "\(seconds) \(algorithm)")
            }
        }
    }

    func testRfc4226TestVektörleri() {
        let expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"]
        for (counter, code) in expected.enumerated() {
            XCTAssertEqual(Totp.hotp(secret: secrets[.sha1]!, counter: UInt64(counter), algorithm: .sha1, digits: 6), code)
        }
    }

    func testBase32() {
        XCTAssertEqual(Totp.base32("MZXW6YTBOI"), Data("foobar".utf8))
        XCTAssertEqual(Totp.base32("mzxw 6ytb-oi======"), Data("foobar".utf8))
        XCTAssertNil(Totp.base32("MZXW1"))
        XCTAssertNil(Totp.base32("   "))
    }

    func testBağlantıOkunmalı_geçersizlerReddedilmeli() throws {
        let totp = try XCTUnwrap(Totp(uri: "otpauth://totp/GitHub:deniz%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub"))
        XCTAssertEqual(totp.algorithm, .sha1)
        XCTAssertEqual(totp.digits, 6)
        XCTAssertEqual(totp.period, 30)
        XCTAssertEqual(totp.issuer, "GitHub")
        XCTAssertEqual(totp.account, "deniz@example.com")
        XCTAssertEqual(Totp(uri: "otpauth://totp/Eski:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Yeni")?.issuer, "Yeni")
        for bad in [
            "https://example.com",
            "otpauth://hotp/Site:a?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&counter=0",
            "otpauth://totp/Site:a",
            "otpauth://totp/Site:a?secret=MZXW6",
            "otpauth://totp/Site:a?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&digits=4",
            "otpauth://totp/Site:a?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&digits=abc",
            "otpauth://totp/Site:a?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&period=0",
            "otpauth://totp/Site:a?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&algorithm=MD5",
        ] {
            XCTAssertNil(Totp(uri: bad), bad)
        }
    }

    /// Uygulamanın (src/core/otp.ts) yazdığı bağlantılar ve aynı andaki kodlar: Python'un hmac'ıyla da doğrulandı.
    func testUygulamanınYazdığıBağlantıAynıKoduVermeli() throws {
        let at = Date(timeIntervalSince1970: 1_793_255_430)
        let custom = try XCTUnwrap(Totp(uri: "otpauth://totp/Git%20Hub%3Ax?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Git%20Hub&algorithm=SHA256&digits=8&period=60"))
        XCTAssertEqual(custom.issuer, "Git Hub")
        XCTAssertEqual(custom.code(at: at).code, "31866998")
        XCTAssertEqual(custom.code(at: at).expiresAt, Date(timeIntervalSince1970: 1_793_255_460))
        let plain = try XCTUnwrap(Totp(uri: "otpauth://totp/Git%20Hub%3Adeniz%40ornek.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Git%20Hub"))
        XCTAssertEqual(plain.account, "deniz@ornek.com")
        XCTAssertEqual(plain.code(at: at).code, "313480")
    }
}
