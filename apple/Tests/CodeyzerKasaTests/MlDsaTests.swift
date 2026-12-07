@testable import CodeyzerKasa
import CryptoKit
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

/// Algoritma adıyla çağrılır (QuantumAlgorithm).
private let dsa = QuantumAlgorithm.mlDsa87.id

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
        XCTAssertEqual(try MlDsa.publicKey(alg: dsa, seed: XCTUnwrap(anahtar["seed"])), anahtar["publicKey"])
        // Kasa anahtarından türetilen tohum da (VaultApp)
        let tohum = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["tohum"] as? [String: String])
        XCTAssertEqual(try MlDsa.publicKey(alg: dsa, seed: XCTUnwrap(tohum["seed"])), tohum["publicKey"])
    }

    /// Tohumun türetmesi (KARMA_MUHUR.md 3.14): HKDF-SHA256(kasa anahtarı, tuz boş, UTF-8 JSON ["codeyzer-imza-tohumu-v1",
    /// algoritma, cihaz kimliği], algoritmanın tohum boyu). Uygulamada çekirdek türetir; örnek iki tarafta aynı baytları vermeli.
    func testTohumKasaAnahtarındanAlgoritmanınAdıylaTüremeli() throws {
        let tohum = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["tohum"] as? [String: String])
        let kasaAnahtarı = try XCTUnwrap(Base64URL.decode(XCTUnwrap(tohum["kasaAnahtari"])))
        let türet = { (alg: String, deviceId: String) -> String in
            let info = Data(CanonicalJSON.string(["codeyzer-imza-tohumu-v1", alg, deviceId]).utf8)
            let seed = HKDF<SHA256>.deriveKey(
                inputKeyMaterial: SymmetricKey(data: kasaAnahtarı), salt: Data(), info: info,
                outputByteCount: QuantumAlgorithm.mlDsa87.seedBytes
            )
            return Base64URL.encode(seed.withUnsafeBytes { Data($0) })
        }
        let deviceId = try XCTUnwrap(tohum["deviceId"])
        XCTAssertEqual(türet(dsa, deviceId), tohum["seed"])
        // Algoritmanın adı bağlamda: başka algoritmanın tohumu ayrı
        XCTAssertNotEqual(türet("ZZ-TEST-SIG", deviceId), tohum["seed"])
    }

    /// Yalnız tablodaki ve arka ucu olan ad: başka parametre kümesi, yazım farkı ya da KEM'in adı reddedilir.
    func testBilinmeyenAlgoritmaReddedilmeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let imza = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["imza"] as? [String: String])
        let publicKey = try XCTUnwrap(imza["publicKey"])
        let signature = try XCTUnwrap(imza["signature"])
        let mesaj = base64(try XCTUnwrap(imza["message"]))
        let anahtar = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["anahtar"] as? [String: String])
        XCTAssertTrue(MlDsa.supports(dsa))
        for alg in ["ML-DSA-65", "ml-dsa-87", "ML-KEM-1024", "ZZ-TEST-SIG", ""] {
            XCTAssertFalse(MlDsa.supports(alg), alg)
            XCTAssertThrowsError(try MlDsa.publicKey(alg: alg, seed: XCTUnwrap(anahtar["seed"])), alg) {
                XCTAssertEqual($0 as? MlDsa.Failure, .unsupported, alg)
            }
            XCTAssertThrowsError(try MlDsa.sign(alg: alg, seed: XCTUnwrap(anahtar["seed"]), publicKey: XCTUnwrap(anahtar["publicKey"]), message: mesaj), alg) {
                XCTAssertEqual($0 as? MlDsa.Failure, .unsupported, alg)
            }
            XCTAssertThrowsError(try MlDsa.verify(alg: alg, publicKey: publicKey, signature: signature, message: mesaj), alg) {
                XCTAssertEqual($0 as? MlDsa.Failure, .unsupported, alg)
            }
        }
    }

    func testWebCryptonunİmzasıDoğrulanmalı() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let imza = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["imza"] as? [String: String])
        let mesaj = base64(try XCTUnwrap(imza["message"]))
        let publicKey = try XCTUnwrap(imza["publicKey"])
        let signature = try XCTUnwrap(imza["signature"])
        XCTAssertTrue(try MlDsa.verify(alg: dsa, publicKey: publicKey, signature: signature, message: mesaj))
        XCTAssertFalse(try MlDsa.verify(alg: dsa, publicKey: publicKey, signature: signature, message: base64("başka mesaj")))
        var bozuk = Array(signature)
        bozuk[100] = bozuk[100] == "A" ? "B" : "A"
        XCTAssertFalse(try MlDsa.verify(alg: dsa, publicKey: publicKey, signature: String(bozuk), message: mesaj))
    }

    func testCryptoKitinÖrneğiAynıAnahtarıVermeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let örnek = try mlDsaÖrnekleri("cryptokit.json")
        let seed = try XCTUnwrap(örnek["seed"] as? String)
        let publicKey = try XCTUnwrap(örnek["publicKey"] as? String)
        XCTAssertEqual(try MlDsa.publicKey(alg: dsa, seed: seed), publicKey)
        XCTAssertTrue(try MlDsa.verify(
            alg: dsa,
            publicKey: publicKey,
            signature: try XCTUnwrap(örnek["signature"] as? String),
            message: base64(try XCTUnwrap(örnek["message"] as? String))
        ))
    }

    func testİmzalayıpDoğrulamalı() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let seed = Base64URL.encode(Data((0..<32).map { UInt8($0 * 3) }))
        let publicKey = try MlDsa.publicKey(alg: dsa, seed: seed)
        let mesaj = base64("cihaz listesi işlemi")
        let imza = try MlDsa.sign(alg: dsa, seed: seed, publicKey: publicKey, message: mesaj)
        XCTAssertEqual(Base64URL.decode(imza)?.count, 4627)
        XCTAssertTrue(try MlDsa.verify(alg: dsa, publicKey: publicKey, signature: imza, message: mesaj))
    }

    func testUyuşmayanÇiftVeYanlışBoyutReddedilmeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let anahtar = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["anahtar"] as? [String: String])
        let cryptoKit = try mlDsaÖrnekleri("cryptokit.json")
        let seed = try XCTUnwrap(anahtar["seed"])
        let başkaAnahtar = try XCTUnwrap(cryptoKit["publicKey"] as? String)
        XCTAssertThrowsError(try MlDsa.sign(alg: dsa, seed: seed, publicKey: başkaAnahtar, message: base64("x")))
        let kısa = Base64URL.encode(Data(repeating: 1, count: 10))
        XCTAssertThrowsError(try MlDsa.publicKey(alg: dsa, seed: kısa))
        XCTAssertThrowsError(try MlDsa.publicKey(alg: dsa, seed: "base64url değil!"))
        XCTAssertFalse(try MlDsa.verify(alg: dsa, publicKey: kısa, signature: kısa, message: kısa))
        XCTAssertFalse(try MlDsa.verify(alg: dsa, publicKey: try XCTUnwrap(anahtar["publicKey"]), signature: kısa, message: kısa))
    }
}
