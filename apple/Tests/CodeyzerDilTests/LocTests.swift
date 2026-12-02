import XCTest
@testable import CodeyzerDil

/// Yerel arayüzlerin dili (AGENTS.md 16). Kataloğun kapsaması (her `Loc.t` anahtarı katalogda) ve jeton eşliği
/// src/__tests__/i18n/yerel.test.ts'te.
final class LocTests: XCTestCase {
    override func tearDown() {
        Loc.locale = "tr"
    }

    func testDilSecimi() {
        XCTAssertEqual(Loc.resolve("tr-TR"), "tr")
        XCTAssertEqual(Loc.resolve("tr_TR"), "tr")
        XCTAssertEqual(Loc.resolve("TR"), "tr")
        XCTAssertEqual(Loc.resolve("en-US"), "en")
        XCTAssertEqual(Loc.resolve("de-DE"), "en")
        XCTAssertEqual(Loc.resolve(setting: "en", system: "tr-TR"), "en")
        XCTAssertEqual(Loc.resolve(setting: "system", system: "tr-TR"), "tr")
        XCTAssertEqual(Loc.resolve(setting: nil, system: "en-GB"), "en")
        XCTAssertEqual(Loc.resolve(setting: "xx", system: "tr-TR"), "tr")
    }

    func testAyarDosyasi() {
        XCTAssertEqual(Loc.languageSetting(json: #"{"autoLockMinutes":5,"language":"en"}"#), "en")
        XCTAssertNil(Loc.languageSetting(json: #"{"autoLockMinutes":5}"#))
        XCTAssertNil(Loc.languageSetting(json: "bozuk"))
        XCTAssertNil(Loc.languageSetting(json: nil))
    }

    func testCeviri() {
        Loc.locale = "tr"
        XCTAssertEqual(Loc.t("Kasa kilitli"), "Kasa kilitli")
        XCTAssertEqual(Loc.t("{site} için", ["site": "github.com"]), "github.com için")
        Loc.locale = "en"
        XCTAssertEqual(Loc.t("Kasa kilitli"), "Vault locked")
        XCTAssertEqual(Loc.t("{site} için", ["site": "github.com"]), "For github.com")
        // Katalogda olmayan metin Türkçesiyle kalır (boş ya da anahtar gösterilmez)
        XCTAssertEqual(Loc.t("Kataloğa girmemiş metin"), "Kataloğa girmemiş metin")
    }
}
