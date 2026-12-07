@testable import CodeyzerKasa
import Foundation
import XCTest

// ML-DSA-87 (FIPS 204; KARMA_MUHUR.md 3.14): iPhone'un yerel arka ucu (MlDsa, CryptoKit) ile WebCrypto aynı tohumdan aynı
// anahtarı çıkarmalı, birbirinin imzasını doğrulamalı. Ortak örnekler test-verileri/ml-dsa/ (TEST_STRATEJISI.md 9.5):
// ornekler.json node:crypto'nun (WebCrypto'nun) ürettiği, cryptokit.json CryptoKit'in ürettiği. Ters yönü
// src/__tests__/core/dsa.test.ts denetler.

/// Örnekler testin parçasıdır: dosya yoksa ya da okunamazsa test düşer.
func mlDsaÖrnekleri(_ ad: String) throws -> [String: Any] {
    let dosya = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("test-verileri/ml-dsa/\(ad)")
    return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dosya)) as? [String: Any])
}

final class MlDsaTests: XCTestCase {
    private func requireMlDsa() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-DSA-87'si macOS 26 / iOS 26 ister.") }
    }

    private func base64(_ text: String) -> String {
        Base64URL.encode(Data(text.utf8))
    }

    func testTohumdanWebCryptonunAçıkAnahtarıÇıkmalı() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let anahtar = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["anahtar"] as? [String: String])
        XCTAssertEqual(try MlDsa.publicKey(seed: XCTUnwrap(anahtar["seed"])), anahtar["publicKey"])
        // Kasa anahtarından türetilen tohum da (VaultApp)
        let tohum = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["tohum"] as? [String: String])
        XCTAssertEqual(try MlDsa.publicKey(seed: XCTUnwrap(tohum["seed"])), tohum["publicKey"])
    }

    func testWebCryptonunİmzasıDoğrulanmalı() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let imza = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["imza"] as? [String: String])
        let mesaj = base64(try XCTUnwrap(imza["message"]))
        let publicKey = try XCTUnwrap(imza["publicKey"])
        let signature = try XCTUnwrap(imza["signature"])
        XCTAssertTrue(MlDsa.verify(publicKey: publicKey, signature: signature, message: mesaj))
        XCTAssertFalse(MlDsa.verify(publicKey: publicKey, signature: signature, message: base64("başka mesaj")))
        var bozuk = Array(signature)
        bozuk[100] = bozuk[100] == "A" ? "B" : "A"
        XCTAssertFalse(MlDsa.verify(publicKey: publicKey, signature: String(bozuk), message: mesaj))
    }

    func testCryptoKitinÖrneğiAynıAnahtarıVermeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let örnek = try mlDsaÖrnekleri("cryptokit.json")
        let seed = try XCTUnwrap(örnek["seed"] as? String)
        let publicKey = try XCTUnwrap(örnek["publicKey"] as? String)
        XCTAssertEqual(try MlDsa.publicKey(seed: seed), publicKey)
        XCTAssertTrue(MlDsa.verify(
            publicKey: publicKey,
            signature: try XCTUnwrap(örnek["signature"] as? String),
            message: base64(try XCTUnwrap(örnek["message"] as? String))
        ))
    }

    func testİmzalayıpDoğrulamalı() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let seed = Base64URL.encode(Data((0..<32).map { UInt8($0 * 3) }))
        let publicKey = try MlDsa.publicKey(seed: seed)
        let mesaj = base64("cihaz listesi işlemi")
        let imza = try MlDsa.sign(seed: seed, publicKey: publicKey, message: mesaj)
        XCTAssertEqual(Base64URL.decode(imza)?.count, 4627)
        XCTAssertTrue(MlDsa.verify(publicKey: publicKey, signature: imza, message: mesaj))
    }

    func testUyuşmayanÇiftVeYanlışBoyutReddedilmeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let anahtar = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["anahtar"] as? [String: String])
        let cryptoKit = try mlDsaÖrnekleri("cryptokit.json")
        let seed = try XCTUnwrap(anahtar["seed"])
        let başkaAnahtar = try XCTUnwrap(cryptoKit["publicKey"] as? String)
        XCTAssertThrowsError(try MlDsa.sign(seed: seed, publicKey: başkaAnahtar, message: base64("x")))
        let kısa = Base64URL.encode(Data(repeating: 1, count: 10))
        XCTAssertThrowsError(try MlDsa.publicKey(seed: kısa))
        XCTAssertThrowsError(try MlDsa.publicKey(seed: "base64url değil!"))
        XCTAssertFalse(MlDsa.verify(publicKey: kısa, signature: kısa, message: kısa))
        XCTAssertFalse(MlDsa.verify(publicKey: try XCTUnwrap(anahtar["publicKey"]), signature: kısa, message: kısa))
    }
}
