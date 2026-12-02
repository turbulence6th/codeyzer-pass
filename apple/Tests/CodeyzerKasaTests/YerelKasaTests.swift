@testable import CodeyzerKasa
import CryptoKit
import Foundation
import XCTest

// Yerel kasa deposu ve kaydın ayrı şifreli özeti (liste bilgisi; KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2). Ortak örnekler
// test-verileri/yerel-kasa/ornekler.json (node:crypto ile, uygulamanın ve bu paketin kodundan bağımsız; TEST_STRATEJISI.md
// 9.5): uygulama, Android ve iPhone aynı dosyayı okur. Liste yalnız özetlerden kurulur (özetsiz ya da özeti açılmayan eski
// kayıt tam içerikten, ama listede yine yalnız liste bilgisi kalır); parola, kod ve geçiş anahtarının özel anahtarı seçilen
// tek kayıt için çözülür (VaultCrypto.credential(id:)).

/// Örnekler testin parçasıdır: dosya yoksa ya da okunamazsa test düşer.
private func yerelKasaÖrnekleri() throws -> [String: Any] {
    let dosya = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("test-verileri/yerel-kasa/ornekler.json")
    return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dosya)) as? [String: Any])
}

final class YerelKasaTests: XCTestCase {
    private struct Örnek {
        let ad: String
        let kayıt: [String: Any]
        let özetKullanılır: Bool
        let özet: [String: Any]?
        let içerik: [String: Any]?

        var id: String { kayıt["id"] as! String }
        var silinmiş: Bool { kayıt["deleted"] as! Bool }
    }

    private var keysJson = ""
    private var recordsJson = ""
    private var key = SymmetricKey(size: .bits256)
    private var örnekler: [Örnek] = []

    override func setUpWithError() throws {
        let dosya = try yerelKasaÖrnekleri()
        let localKey = try XCTUnwrap(dosya["localKey"] as? String)
        keysJson = #"{"v":1,"localKey":"\#(localKey)"}"#
        key = SymmetricKey(data: try XCTUnwrap(Base64URL.decode(localKey)))
        let cases = try XCTUnwrap(dosya["cases"] as? [[String: Any]])
        örnekler = try cases.map { item in
            Örnek(
                ad: try XCTUnwrap(item["name"] as? String),
                kayıt: try XCTUnwrap(item["stored"] as? [String: Any]),
                özetKullanılır: try XCTUnwrap(item["summaryUsed"] as? Bool),
                özet: item["summary"] as? [String: Any],
                içerik: item["payload"] as? [String: Any]
            )
        }
        XCTAssertGreaterThanOrEqual(örnekler.count, 8)
        recordsJson = String(decoding: try JSONSerialization.data(withJSONObject: örnekler.map(\.kayıt)), as: UTF8.self)
    }

    private func saklanan(_ örnek: Örnek) throws -> VaultCrypto.StoredRecord {
        try JSONDecoder().decode(VaultCrypto.StoredRecord.self, from: JSONSerialization.data(withJSONObject: örnek.kayıt))
    }

    /// Özetteki liste bilgisi: kullanıcı adı, başlık ve site (metadata'dan), parola ve kod var mı, geçiş anahtarının açık alanları.
    private func beklenen(_ örnek: Örnek, _ özet: [String: Any]) -> VaultEntry {
        let metadata = özet["metadata"] as? [String: Any]
        let passkey = (özet["passkey"] as? [String: Any]).map { item in
            PasskeyInfo(
                credentialId: item["credentialId"] as! String, rpId: item["rpId"] as! String, userHandle: item["userHandle"] as! String,
                userName: item["userName"] as! String, createdAt: (item["createdAt"] as! NSNumber).doubleValue
            )
        }
        return VaultCrypto.entry(
            id: örnek.id, hlc: örnek.kayıt["hlc"] as! String, username: özet["kullaniciAdi"] as! String,
            hasPassword: özet["parola"] as! Bool, hasOtp: özet["otp"] as! Bool, passkey: passkey,
            serviceName: metadata?["serviceName"] as? String, url: metadata?["url"] as? String, android: metadata?["android"] as? String
        )
    }

    func testListeÖzettenYaDaTamİçeriktenKurulmalı_silinenAtlanmalı() throws {
        let liste = try VaultCrypto.entries(keysJson: keysJson, recordsJson: recordsJson)
        let beklenenler = örnekler.compactMap { örnek in örnek.özet.map { beklenen(örnek, $0) } }

        XCTAssertEqual(liste, beklenenler)
        XCTAssertFalse(liste.contains { $0.id == "kayit-silinmis" })
    }

    func testÖzetKullanılabiliyorsaTamİçerikÇözülmedenListeBilgisiVermeli() throws {
        for örnek in örnekler {
            let kayıt = try saklanan(örnek)
            let özettenGelen = VaultCrypto.summaryEntry(kayıt, key: key)
            if örnek.özetKullanılır {
                let özet = try XCTUnwrap(örnek.özet, örnek.ad)
                XCTAssertEqual(özettenGelen, beklenen(örnek, özet), örnek.ad)
            } else {
                // Özet yok, başka kaydın ya da damganın, bozuk: tam içerikten okunur
                XCTAssertNil(özettenGelen, örnek.ad)
            }
        }
    }

    func testÖzetliKayıttaGeçişAnahtarınınÖzelAnahtarıListedeOlmamalı() throws {
        let liste = try VaultCrypto.entries(keysJson: keysJson, recordsJson: recordsJson)
        let github = try XCTUnwrap(liste.first { $0.id == "kayit-ozetli" })

        XCTAssertEqual(github.title, "GitHub")
        XCTAssertEqual(github.host, "github.com")
        XCTAssertTrue(github.hasPassword && github.hasOtp)
        XCTAssertEqual(github.passkey?.rpId, "github.com")
        XCTAssertEqual(github.passkey?.credentialIdData, Base64URL.decode("q83vEjRWeJA"))
        // Listenin hiçbir alanında parola, kod anahtarı ya da özel anahtar yok
        let dökum = String(describing: liste)
        for gizli in ["Kedi-Balik-42!", "JBSWY3DPEHPK3PXP", "ornek-ozel-anahtar", "123456", "GEZDGNBVGY3TQOJQ"] {
            XCTAssertFalse(dökum.contains(gizli), gizli)
        }
        // Parolanın yerel izi (özetin "iz" alanı, uygulamanın tekrar eden parolaları) uzantının bilmediği alandır: yok sayılır,
        // listeye ve sistem önerilerine girmez
        let izler = örnekler.compactMap { $0.özet?["iz"] as? String }
        XCTAssertGreaterThanOrEqual(izler.count, 4)
        for iz in izler {
            XCTAssertFalse(dökum.contains(iz), iz)
        }
    }

    func testSeçilenTekKayıtParolayıKoduVeGeçişAnahtarınıVermeli() throws {
        for örnek in örnekler {
            guard let içerik = örnek.içerik else {
                // Silinmiş ya da tam içeriği bozuk: listede özetle görünse de seçilince okunamaz
                XCTAssertThrowsError(try VaultCrypto.credential(id: örnek.id, keysJson: keysJson, recordsJson: recordsJson), örnek.ad)
                continue
            }
            let data = try XCTUnwrap(içerik["data"] as? [String: Any])
            let hesap = try VaultCrypto.credential(id: örnek.id, keysJson: keysJson, recordsJson: recordsJson)
            XCTAssertEqual(hesap.id, örnek.id, örnek.ad)
            XCTAssertEqual(hesap.hlc, örnek.kayıt["hlc"] as? String, örnek.ad)
            XCTAssertEqual(hesap.username, data["kullaniciAdi"] as? String, örnek.ad)
            // Parola ilk sürümlerde sifre alanındaydı
            XCTAssertEqual(hesap.password, (data["parola"] ?? data["sifre"]) as? String, örnek.ad)
            XCTAssertEqual(hesap.otp, data["otp"] as? String, örnek.ad)
            XCTAssertEqual(hesap.passkey, StoredPasskey(json: data["passkey"]), örnek.ad)
        }
        let github = try VaultCrypto.credential(id: "kayit-ozetli", keysJson: keysJson, recordsJson: recordsJson)
        XCTAssertEqual(github.passkey?.privateKey, "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg-ornek-ozel-anahtar")
        XCTAssertNotNil(github.otp.flatMap(Totp.init(uri:)))
    }

    func testOlmayanKayıtYaDaYanlışAnahtarOkunamamalı() throws {
        XCTAssertThrowsError(try VaultCrypto.credential(id: "yok", keysJson: keysJson, recordsJson: recordsJson))
        XCTAssertThrowsError(try VaultCrypto.credential(id: "kayit-ozetli", keysJson: keysJson, recordsJson: nil))
        let baska = #"{"v":1,"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}"#
        XCTAssertThrowsError(try VaultCrypto.credential(id: "kayit-ozetli", keysJson: baska, recordsJson: recordsJson))
        XCTAssertEqual(try VaultCrypto.entries(keysJson: baska, recordsJson: recordsJson), [])
    }

    func testÖzetinEkDoğrulamaVerisiJsonStringifyİleAynıOlmalı() {
        XCTAssertEqual(
            VaultCrypto.summaryAad(id: "a\"b", hlc: "h", deleted: false, iv: "iv-1"),
            #"["codeyzer-local-summary-v1","a\"b","h",false,"iv-1"]"#
        )
    }
}
