@testable import CodeyzerKasa
import XCTest

/// iPhone'un Keychain eklentisi yalnız uygulamanın kendi sırlarına ulaşmalı (inceleme bulgusu G10): Google'ın belirteci
/// web görünümünden sorusuz okunup üstüne yazılabiliyordu.
final class UygulamaSirlariTests: XCTestCase {
    func testUygulamanınSırlarıİzinli_yerelKodunÖğeleriDeğil() {
        for ad in ["codeyzer.anahtarlar", "codeyzer.ag-sirlari"] {
            XCTAssertTrue(UygulamaSirlari.adIzinli(ad), ad)
        }
        for ad in ["google-drive", "google-drive.erisim", "codeyzer", "codeyzer.", "codeyzer..anahtarlar", "codeyzerx.anahtarlar", "baska.anahtar", "", "codeyzer." + String(repeating: "a", count: 100)] {
            XCTAssertFalse(UygulamaSirlari.adIzinli(ad), ad)
        }
    }
}
