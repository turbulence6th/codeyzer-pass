@testable import CodeyzerKasa
import Foundation
import XCTest

// Uygulamanın gerçek çekirdeğiyle (src/core) üretilmiş sabit örnek: Mac'in iPhone'a mühürlediği bir mektup (iki kayıt
// ve bir silme işareti), Mac'in o dönemdeki keşif ilanı ve Mac'in iPhone'un "getir" isteğine verdiği posta cevabı.
// Anahtarlar yalnızca bu test içindir.
private let iphoneKeys = ##"{"v":1,"identity":{"v":1,"name":"iPhone","platform":"ios","ecdhPublicKey":"BFtxtefbyFrmcY9e16ftPKp3q02pJDpT-lcekLoJcBwJ35bMj96lDK3YS88LDAnIfMZNAgOalAShDXdkkc6hX7g","ecdhPrivateKey":{"key_ops":["deriveBits"],"ext":true,"kty":"EC","x":"W3G159vIWuZxj17Xp-08qnerTakkOlP6Vx6QuglwHAk","y":"35bMj96lDK3YS88LDAnIfMZNAgOalAShDXdkkc6hX7g","crv":"P-256","d":"TcyYEwber4ExKbwKAZcjMmXjaqMVd8F7R3w-OBjzUsM"},"signingPublicKey":"BKn4m6BrTbF5xhOMtuhV7Wq9Lwyz8KHafGMJvPB4rbt0XuyMGkWcFahKWhFwuiiucGW-zGwB7-ltfn3spa_pYNI","signingPrivateKey":{"key_ops":["sign"],"ext":true,"kty":"EC","x":"qfiboGtNsXnGE4y26FXtar0vDLPwodp8Ywm88Hitu3Q","y":"XuyMGkWcFahKWhFwuiiucGW-zGwB7-ltfn3spa_pYNI","crv":"P-256","d":"LSgCiGB1falhOPEPqRTtRvBKzRoVRyeZ2pv9p_UhK0o"}},"localKey":"Ei8ZFOuioqQ6u1x7He0t47LZA5ZO5IFVoK-NJWI2Q38"}"##
private let iphoneId = "meEZD-pUFQqeobrfYIl3VA"
private let secretsJson = ##"{"v":1,"self":"meEZD-pUFQqeobrfYIl3VA","peers":[{"info":{"deviceId":"hts0U771uyO07n30fh11dA","name":"MacBook","platform":"macos","ecdhPublicKey":"BJFMG0YkjrjGFS6VLWsrs9PcsYr_nVH8Rf5honyeKf-WfKasZkhZBE1s_7FHZIJzsKMAmmoiKKUGiFNJmQRXm5o","signingPublicKey":"BGrtjVewJWhjjvGaxeH8Ig5JDwHN-1FOMvoxI-Q5F4DMSCV8064UJsePcDgTkO5Uq1KH1kl6eocvTT8lNOnYZ4k"},"discovery":"nzRXK9fDaesE1V_9zKC09cOll-_Qlm5bizPEeVKcR7g","post":"lMM8wdm3E7DDf2ftsw8cC1xb_Bzpr8iKet-73AMinz8"}]}"##
private let macTxt: [String: String] = ["v": "1", "t0": "IcMWTjsRbKkzxtQnxoVnm8fz9V_gj0NmsIAFu3LuJFTM"]
private let epoch = 2850000
private let requestId = "AAECAwQFBgcICQoLDA0ODw"
private let replyFrame = ##"{"v": 1, "posta": "dT1Urx5LpTGMKnbNVJ3hKlzQ1V0bowBb-55Byu8b8rJIbVFeSxmL9K6GP7OdFtqpDZz1P77jbYfTccmMTJ1VQ0HhMvf1VBUpHEL0WlJeBJlRgCFgGSonlVQcAofiyH9SNbNUgko7VDC1nNAS1khxlv7YtOlykac2kTovcgKMgA4p9hgkoobv8skVTbBaAsx7BX2t9FAM44RIUKH2B6vngcHCDcT2x4-gU4GPC2BWy-AyYqkb8DvgEbf3bt3PIHJL5LW_7pUehUtMjjvDyRBiSlbHq19YbuwgguUlJyitE7CP47nia1us1cCeLihgjbu9vvxaynchCDt7x4GSdCX8k4sSt59syVF4Zvv1Kc7ekwfF3n7tccmHZpy4OSTpAb_crQu6ewdSI3Ix2Ne1TBPl53UHWecXwABw5T72xYxOOunhe0MBbZv13C3_cb62f0R8npKRBuH2_gWc4W3HKkfZG_MiQ9VrG5HH7os6ciw9YALO_ceGi-1Ez-Ipcy2wWkDXbM2kD6eLuxRbKVGDNfobIa8N-NbFZMXbIE1xJJ7G0FA2U7wogP-JJbk5FFAbwMvJOeMwqjszu-tOAk2SvOAZTUpeRgWQBYk74eOfR5tGoN4b6s2iYgvHx29fOayCQZuuWQoVlTFWBfrX-8hQUxbUFfYX4LrYhwiGb323yAMR2ss637wjuXtAY02vd8XNx99sIYmQ8W_-5KpF0efhu8rDt7f71mpfDK03FDQU0YcUYDuJTajyYDbS6DptOgvUclIV4fS2kUk33TXDQ0btJBB42cDYP7hakUzWj-nVeaXcwJzQbsVQLvqwcXsSnMJpE0s6eBuKtDTlDCdZxbPJ70k3JT2Sa5CFwkit2axWL75a7uR7Zd_J1g8PXF2TdeBSIBOGekzJXNicvzvjzvsZoKMlUMONL8gkR8d3HnFDCALLORQq-XrDHaRql4UD6N5YZyzYyBE21x98fjraJsIaq97Mk4GUvvYzWxUZCxSoUajNjcqO-pp5Tuq3h3AUEQXjG0l6kvGSL2yTOlY2YdHCd4RhMukQT9iwq_ZQx3ulEPACIBQcGHY-OB623V5W0cKeliRKmBr0p1JQyUmXiA3GtKrcn1Hpnguo9P4ty7v3vUMJC0d_i_haLpgYtiqjmq4DN7KIP5HOglxUC51aSxe3WD76ZF3jRIecSM3bY41iDV07PiFBItNFOq8PJmZWF58-UyLfK6nM2GzPkxtlBqEgBYpdeL47joLD1LqeYy0WwCTxEQFT_PVc6P1vi_1kvbCC1357F7lVNSh4Ghml_aV51SXV5XvOVkBkAE3vzWJz1_yEzcw-lFEF9WSY-4CS8rypmfxhZVz783_ogN46M8krk-uHZSpn5Ev4x6SsqhueD0CxoHflSedX4urG9ouln8wrFtN_deWoSvQ4mIhLyqkN8hrGJgVe7uSwAnYw1xVNF88__u9gTbYRRAxxygSRQ_7Qr-qDVXBBJ1k-c2BFz6DsbqGmZK_vyfi0HIsgSocW7n81KDZcF3mwVJCe8bH-TcZxaC2fJU5dY7M8Yf_7qBy3H4ff8MoAfWJw9U5YTsUeyIb9mP_DbnJzHV5-lfTY_S7lSaWHmz9xG5KHBV1b3gDU5dRY0GrU8JGpyR0467FfusjQ-tn5C9Na9g9Lo0LGW-FFtKAOCHFqIeLVKdJrzHf0awdQf62_mhpNvUCiZrGyLetk35tUfKvt7_XcZBLozwhkJRRPCz9w4HxClT7LBvQgm3Vs_YT984als95wBBk4BO6AifFjnrcimR3Yf_ylqPfN4B5jS48QIPdx364fnrDooF6bhvpTtqxM9zpyZM-bGPKJSla9fpjtGE3LMoJlF99iSiOAF1PDKsF4QROQUSpLbFxAYgFlNcjtPYhWr4vV3Zig8WHGuFNc9vM2ptfCk91-svplrwd74Oth2vOYJsNDh5inc35jOcZbYKZb7b_zZsbC-tLpm_CCCauxls_6yDNscVDSMiGV2GiUVIsGX-iF8EffZWXeOwt0Gdv6qpZGZKCSK_ZEo5n0KUhQJ3op0aNWFXGwSd_8gdEAsvgEnqvgwRUXb9Kdl2DAY8X5mQ59U2B2ceMM2OdQWvyGgvNsXw"}"##
private let letterJson = ##"{"v": 1, "epk": "BDDforIG-PLEbwcPUNH7rPJG6kIRk19YN9at-IFHosfQKDtfplkMk338jJtPcZiCPDEzZ6luglWeiIheX6Ktn2Y", "sid": "BbXKRcLynkTtfLbi-5bZn2j73Isp26_5IG3va8lwTGgEF_PFaKE06cD-7uwOATN3F9HsRNNQHBwZlolzhAvtl2whTqZcH39zBICg2l01HDqA-OC7X6O4RK8wM9Uxklxn7_wRZpOLtRkEsuaYbWChBnjqGmWfwW9Bc_i9mxVSZuxtB7tr1opuXI_WBEUqlzP-oL6G-W8GErMt1AL_YdpauIHowwJPwrNkq2SngZfZ6vd2rgfb2Z2h0Ut5nRm3ZydKLIvrUGH58oudktXlY6mRSjlXXFRl_fpyFB5MlcgptpHqlyubqQCDCTmoVfdXhFnA0DM3RtK2XzYbK21mdREO6oRx_VwzFjupipt6NT-WLt-r6eiBjb8lig3gm64XAYwfzfnwGxaC3uhx2T-s5EsseyqgE1RkSULrJ22bHA", "ct": "sgchFZO0UkvYQ-fwCSLOtJ0xaIKhsbFOWf4-ZKG2Gy5oTDpVVaTMOryOXPXGdfhUrlhzar58uEFMdUW4bYISoVc2RVWOvY6GH-SG_BamrUZHdVFbkdRo8RjQMTOAaQEBZm-iGYw54u90MHAgDN8g82ZPa9hMQnE9Q8LfEO42mqFVsPqQV1IvCngErmJd_pz8iX7hDgKk8jr-t0Tv3Z2UcSOd_xfTYNlEubk_kfsr3Aj9cw53JCGhofQx7MDcaJjMk_c1JyCH1u2pQKmbQjFknDmMD25EObWCAQqlbDt5jcbgcMNNZCx336vTcWAwlcJcm3h0iNJAkbm5cMxTxIEvjUFJAq66yHPHRYpznKv76ke98L9Th_z84ZR_34PjeQQihJH3wJAFtbNx41Rx_0lx3PYuhWvvk2cghqouyEIZf8Qs2n8sZEC9PIvYRn1CKIdlsQr0pHD6ZvYMBXAZIGZjx6J20ChU_87Ep8ks7AlDmAtqBjAKy_U6bR5RHuoPQDkjKQyC3J4Ej2xzpEO_tLUykVZ1SL7tduOj3MoeIpQ2dSr5fGYUoivZc96pPeokhhXDhBzEn8vuC50a9VwZ0KMrLm6NQ07m5wiG65ztPSX3PdbrXM-EDQIuQUcQt354Ju3PvKHWwTO6Z8w8JHvTuH08mhd53uUgEXw8RjF98ZyrazRoA1p0DIyS6oWY9IpMzmKTDTv7zeDw_8P-mdiJf5IQutmDMoUxZQ1qc0HJVeFyRm3zUYTTql7oqu8Rnv9Fa3bSztyAYbCLWSsQkmvARbx7RETfUutvW1DjiiN9IPdIr4Hh2K_WmKiBr5B04TeMU9djteucQT7sf2nEW2x0kjZJRF1AgfqqxZY3eBT2rRbyDDqke5cXWMfOsL_4SMdJfzcw8CXhvy5IO6JE61O_zbHJorSYp5ul4E8b35b98SGoycyMAj5xJvrcCw"}"##
private let deletedHlc = "001710000001000:000004:hts0U771uyO07n30fh11dA"

private func object(_ json: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(json.utf8))
}

final class PostaTests: XCTestCase {
    private let secrets = NetworkSecrets(json: secretsJson)!
    private var mac: DevicePublicInfo { secrets.peers[0].info }

    func testAğSırlarıOkunmalı() {
        XCTAssertEqual(secrets.selfId, iphoneId)
        XCTAssertEqual(secrets.peers.map(\.info.name), ["MacBook"])
        XCTAssertEqual(secrets.peers[0].post.count, 32)
        XCTAssertNil(NetworkSecrets(json: "{}"))
    }

    func testMacinİlanıKeşifEtiketindenTanınmalı() {
        let ms = Double(epoch) * Discovery.epochMilliseconds + 1000
        let now = Date(timeIntervalSince1970: ms / 1000)
        XCTAssertEqual(Discovery.identify(txt: macTxt, peers: secrets.peers, at: now)?.info.deviceId, mac.deviceId)
        // Komşu dönem kabul edilir, daha uzağı edilmez
        XCTAssertNotNil(Discovery.identify(txt: macTxt, peers: secrets.peers, at: now.addingTimeInterval(600)))
        XCTAssertNil(Discovery.identify(txt: macTxt, peers: secrets.peers, at: now.addingTimeInterval(1800)))
        XCTAssertNil(Discovery.identify(txt: ["v": "1", "t0": "AAAAAAAAAAA"], peers: secrets.peers, at: now))
    }

    func testPostaCevabıSadeceKendiİsteğineAçılmalı() throws {
        let reply = try PostFrame.openReply(key: secrets.peers[0].post, id: requestId, frame: object(replyFrame))
        XCTAssertEqual(reply["type"] as? String, "getir")
        XCTAssertEqual(reply["unlocked"] as? Bool, false)
        XCTAssertEqual((reply["letters"] as? [Any])?.count, 1)
        XCTAssertThrowsError(try PostFrame.openReply(key: secrets.peers[0].post, id: "BBECAwQFBgcICQoLDA0ODw", frame: object(replyFrame)))
        XCTAssertThrowsError(try PostFrame.openReply(key: Data(repeating: 1, count: 32), id: requestId, frame: object(replyFrame)))
    }

    func testİstekAynıAnahtarlaVeİstekBağlamıylaMühürlenmeli() throws {
        let request = try PostFrame.sealRequest(key: secrets.peers[0].post, from: iphoneId, request: ["type": "getir", "records": [["a", "b"]], "ops": [String](), "have": [String]()])
        let frame = object(request.body) as? [String: Any]
        XCTAssertEqual(frame?["v"] as? Int, 1)
        XCTAssertEqual(request.id.count, 22)
        // Cevap bağlamıyla açılamaz (istek ve cevap birbirine karışmaz)
        XCTAssertThrowsError(try PostFrame.openReply(key: secrets.peers[0].post, id: request.id, frame: frame))
    }

    /// Arka plan işi bir eşle konuşmayı bitirince gönderir: eşin kartındaki "Bağlı" hemen kalkar (POSTA_VE_BULUT.md 3.8 › Kart).
    /// İstek uygulamanınkiyle ve Android'inkiyle birebir aynı (test-verileri/posta/ayriliyorum.json).
    func testAyrılıyorumİsteğiUygulamanınkiyleAynı() throws {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/posta/ayriliyorum.json")
        let örnek = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dosya)) as? [String: Any])
        let istek = try XCTUnwrap(örnek["istek"] as? [String: Any])
        XCTAssertEqual(NSDictionary(dictionary: PostRequests.away), NSDictionary(dictionary: istek))
        // Mühürlenince de aynı istek gider (kimlik ve gönderen eklenir)
        let sealed = try PostFrame.sealRequest(key: secrets.peers[0].post, from: iphoneId, request: PostRequests.away)
        XCTAssertEqual(sealed.id.count, 22)
    }

    /// Arka plan işi ayrılıyorumu yalnız eş cevap verdiyse ve uygulama o an önde değilse gönderir (27 Aralık 2026 incelemesi,
    /// bulgu G; ortak örnek ayriliyorum.json › arkaPlanIsi).
    func testArkaPlanİşiAyrılıyorumuYalnızUygulamaÖndeDeğilkenGöndermeli() throws {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/posta/ayriliyorum.json")
        let örnek = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dosya)) as? [String: Any])
        let durumlar = try XCTUnwrap((örnek["arkaPlanIsi"] as? [String: Any])?["durumlar"] as? [[String: Bool]])
        for durum in durumlar {
            let farewell = PostRequests.farewell(answered: durum["cevapVerdi"] == true, foreground: durum["onde"] == true)
            XCTAssertEqual(farewell != nil, durum["gonderilir"] == true, "\(durum)")
            if let farewell { XCTAssertEqual(NSDictionary(dictionary: farewell), NSDictionary(dictionary: PostRequests.away)) }
        }
    }

    func testMektupAçılmalı_kayıtlarVeSilmeİşaretiOkunmalı() throws {
        let keys = try DeviceKeys(keysJson: iphoneKeys)
        XCTAssertEqual(keys.deviceId, iphoneId)
        let opened = try Envelope.open(object(letterJson), recipient: keys, trusted: [mac])
        XCTAssertEqual(opened.sender.deviceId, mac.deviceId)
        let records = try UpdateLetter.records(opened.plaintext)
        XCTAssertEqual(records.compactMap(\.entry?.title), ["GitHub", "İş Bankası"])
        XCTAssertEqual(records[0].entry?.username, "deniz@ornek.com")
        XCTAssertEqual(records[0].entry?.hasPassword, true)
        XCTAssertEqual(records[0].entry?.host, "github.com")
        XCTAssertEqual(records[1].entry?.host, "giris.isbank.com.tr")
        // Listede gizli alan yok; seçilen kayıt mektup yeniden açılarak alınır (kimlik ve damgayla)
        XCTAssertFalse(String(describing: records).contains("gh-gizli-1"))
        XCTAssertEqual(try UpdateLetter.credential(id: records[0].id, hlc: records[0].hlc, in: opened.plaintext)?.password, "gh-gizli-1")
        XCTAssertEqual(try UpdateLetter.credential(id: records[1].id, hlc: records[1].hlc, in: opened.plaintext)?.password, "İş-şifre \"tırnak\" \\ ğ")
        XCTAssertNil(try UpdateLetter.credential(id: records[0].id, hlc: records[0].hlc + "x", in: opened.plaintext))
        XCTAssertNil(try UpdateLetter.credential(id: records[2].id, hlc: records[2].hlc, in: opened.plaintext))
        XCTAssertEqual(records[2].id, "silinen-kayit")
        XCTAssertTrue(records[2].deleted)
        XCTAssertEqual(records[2].hlc, deletedHlc)
    }

    func testMektuptakiParolaYeniVeEskiAlanAdıylaOkunmalı() throws {
        let plaintext = Data(##"{"type":"update","records":[{"id":"a","hlc":"1","deleted":false,"payload":{"data":{"kullaniciAdi":"u","parola":"yeni"}}},{"id":"b","hlc":"2","deleted":false,"payload":{"data":{"kullaniciAdi":"u","sifre":"eski"}}}]}"##.utf8)

        let records = try UpdateLetter.records(plaintext)

        XCTAssertEqual(records.map { $0.entry?.hasPassword }, [true, true])
        XCTAssertEqual(try UpdateLetter.credential(id: "a", hlc: "1", in: plaintext)?.password, "yeni")
        XCTAssertEqual(try UpdateLetter.credential(id: "b", hlc: "2", in: plaintext)?.password, "eski")
    }

    func testGüvenilmeyenGöndericiVeKurcalananMektupReddedilmeli() throws {
        let keys = try DeviceKeys(keysJson: iphoneKeys)
        XCTAssertThrowsError(try Envelope.open(object(letterJson), recipient: keys, trusted: [])) { error in
            XCTAssertEqual(error as? PostaFailure, .untrusted)
        }
        var tampered = object(letterJson) as! [String: Any]
        var ct = Array((tampered["ct"] as! String))
        ct[ct.count / 2] = ct[ct.count / 2] == "A" ? "B" : "A"
        tampered["ct"] = String(ct)
        XCTAssertThrowsError(try Envelope.open(tampered, recipient: keys, trusted: [mac])) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable)
        }
    }

    func testSonYazanKazanmalı() throws {
        let keys = try DeviceKeys(keysJson: iphoneKeys)
        let records = try UpdateLetter.records(try Envelope.open(object(letterJson), recipient: keys, trusted: [mac]).plaintext)
        let github = records[0].entry!

        // Kasada yokken mektuptakiler eklenir
        XCTAssertEqual(Set(VaultMerge.merge(local: [], index: [:], letters: records).map(\.title)), ["GitHub", "İş Bankası"])
        // Kasadaki daha yeni sürüm ezilmez; mektuptaki silme kasadaki eski kaydı kaldırır
        let newer = VaultCrypto.entry(id: github.id, hlc: github.hlc + "z", username: "u", hasPassword: true, serviceName: "Yeni", url: nil, android: nil)
        let older = VaultCrypto.entry(id: "silinen-kayit", hlc: "0", username: "u", hasPassword: true, serviceName: "Eski", url: nil, android: nil)
        let merged = VaultMerge.merge(local: [newer, older], index: [github.id: newer.hlc, "silinen-kayit": "0"], letters: records)
        XCTAssertEqual(Set(merged.map(\.title)), ["Yeni", "İş Bankası"])
    }

    func testKanonikJsonUygulamadakiyleAynıOlmalı() {
        XCTAssertEqual(CanonicalJSON.string(["codeyzer-posta-v1", 1, "cevap", requestId]), "[\"codeyzer-posta-v1\",1,\"cevap\",\"AAECAwQFBgcICQoLDA0ODw\"]")
        XCTAssertEqual(CanonicalJSON.string(["b": 1, "a": [true, "ğ\"\n"]]), #"{"a":[true,"ğ\"\n"],"b":1}"#)
    }
}
