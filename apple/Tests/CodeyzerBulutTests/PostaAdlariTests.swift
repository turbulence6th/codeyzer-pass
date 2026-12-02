@testable import CodeyzerBulut
import Foundation
import XCTest

/// iCloud posta kutusunun adları (inceleme bulgusu H20): Mac'in ağ ve iCloud yardımcısı yalnız çekirdeğin ürettiği cihaz
/// kimliğini (kutu posta-<cihaz kimliği>) ve mektup kimliğini (kaydın adı) kabul eder. Örnekler JS'le ortak
/// (test-verileri/adlar/adlar.json; node:crypto ile bağımsız üretildi, çekirdeğin ürettiği adlar src/__tests__/core/adlar.test.ts'te).
final class PostaAdlariTests: XCTestCase {
    private struct Örnekler: Decodable {
        struct Cihaz: Decodable {
            let deviceId: String
        }

        struct Bozuk: Decodable {
            let name: String
            let value: String
        }

        struct Kimlikler<Geçerli: Decodable>: Decodable {
            let valid: [Geçerli]
            let invalid: [Bozuk]
        }

        let deviceId: Kimlikler<Cihaz>
        let letterId: Kimlikler<String>
    }

    /// Örnekler testin parçasıdır: dosya yoksa ya da okunamazsa test düşer.
    private func örnekler() throws -> Örnekler {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/adlar/adlar.json")
        return try JSONDecoder().decode(Örnekler.self, from: Data(contentsOf: dosya))
    }

    func testÇekirdeğinCihazKimlikleriKabulEdilmeli() throws {
        let liste = try örnekler().deviceId.valid
        XCTAssertEqual(liste.count, 4)
        for örnek in liste {
            XCTAssertTrue(IcloudPosta.isDeviceId(örnek.deviceId), örnek.deviceId)
        }
    }

    func testBozukCihazKimlikleriReddedilmeli() throws {
        let liste = try örnekler().deviceId.invalid
        XCTAssertFalse(liste.isEmpty)
        for örnek in liste {
            XCTAssertFalse(IcloudPosta.isDeviceId(örnek.value), örnek.name)
        }
    }

    func testÇekirdeğinMektupKimlikleriKabulEdilmeli() throws {
        let liste = try örnekler().letterId.valid
        XCTAssertFalse(liste.isEmpty)
        for örnek in liste {
            XCTAssertTrue(IcloudPosta.isLetterId(örnek), örnek)
        }
    }

    func testBozukMektupKimlikleriReddedilmeli() throws {
        let liste = try örnekler().letterId.invalid
        XCTAssertFalse(liste.isEmpty)
        for örnek in liste {
            XCTAssertFalse(IcloudPosta.isLetterId(örnek.value), örnek.name)
        }
    }

    /// Çözücü çekirdekteki kuralı izler: 4'e kalanı 1 olan uzunluk ve kullanılmayan bitleri dolu son karakter reddedilir.
    func testBase64UrlStandartYazılışıÇözmeli() {
        XCTAssertEqual(IcloudPosta.base64UrlBytes(""), [])
        XCTAssertEqual(IcloudPosta.base64UrlBytes("AA"), [0])
        XCTAssertEqual(IcloudPosta.base64UrlBytes("_-8"), [0xFF, 0xEF])
        XCTAssertEqual(IcloudPosta.base64UrlBytes("AQID"), [1, 2, 3])
        XCTAssertNil(IcloudPosta.base64UrlBytes("A"))
        XCTAssertNil(IcloudPosta.base64UrlBytes("AB"), "son karakterin kullanılmayan dört biti dolu")
        XCTAssertNil(IcloudPosta.base64UrlBytes("AAB"), "son karakterin kullanılmayan iki biti dolu")
        XCTAssertNil(IcloudPosta.base64UrlBytes("AA=="))
        XCTAssertNil(IcloudPosta.base64UrlBytes("+/8"))
        // Foundation'ın çözücüsüyle aynı baytlar
        let rastgele = (0 ..< 200).map { _ in UInt8.random(in: 0 ... 255) }
        for uzunluk in [1, 2, 3, 16, 65, 200] {
            let metin = Data(rastgele.prefix(uzunluk)).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
            XCTAssertEqual(IcloudPosta.base64UrlBytes(metin), Array(rastgele.prefix(uzunluk)), "\(uzunluk) bayt")
        }
    }
}
