@testable import CodeyzerKasa
import Foundation
import XCTest

// Saklanan cihaz kimliği (codeyzer.anahtarlar › identity.deviceId): bu sürüm yazmaz; varsa anahtarlardan türeyenle aynı olmalı,
// yoksa depo okunamaz sayılır. Anahtarları değişmiş cihazın kimliği anahtarlarından türemez (anahtar değişimi 4.1.0'da kapalı,
// KARMA_MUHUR.md 3.14): uzantı başka bir kimlikle açılmaz. TypeScript'teki DeviceIdentity.restore ile aynı kural
// (src/__tests__/core/anahtarDegisimiKapali.test.ts). Örnek ortak: test-verileri/onceki-surumler/2026-12-26-klasik-degisim.

private let örnekDosyası = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("test-verileri/onceki-surumler/2026-12-26-klasik-degisim/ornek.json")

final class SaklananKimlikTests: XCTestCase {
    private func cihaz(_ ad: String) throws -> [String: Any] {
        let örnek = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: örnekDosyası)) as? [String: Any])
        return try XCTUnwrap((örnek["cihazlar"] as? [String: Any])?[ad] as? [String: Any])
    }

    /// iPhone'un anahtar deposu, identity.deviceId verilen değerle (nil: alan yok).
    private func iphoneDeposu(deviceId: Any?) throws -> String { try depo("iphone", deviceId: deviceId) }

    /// Bir cihazın anahtar deposu, identity.deviceId verilen değerle (nil: alan yok).
    private func depo(_ ad: String, deviceId: Any?) throws -> String {
        var nesne = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(XCTUnwrap(try cihaz(ad)["anahtarlar"] as? String).utf8)) as? [String: Any]
        )
        var kimlik = try XCTUnwrap(nesne["identity"] as? [String: Any])
        kimlik["deviceId"] = deviceId
        nesne["identity"] = kimlik
        return String(decoding: try JSONSerialization.data(withJSONObject: nesne), as: UTF8.self)
    }

    func testAnahtarlarıDeğişmişCihazınDeposuOkunmamalı() throws {
        XCTAssertThrowsError(try DeviceKeys(keysJson: XCTUnwrap(try cihaz("mac")["anahtarlar"] as? String)))
        // Karşı deneme: aynı depo saklanan kimlik olmadan açılır (kimlik yeni anahtarlardan türer); red yalnız saklanan kimlikten.
        let eski = try XCTUnwrap(try cihaz("mac")["deviceId"] as? String)
        XCTAssertNotEqual(try DeviceKeys(keysJson: depo("mac", deviceId: nil)).deviceId, eski)
    }

    func testAnahtarlardanTüreyenKimlikKullanılmalı() throws {
        let kimlik = try XCTUnwrap(try cihaz("iphone")["deviceId"] as? String)
        for saklanan: Any? in [nil, NSNull(), kimlik] {
            XCTAssertEqual(try DeviceKeys(keysJson: iphoneDeposu(deviceId: saklanan)).deviceId, kimlik, "\(String(describing: saklanan))")
        }
    }

    func testBaşkaYaDaBozukSaklananKimlikReddedilmeli() throws {
        let başka = try XCTUnwrap(try cihaz("mac")["deviceId"] as? String)
        for bozuk: Any in [başka, "", "kisa", 7] {
            XCTAssertThrowsError(try DeviceKeys(keysJson: iphoneDeposu(deviceId: bozuk)), "\(bozuk)")
        }
    }
}
