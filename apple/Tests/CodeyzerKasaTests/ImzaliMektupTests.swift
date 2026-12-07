@testable import CodeyzerKasa
import CryptoKit
import Foundation
import XCTest

// İmzalı mektup ve algoritma çevikliği (KARMA_MUHUR.md 3.14): zarf { v, epk, kem?: [{ alg, ct }], sid, ct, sg?: [{ alg, sig }] }.
// Göndericinin bilinen bir imza algoritmasındaki anahtarı biliniyorsa (ağ sırlarındaki eş bilgisinin algKeys'i) otomatik
// doldurma uzantısı mektubu ancak o algoritmanın geçerli imzasıyla açar; imzası silinmiş, değiştirilmiş, başka anahtarla
// atılmış, başka içeriğin, başka alıcının ya da başka algoritmanın adının imzasını taşıyan mektup reddedilir. Bilinmeyen
// algoritmanın imzası ve anahtarı yok sayılır; zarftaki her KEM için alıcının anahtarı olmalı. Listeler sıralı ve tekrarsız.
// Anahtarı bilinmeyen (duyurmamış, desteklemeyen) göndericinin imzasız mektubu açılır. Örnekler test-verileri/ml-dsa/ornekler.json
// › mektup (node:crypto ile, uygulamanın kodundan bağımsız); aynılarını src/__tests__/core/envelope.test.ts açar.
final class ImzaliMektupTests: XCTestCase {
    private struct Mektup {
        let keys: DeviceKeys
        let sender: DevicePublicInfo
        /// Gönderenin bu sürümün bilmediği bir algoritmanın anahtarı da var (yok sayılır).
        let futureSender: DevicePublicInfo
        /// Gönderenin ML-DSA-87 anahtarı bilinmiyor (duyurmamış): klasik doğrulama.
        let classicalSender: DevicePublicInfo
        let senderJson: [String: Any]
        let plaintext: String
        let valid: [(name: String, envelope: Any)]
        let unsigned: Any
        let invalid: [(name: String, envelope: Any)]
    }

    /// Biçime ya da KEM'e takılan geçersiz örnekler: göndericinin anahtarı bilinmese de açılmaz.
    private let biçimVeKem: Set<String> = [
        "aynı algoritmanın iki imzası",
        "imza listesi sırasız",
        "sg dizi değil (önceki biçim)",
        "bu sürümün bilmediği bir KEM algoritmasıyla mühürlü (alıcının anahtarı yok, açılmaz)",
        "ML-KEM-1024 şifreli metni başka algoritmanın adıyla (açılmaz)",
        "iki KEM, biri bu sürümün bilmediği (hepsi gerekir, açılmaz)",
    ]

    private func requireMlDsa() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-DSA-87'si ve ML-KEM-1024'i macOS 26 / iOS 26 ister.") }
    }

    private func json(_ value: Any) throws -> String {
        String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
    }

    private func mektup() throws -> Mektup {
        let mektup = try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["mektup"] as? [String: Any])
        let alıcı = try XCTUnwrap(mektup["alici"] as? [String: Any])
        let kemAnahtarları = try XCTUnwrap(alıcı["kemAnahtarlari"] as? [String: Any])
        let keys = try DeviceKeys(keysJson: XCTUnwrap(alıcı["anahtarlar"] as? String), kemJson: json(XCTUnwrap(kemAnahtarları["blob"])))
        XCTAssertEqual(keys.deviceId, alıcı["deviceId"] as? String)
        let gönderen = try XCTUnwrap(mektup["gonderen"] as? [String: Any])
        var klasik = gönderen
        klasik["algKeys"] = (gönderen["algKeys"] as? [[String: Any]])?.filter { $0["alg"] as? String != "ML-DSA-87" }
        let örnekler = { (key: String) -> [(name: String, envelope: Any)] in
            ((mektup[key] as? [[String: Any]]) ?? []).compactMap { örnek in
                guard let name = örnek["name"] as? String, let envelope = örnek["envelope"] else { return nil }
                return (name, envelope)
            }
        }
        return Mektup(
            keys: keys,
            sender: try XCTUnwrap(DevicePublicInfo(json: gönderen)),
            futureSender: try XCTUnwrap(DevicePublicInfo(json: (mektup["gonderenGelecek"] as? [String: Any])?["info"])),
            classicalSender: try XCTUnwrap(DevicePublicInfo(json: klasik)),
            senderJson: gönderen,
            plaintext: try XCTUnwrap(mektup["duzMetin"] as? String),
            valid: örnekler("gecerli"),
            unsigned: try XCTUnwrap((mektup["imzasiz"] as? [String: Any])?["envelope"]),
            invalid: örnekler("gecersiz")
        )
    }

    private func assertUnreadable(_ envelope: Any, _ keys: DeviceKeys, _ sender: DevicePublicInfo, _ name: String, line: UInt = #line) {
        XCTAssertThrowsError(try Envelope.open(envelope, recipient: keys, trusted: [sender]), name, line: line) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable, name, line: line)
        }
    }

    /// Uygulamanın yazdığı KEM deposu (codeyzer.kem-anahtarlari) kasa anahtarıyla açılır; ML-KEM-1024 öğesi anahtar olur.
    func testKEMDeposuAçılmalı() throws {
        try requireMlDsa()
        let alıcı = try XCTUnwrap(try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["mektup"] as? [String: Any])["alici"] as? [String: Any])
        let kemAnahtarları = try XCTUnwrap(alıcı["kemAnahtarlari"] as? [String: Any])
        let keysJson = try XCTUnwrap(alıcı["anahtarlar"] as? String)
        let açık = try VaultCrypto.openBlob(name: KemKey.storeName, json: json(XCTUnwrap(kemAnahtarları["blob"])), keysJson: keysJson)
        XCTAssertEqual(
            try XCTUnwrap(JSONSerialization.jsonObject(with: açık) as? NSDictionary),
            try XCTUnwrap(kemAnahtarları["acik"] as? NSDictionary)
        )
        let öğe = try XCTUnwrap(((kemAnahtarları["acik"] as? [String: Any])?["keys"] as? [[String: String]])?.first)
        let keys = try mektup().keys
        XCTAssertEqual(Array(keys.kemKeys.keys), ["ML-KEM-1024"])
        XCTAssertEqual(keys.kemKeys["ML-KEM-1024"]?.publicKey, Base64URL.decode(try XCTUnwrap(öğe["publicKey"])))
    }

    func testİmzalıMektuplarAçılmalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        XCTAssertEqual(Array(örnek.sender.signatureKeys.keys), ["ML-DSA-87"])
        XCTAssertEqual(örnek.futureSender.signatureKeys, örnek.sender.signatureKeys)
        XCTAssertEqual(örnek.valid.count, 3)
        for (name, envelope) in örnek.valid {
            for sender in [örnek.sender, örnek.futureSender] {
                let opened = try Envelope.open(envelope, recipient: örnek.keys, trusted: [sender])
                XCTAssertEqual(opened.sender, sender, name)
                XCTAssertEqual(String(decoding: opened.plaintext, as: UTF8.self), örnek.plaintext, name)
                let first = try XCTUnwrap(UpdateLetter.records(opened.plaintext).first, name)
                XCTAssertEqual(try UpdateLetter.credential(id: first.id, hlc: first.hlc, in: opened.plaintext)?.password, "kuantum-imzali-1", name)
            }
        }
    }

    func testGeçersizMektuplarReddedilmeli() throws {
        try requireMlDsa()
        let örnek = try mektup()
        XCTAssertEqual(örnek.invalid.count, 15)
        XCTAssertTrue(biçimVeKem.isSubset(of: Set(örnek.invalid.map(\.name))))
        for (name, envelope) in örnek.invalid {
            for sender in [örnek.sender, örnek.futureSender] {
                assertUnreadable(envelope, örnek.keys, sender, name)
            }
            if biçimVeKem.contains(name) {
                assertUnreadable(envelope, örnek.keys, örnek.classicalSender, name)
            }
        }
    }

    func testİmzasızMektupAnahtarıBilinenGöndericidenReddedilmeliBilinmeyendenAçılmalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        assertUnreadable(örnek.unsigned, örnek.keys, örnek.sender, "imzasız")
        assertUnreadable(örnek.unsigned, örnek.keys, örnek.futureSender, "imzasız, gelecek")
        XCTAssertTrue(örnek.classicalSender.signatureKeys.isEmpty)
        let opened = try Envelope.open(örnek.unsigned, recipient: örnek.keys, trusted: [örnek.classicalSender])
        XCTAssertEqual(String(decoding: opened.plaintext, as: UTF8.self), örnek.plaintext)
        // İmzalı mektup da anahtarı bilinmeyen göndericiden açılır (imza yok sayılır)
        for (name, envelope) in örnek.valid {
            XCTAssertNoThrow(try Envelope.open(envelope, recipient: örnek.keys, trusted: [örnek.classicalSender]), name)
        }
    }

    /// Karma mühürlü mektup KEM anahtarı olmayan alıcıda açılmaz; klasik mühürlü olan açılır.
    func testKEMAnahtarıOlmayanAlıcı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        let alıcı = try XCTUnwrap(try XCTUnwrap(try mlDsaÖrnekleri("ornekler.json")["mektup"] as? [String: Any])["alici"] as? [String: Any])
        let ecdhOnly = try DeviceKeys(keysJson: XCTUnwrap(alıcı["anahtarlar"] as? String))
        XCTAssertTrue(ecdhOnly.kemKeys.isEmpty)
        for (name, envelope) in örnek.valid {
            let hybrid = (envelope as? [String: Any])?["kem"] != nil
            if hybrid {
                assertUnreadable(envelope, ecdhOnly, örnek.sender, name)
            } else {
                XCTAssertNoThrow(try Envelope.open(envelope, recipient: ecdhOnly, trusted: [örnek.sender]), name)
            }
        }
    }

    /// Zarfın listeleri genel biçim kurallarına uymalı (bilinmeyen algoritmanın öğesi de); eski biçimin `kct`'si bilinmeyen
    /// alandır.
    func testZarfınBiçimKurallarıUygulanmalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        let bilinmeyenli = try XCTUnwrap(örnek.valid.last?.envelope as? [String: Any])
        var sg = try XCTUnwrap(bilinmeyenli["sg"] as? [[String: Any]])
        XCTAssertEqual(sg.map { $0["alg"] as? String }, ["ML-DSA-87", "ZZ-TEST-SIG"])
        XCTAssertNoThrow(try Envelope.open(bilinmeyenli, recipient: örnek.keys, trusted: [örnek.sender]))
        let bilinmeyenİmza = try XCTUnwrap(sg[1]["sig"] as? String)

        var bozuklar: [(String, [String: Any])] = []
        let sgİle = { (name: String, değiştir: (inout [[String: Any]]) -> Void) in
            var liste = sg
            değiştir(&liste)
            var envelope = bilinmeyenli
            envelope["sg"] = liste
            bozuklar.append((name, envelope))
        }
        sgİle("bilinmeyen imza base64url değil") { $0[1]["sig"] = "değil!" }
        sgİle("bilinmeyen imza dolgulu") { $0[1]["sig"] = bilinmeyenİmza + "=" }
        sgİle("bilinmeyen imza metin değil") { $0[1]["sig"] = 5 }
        sgİle("ad deseni dışında") { $0[1]["alg"] = "ZZ TEST" }
        sgİle("ad 24 karakterden uzun") { $0[1]["alg"] = "Z" + String(repeating: "z", count: 24) }
        sgİle("ad boş") { $0[1]["alg"] = "" }
        sgİle("öğede ad yok") { $0[1].removeValue(forKey: "alg") }
        var nesneDeğil = bilinmeyenli
        nesneDeğil["sg"] = [sg[0], "ZZ-TEST-SIG"] as [Any]
        bozuklar.append(("öğe nesne değil", nesneDeğil))
        sgİle("sekizden fazla öğe") { liste in
            for i in 0..<7 { liste.append(["alg": "ZZ-TEST-SIG\(i)", "sig": bilinmeyenİmza]) }
        }
        sgİle("imza sınırdan büyük") { $0[1]["sig"] = Base64URL.encode(Data(count: 65_601)) }
        var kctli = bilinmeyenli
        let kem = try XCTUnwrap(bilinmeyenli["kem"] as? [[String: Any]])
        kctli.removeValue(forKey: "kem")
        kctli["kct"] = kem[0]["ct"]
        bozuklar.append(("eski biçimin kct'si", kctli))
        var kemMetin = bilinmeyenli
        kemMetin["kem"] = kem[0]["ct"]
        bozuklar.append(("kem dizi değil", kemMetin))
        var kemBeş = bilinmeyenli
        kemBeş["kem"] = kem + (0..<4).map { ["alg": "ZZ-TEST-KEM\($0)", "ct": "AAAA"] }
        bozuklar.append(("dörtten fazla KEM", kemBeş))

        for (name, envelope) in bozuklar {
            for sender in [örnek.sender, örnek.classicalSender] {
                assertUnreadable(envelope, örnek.keys, sender, name)
            }
        }
        // Boş liste yok sayılır; öğenin bilinmeyen alanları serbest
        sg[1]["gelecek"] = ["alan": 1]
        var serbest = bilinmeyenli
        serbest["sg"] = sg
        XCTAssertNoThrow(try Envelope.open(serbest, recipient: örnek.keys, trusted: [örnek.sender]))
        var boşListe = try XCTUnwrap(örnek.valid.first?.envelope as? [String: Any])
        XCTAssertNil(boşListe["kem"])
        boşListe["kem"] = [Any]()
        XCTAssertNoThrow(try Envelope.open(boşListe, recipient: örnek.keys, trusted: [örnek.sender]))
    }

    /// Cihaz bilgisinin algKeys'i genel biçim kurallarına uymalı, bilinen algoritmanın anahtarı tam boyunda olmalı; uymayan
    /// bilgi geçersizdir (ağ sırlarındaki eş tanınmaz). Bilinmeyen algoritmanın anahtarı yok sayılır.
    func testCihazBilgisininAlgoritmaAnahtarları() throws {
        let örnek = try mektup()
        let algKeys = try XCTUnwrap(örnek.senderJson["algKeys"] as? [[String: Any]])
        let ile = { (liste: Any?) -> DevicePublicInfo? in
            var info = örnek.senderJson
            info["algKeys"] = liste
            return DevicePublicInfo(json: info)
        }
        let dsaAnahtarı = try XCTUnwrap(algKeys[0]["key"] as? String)
        XCTAssertNotNil(ile(nil))
        XCTAssertEqual(ile([Any]())?.signatureKeys, [:])
        XCTAssertEqual(ile(algKeys + [["alg": "ZZ-TEST-SIG", "key": "AAAA"]])?.signatureKeys.count, 1)
        // Bilinen KEM'in anahtarı da tam boyunda olmalı; KEM anahtarı imza anahtarı sayılmaz
        XCTAssertEqual(ile([algKeys[1]])?.signatureKeys, [:])
        let geçersizler: [(String, Any)] = [
            ("sırasız", [algKeys[1], algKeys[0]]),
            ("tekrarlı", [algKeys[0], algKeys[0]]),
            ("dizi değil", algKeys[0]),
            ("bilinen imza anahtarı kısa", [["alg": "ML-DSA-87", "key": String(dsaAnahtarı.dropLast(4))]]),
            ("bilinen KEM anahtarı kısa", [["alg": "ML-KEM-1024", "key": "AAAA"]]),
            ("base64url değil", [["alg": "ZZ-TEST-SIG", "key": "a+b/"]]),
            ("ad deseni dışında", [["alg": "-ZZ", "key": "AAAA"]]),
            ("sekizden fazla", (0..<9).map { ["alg": "ZZ-\($0)", "key": "AAAA"] }),
            ("anahtar sınırdan büyük", [["alg": "ZZ-TEST-SIG", "key": Base64URL.encode(Data(count: 16_385))]]),
        ]
        for (name, liste) in geçersizler {
            XCTAssertNil(ile(liste), name)
        }
        // Ağ sırlarında böyle bir eş tanınmaz
        var bozuk = örnek.senderJson
        bozuk["algKeys"] = [algKeys[1], algKeys[0]]
        let sırlar = try json([
            "v": 1, "self": örnek.keys.deviceId,
            "peers": [bozuk, örnek.senderJson].map { ["info": $0, "discovery": Base64URL.encode(Data(count: 32)), "post": Base64URL.encode(Data(count: 32))] },
        ])
        XCTAssertEqual(NetworkSecrets(json: sırlar)?.peers.map(\.info), [örnek.sender])
    }

    /// Eski ağ sırlarındaki `dsaPublicKey` alanı okunmaz: uygulama güncellenip açılana kadar eş klasik doğrulamayla okunur.
    func testEskiDsaPublicKeyAlanıOkunmamalı() throws {
        try requireMlDsa()
        let örnek = try mektup()
        var eski = örnek.senderJson
        eski.removeValue(forKey: "algKeys")
        eski["dsaPublicKey"] = Base64URL.encode(Data(count: 2592))
        let sırlar = try json([
            "v": 1, "self": örnek.keys.deviceId,
            "peers": [["info": eski, "discovery": Base64URL.encode(Data(count: 32)), "post": Base64URL.encode(Data(count: 32))]],
        ])
        let eş = try XCTUnwrap(NetworkSecrets(json: sırlar)?.peers.first?.info)
        XCTAssertTrue(eş.signatureKeys.isEmpty)
        XCTAssertNoThrow(try Envelope.open(örnek.unsigned, recipient: örnek.keys, trusted: [eş]))
    }
}
