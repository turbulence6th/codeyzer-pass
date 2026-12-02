@testable import CodeyzerKasa
import Foundation
import XCTest

// İmzalı mektup (KARMA_MUHUR.md 3.14): göndericinin ML-DSA-65 anahtarı biliniyorsa (ağ sırlarındaki eş bilgisinde
// dsaPublicKey) otomatik doldurma uzantısı mektubu ancak geçerli imzasıyla açar; imzası silinmiş, değiştirilmiş, başka
// anahtarla atılmış ya da başka içeriğin, başka alıcının imzasını taşıyan mektup reddedilir. Anahtarı bilinmeyen (duyurmamış,
// desteklemeyen) göndericinin imzasız mektubu açılır. Örnekler test-verileri/ml-dsa/ornekler.json › mektup (node:crypto ile,
// uygulamanın kodundan bağımsız); aynılarını src/__tests__/core/envelope.test.ts açar.
final class ImzaliMektupTests: XCTestCase {
    private struct Mektup {
        let keys: DeviceKeys
        let sender: DevicePublicInfo
        let classicalSender: DevicePublicInfo
        let plaintext: String
        let valid: [(name: String, envelope: Any)]
        let unsigned: Any
        let invalid: [(name: String, envelope: Any)]
    }

    private func requireMlDsa() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-DSA-65'i ve ML-KEM-768'i macOS 26 / iOS 26 ister.") }
    }

    private func mektup() throws -> Mektup {
        let mektup = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["mektup"] as? [String: Any])
        let alıcı = try XCTUnwrap(mektup["alici"] as? [String: Any])
        let kem = try XCTUnwrap(alıcı["kem"] as? [String: String])
        let keys = try DeviceKeys(
            keysJson: XCTUnwrap(alıcı["anahtarlar"] as? String),
            kem: KemKey(seed: XCTUnwrap(Base64URL.decode(XCTUnwrap(kem["seed"]))), publicKey: XCTUnwrap(kem["publicKey"]))
        )
        XCTAssertEqual(keys.deviceId, alıcı["deviceId"] as? String)
        var gönderen = try XCTUnwrap(mektup["gonderen"] as? [String: Any])
        let sender = try XCTUnwrap(DevicePublicInfo(json: gönderen))
        gönderen.removeValue(forKey: "dsaPublicKey")
        let örnekler = { (key: String) -> [(name: String, envelope: Any)] in
            ((mektup[key] as? [[String: Any]]) ?? []).compactMap { örnek in
                guard let name = örnek["name"] as? String, let envelope = örnek["envelope"] else { return nil }
                return (name, envelope)
            }
        }
        return Mektup(
            keys: keys,
            sender: sender,
            classicalSender: try XCTUnwrap(DevicePublicInfo(json: gönderen)),
            plaintext: try XCTUnwrap(mektup["duzMetin"] as? String),
            valid: örnekler("gecerli"),
            unsigned: try XCTUnwrap((mektup["imzasiz"] as? [String: Any])?["envelope"]),
            invalid: örnekler("gecersiz")
        )
    }

    func testİmzalıMektuplarAçılmalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        XCTAssertNotNil(örnek.sender.dsaPublicKey)
        XCTAssertEqual(örnek.valid.count, 2)
        for (name, envelope) in örnek.valid {
            let opened = try Envelope.open(envelope, recipient: örnek.keys, trusted: [örnek.sender])
            XCTAssertEqual(String(decoding: opened.plaintext, as: UTF8.self), örnek.plaintext, name)
            let first = try XCTUnwrap(UpdateLetter.records(opened.plaintext).first, name)
            XCTAssertEqual(try UpdateLetter.credential(id: first.id, hlc: first.hlc, in: opened.plaintext)?.password, "kuantum-imzali-1", name)
        }
    }

    func testGeçersizİmzalıMektupReddedilmeli() throws {
        try requireMlDsa()
        let örnek = try mektup()
        XCTAssertEqual(örnek.invalid.count, 6)
        for (name, envelope) in örnek.invalid {
            XCTAssertThrowsError(try Envelope.open(envelope, recipient: örnek.keys, trusted: [örnek.sender]), name) { error in
                XCTAssertEqual(error as? PostaFailure, .unreadable, name)
            }
        }
    }

    func testİmzasızMektupAnahtarıBilinenGöndericidenReddedilmeliBilinmeyendenAçılmalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        XCTAssertThrowsError(try Envelope.open(örnek.unsigned, recipient: örnek.keys, trusted: [örnek.sender])) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable)
        }
        let opened = try Envelope.open(örnek.unsigned, recipient: örnek.keys, trusted: [örnek.classicalSender])
        XCTAssertEqual(String(decoding: opened.plaintext, as: UTF8.self), örnek.plaintext)
        // İmzalı mektup da anahtarı bilinmeyen göndericiden açılır (imza yok sayılır)
        XCTAssertNoThrow(try Envelope.open(örnek.valid[1].envelope, recipient: örnek.keys, trusted: [örnek.classicalSender]))
    }
}
