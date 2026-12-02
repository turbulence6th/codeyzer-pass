import CodeyzerAg
import Foundation
import XCTest

/// Ağın adları (inceleme bulgusu H20): Mac'in ağ yardımcısı yalnız taramada bulunan `_codeyzer._tcp` servislerine bağlanır ve
/// yalnız çekirdeğin biçiminde ilan verir. İlan örnekleri JS'le ortak (test-verileri/adlar/adlar.json; node:crypto ile bağımsız
/// üretildi, çekirdeğin ilanları src/__tests__/core/adlar.test.ts'te).
final class PeerNamesTests: XCTestCase {
    private struct Örnekler: Decodable {
        struct İlan: Decodable {
            let name: String
            let instanceName: String
            let txt: [String: String]
        }

        struct İlanlar: Decodable {
            let valid: [İlan]
            let invalid: [İlan]
        }

        let advertisement: İlanlar
    }

    /// Örnekler testin parçasıdır: dosya yoksa ya da okunamazsa test düşer.
    private func ilanlar() throws -> Örnekler.İlanlar {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/adlar/adlar.json")
        return try JSONDecoder().decode(Örnekler.self, from: Data(contentsOf: dosya)).advertisement
    }

    func testÇekirdeğinİlanlarıKabulEdilmeli() throws {
        let liste = try ilanlar().valid
        XCTAssertFalse(liste.isEmpty)
        for örnek in liste {
            XCTAssertTrue(PeerNetwork.Advertisement(instanceName: örnek.instanceName, txt: örnek.txt).isValid, örnek.name)
        }
    }

    func testBozukİlanlarReddedilmeli() throws {
        let liste = try ilanlar().invalid
        XCTAssertFalse(liste.isEmpty)
        for örnek in liste {
            XCTAssertFalse(PeerNetwork.Advertisement(instanceName: örnek.instanceName, txt: örnek.txt).isValid, örnek.name)
        }
    }

    /// Bağlanılacak adres yalnız taramanın verdiği biçimdir: `bonjour:` ve DNS-SD örnek adı. Başka cihazın adı çekirdeğin
    /// biçiminde olmayabilir (ad çakışınca Bonjour ve Android'in NSD'si ek koyar), Türkçe harf de taşıyabilir.
    func testEşinAdresi_yalnızBonjourÖrnekAdı() {
        let geçerli = [
            "bonjour:cZ7f_r_7xV06",
            "bonjour:cZ7f_r_7xV06 (2)",
            "bonjour:Deniz'in MacBook'u",
            "bonjour:" + String(repeating: "a", count: 63),
            "bonjour:" + String(repeating: "ş", count: 31),
        ]
        for adres in geçerli {
            XCTAssertTrue(PeerNetwork.isPeerAddress(adres), adres)
        }
        let bozuk = [
            "",
            "bonjour:",
            "127.0.0.1:5353",
            "192.168.1.1:80",
            "[fe80::1%en0]:443",
            "localhost:22",
            "Bonjour:cZ7f_r_7xV06",
            " bonjour:cZ7f_r_7xV06",
            "bonjour:" + String(repeating: "a", count: 64),
            "bonjour:" + String(repeating: "ş", count: 32),
            "bonjour:ad\nikinci satır",
            "bonjour:ad\u{0}",
            "bonjour:ad\u{7F}",
            "bonjour:ad\t",
        ]
        for adres in bozuk {
            XCTAssertFalse(PeerNetwork.isPeerAddress(adres), adres.debugDescription)
        }
    }

    /// Taramanın ve isteğin kimliği UUID: uygulamanınki küçük harfli (crypto.randomUUID), ağ çekirdeğininki büyük harfli.
    func testİstekVeTaramaKimliği_UUID() {
        XCTAssertTrue(PeerNetwork.isRequestId("3f2504e0-4f89-41d3-9a0c-0305e82c3301"))
        XCTAssertTrue(PeerNetwork.isRequestId(UUID().uuidString))
        for bozuk in ["", "tarama", "3f2504e04f8941d39a0c0305e82c3301", "{3f2504e0-4f89-41d3-9a0c-0305e82c3301}", "3f2504e0-4f89-41d3-9a0c-0305e82c330"] {
            XCTAssertFalse(PeerNetwork.isRequestId(bozuk), bozuk)
        }
    }
}
