import CodeyzerKasa
import CryptoKit
import XCTest

// Uygulamanın gerçek LocalCipher'ıyla (src/core/crypto/LocalCipher.ts) şifrelenmiş sabit örnek: kimliği zor bir kayıt,
// silinmiş bir kayıt ve zaman damgası sonradan değiştirilmiş (kurcalanmış) bir kayıt içerir.
private let keysJson = ##"{"v":1,"localKey":"AwoRGB8mLTQ7QklQV15lbHN6gYiPlp2kq7K5wMfO1dw"}"##
private let recordsJson = ##"[{"v":1,"id":"2f6c1a7e-0d3b-4e2a-9c51-7a8b9c0d1e2f","hlc":"0000019a2b3c4d5e:0000:mac","deleted":false,"iv":"BE73QVZyJKH45bOu","ciphertext":"gf59jqY1aKedwuAWZ0SOroBF09rKpC6tLVzdDboMsdbUBGZ58RaUurUD-Hd9Xd7TgwTO1i02A7U54pQvASuVYZMNnEx_m-C_MqT1O6_iBau_psR9HAPbgW_BDhvjwYabwPGt2kQNP2jzPb7jY9OILubakn_cPVqurVko_zZ9jckJWRBDDAml"},{"v":1,"id":"id \"tırnak\" \\ ters / eğik \n satır \t sekme \u0001 kontrol ğüşİ 😀","hlc":"0000019a2b3c4d5f:0001:\"cihaz\"\\x","deleted":false,"iv":"VR23DvZx300R76ZQ","ciphertext":"VPrE8uZJDtoUJzn15eOb6w-CsToefmbloXfIZi6uO4QxRAbr7XAy2EtiUleVheVD8eOAUDLxBYnrQGqEMKtr8zEFa-2yt7U-UDR5umJHC_IH8Fx1AvGf7b-Dc6lwxL4k2Rrjusqhk1GmmWm2nTBCW96e3c-p7KzGzdxnV_JbBoxaOzq4qFt6RggdHSgLuDOiDLis"},{"v":1,"id":"silinen","hlc":"0000019a2b3c4d60:0000:mac","deleted":true,"iv":"uJQdD2u_GQI8zbyz","ciphertext":"8XGn-P8laFxX5xmzBazSmRA3p5s"},{"v":1,"id":"kurcalanan","hlc":"0000019a2b3c4d62:0000:mac","deleted":false,"iv":"nTmmSlKLFyr9FPea","ciphertext":"D0sTR9Dp2vkE6y5dW_29YL2DM-SfmUnGTFt8cKabFqnbDmOBwPBEdPdOz2K777jZg_8IIVGCosxyfojfcAQBbFSpzvnmm7TjSPvzgJNdtPFohgYryJ5MnwDC7xvX3p3k_eJhKh0RxbPOw7vGXoFa03Y"}]"##
// Aynı anahtarla, parolanın bugünkü alan adıyla (parola) yazılmış kayıt; yukarıdakiler eski adla (sifre) yazıldı.
private let parolaRecordsJson = ##"[{"v":1,"id":"yeni-bicim","hlc":"0000019a2b3c4d63:0000:mac","deleted":false,"iv":"BVwYKIMshn9FPfet","ciphertext":"UWuWws0oMut9AqxeuLG5pRW0lYtmi8glbyo9NCuUXP3kTSfXe27GYuHSCAYWgnLJNnq1_tFzRXObbivXt9i8GjgiPZdsCOKL5vsJ7Zp2qSaBDwgdq6vj9PdIq7tRq8xzGKlxfaZGEFW6jukW3Q3rVC2GyZiOgs4u_-2LriBdnLV6uhug2O_hpO0"}]"##

final class VaultCryptoTests: XCTestCase {
    func testParolaAlanıOkunmalı_eskiAdlaYazılanKayıtlarDa() throws {
        let entries = try VaultCrypto.entries(keysJson: keysJson, recordsJson: parolaRecordsJson)

        XCTAssertEqual(entries.map(\.title), ["Slack"])
        XCTAssertEqual(entries[0].username, "deniz")
        XCTAssertTrue(entries[0].hasPassword)
        XCTAssertEqual(try VaultCrypto.credential(id: "yeni-bicim", keysJson: keysJson, recordsJson: parolaRecordsJson).password, "slack-parolası")
    }

    func testUygulamanınŞifrelediğiKayıtlarÇözülmeli_silinenVeKurcalananAtlanmalı() throws {
        let entries = try VaultCrypto.entries(keysJson: keysJson, recordsJson: recordsJson)

        XCTAssertEqual(entries.map(\.title), ["GitHub", "İş Bankası"])
        XCTAssertEqual(entries[0].username, "deniz@ornek.com")
        XCTAssertEqual(entries[0].host, "github.com")
        XCTAssertEqual(entries[1].id, "id \"tırnak\" \\ ters / eğik \n satır \t sekme \u{01} kontrol ğüşİ 😀")
        XCTAssertEqual(entries[1].host, "isbank.com.tr")
        XCTAssertEqual(try VaultCrypto.credential(id: entries[0].id, keysJson: keysJson, recordsJson: recordsJson).password, "gh-1")
        XCTAssertNoThrow(try VaultCrypto.credential(id: entries[1].id, keysJson: keysJson, recordsJson: recordsJson))
        XCTAssertThrowsError(try VaultCrypto.credential(id: "silinen", keysJson: keysJson, recordsJson: recordsJson))
        XCTAssertThrowsError(try VaultCrypto.credential(id: "kurcalanan", keysJson: keysJson, recordsJson: recordsJson))
    }

    func testYanlışAnahtarHiçbirKaydıAçmamalı() throws {
        let other = #"{"v":1,"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}"#
        XCTAssertEqual(try VaultCrypto.entries(keysJson: other, recordsJson: recordsJson).count, 0)
    }

    func testKayıtDosyasıYoksaListeBoşOlmalı_bozukAnahtarReddedilmeli() throws {
        XCTAssertEqual(try VaultCrypto.entries(keysJson: keysJson, recordsJson: nil).count, 0)
        XCTAssertThrowsError(try VaultCrypto.entries(keysJson: "{}", recordsJson: recordsJson))
        XCTAssertThrowsError(try VaultCrypto.entries(keysJson: keysJson, recordsJson: "[{"))
    }

    func testEkDoğrulamaVerisiJsonStringifyİleBirebirAynıOlmalı() {
        let aad = VaultCrypto.aad(id: "a\"b\\c/d\ne\u{01}ğ😀", hlc: "h", deleted: false)
        XCTAssertEqual(aad, #"["codeyzer-local-v1","a\"b\\c/d\ne\u0001ğ😀","h",false]"#)
    }

    /// Kayıt edilebilir alan adı SitelerTests'te (Public Suffix List).
    func testAdres() {
        XCTAssertEqual(VaultCrypto.hostOf("https://www.github.com/login"), "github.com")
        XCTAssertEqual(VaultCrypto.hostOf("mail.google.com"), "mail.google.com")
        XCTAssertNil(VaultCrypto.hostOf("  "))
    }
}
