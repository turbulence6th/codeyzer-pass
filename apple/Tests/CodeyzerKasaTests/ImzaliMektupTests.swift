@testable import CodeyzerKasa
import CryptoKit
import Foundation
import XCTest

// İmzalı mektup (KARMA_MUHUR.md 3.14): göndericinin ML-DSA-87 anahtarı biliniyorsa (ağ sırlarındaki eş bilgisinde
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
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-DSA-87'si ve ML-KEM-1024'i macOS 26 / iOS 26 ister.") }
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

    /// Geçiş: ağ sırlarında bir eşin ML-DSA-87'den önceki (ML-DSA-65, 1952 baytlık) anahtarı kalmış olabilir. Çökmez, anahtar
    /// bilinen sayılır: o eşin mektubu (imzalı ya da imzasız) reddedilir.
    func testEskiBoyutluML_DSAAnahtarlıEşinMektubuReddedilmeli() throws {
        try requireMlDsa()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let örnek = try mektup()
        let eskiAnahtar = Base64URL.encode(try MLDSA65.PrivateKey().publicKey.rawRepresentation)
        XCTAssertEqual(Base64URL.decode(eskiAnahtar)?.count, 1952)
        var gönderen = try XCTUnwrap(try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["mektup"] as? [String: Any])["gonderen"] as? [String: Any])
        gönderen["dsaPublicKey"] = eskiAnahtar
        // Ağ sırlarından okunur (codeyzer.ag-sirlari), eş düşmez
        let sırlar = try JSONSerialization.data(withJSONObject: [
            "v": 1, "self": örnek.keys.deviceId,
            "peers": [["info": gönderen, "discovery": Base64URL.encode(Data(count: 32)), "post": Base64URL.encode(Data(count: 32))]],
        ])
        let eş = try XCTUnwrap(NetworkSecrets(json: String(decoding: sırlar, as: UTF8.self))?.peers.first?.info)
        XCTAssertEqual(eş.dsaPublicKey, eskiAnahtar)
        for (name, envelope) in örnek.valid + [("imzasız", örnek.unsigned)] {
            XCTAssertThrowsError(try Envelope.open(envelope, recipient: örnek.keys, trusted: [eş]), name) { error in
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
