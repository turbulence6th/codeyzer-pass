@testable import CodeyzerKasa
import Foundation
import XCTest

// Uygulamanın gerçek çekirdeğiyle (src/core) üretilmiş sabit örnek: ML-KEM anahtarını duyurmuş Mac'in, ML-KEM anahtarını
// duyurmuş iPhone'a karma mühürle (ECDH P-256 ve ML-KEM-768) yazdığı mektup ve iPhone'un kasa anahtarıyla şifreli ML-KEM
// deposu (codeyzer.mlkem-anahtari). Anahtarlar yalnızca bu test içindir.
private let iphoneKeys = ##"{"v":1,"identity":{"v":1,"name":"iPhone","platform":"ios","ecdhPublicKey":"BHr_63QwdmIjNzwIDoDNtKhKdgblAFxtKJaoYpcQPjxWK4uaFB9fb-tgESJo4bdQBFZczqzG7BAYEh1Svr461kI","ecdhPrivateKey":{"key_ops":["deriveBits"],"ext":true,"kty":"EC","x":"ev_rdDB2YiM3PAgOgM20qEp2BuUAXG0olqhilxA-PFY","y":"K4uaFB9fb-tgESJo4bdQBFZczqzG7BAYEh1Svr461kI","crv":"P-256","d":"UPmLdVqEBM6FXWo8dxn9mA7yYhbUsrwaO5qI1wcNbEg"},"signingPublicKey":"BFOh5uj5dLEXYZX12kgSL_QS5XgfI3sKrkIiH5wg93T8Wq4B3opbiORFYMNAFU0GLxetFbzI805NdwZWk9VtxOc","signingPrivateKey":{"key_ops":["sign"],"ext":true,"kty":"EC","x":"U6Hm6Pl0sRdhlfXaSBIv9BLleB8jewquQiIfnCD3dPw","y":"Wq4B3opbiORFYMNAFU0GLxetFbzI805NdwZWk9VtxOc","crv":"P-256","d":"hpnJY-VfTSem_e1gwjnUep_iuPVumPWs9p9QRkD9Xy8"}},"localKey":"X-fXNMJqtv4SkmJPm-pn-P5gghZKlf-bDJBIijuRcOw"}"##
private let iphoneId = "aVjzvtoNFDiuyg-7Z1Ukkg"
private let kemJson = ##"{"v":1,"iv":"Bewq8l7ukTcpXsJD","ciphertext":"7TVL83n5Q_PvIc-LdJfzR0_RlggzdF6JHlPibaHJRzV_GCXEw0AHsqYGjlSqE8ayrJQvfD5AJx890WsUZGobu6UFMB1_0Mi4a-HZQiApnYVxXncY0E-rg9377uiByO_oRVmf1gHrsmiJERLys8JhZFBhGM5id-2VnrV_d2vGq8Ag5qF3GRQl1bfCXxrnZSuO4hSZKFfcnxPX0qPtTnwjCwLqKQwi_gZV2AbUAKPHsmoDgagvc2ELIGfpn0XyJt8LXToG7oIJs8EzPp_uHuKnHEL7HLbxnCNZ4bakRgA0j2Nw1a-4Wa3X3csitKLANHogBFRzxr8duE1tBMLdEcL7X1yjFb_tw8o00QY08IR9TTUn7BYVAIMSa5DzU-e-46kAh9uagg8ylOLxxfeV9nDC3OjoVekNWZOr4rDvAeWEJO342YWRLM3IyRzCxTrgeBESwGrdru2P-VBdM3aWT7XjZVfgfHap1k98KfoSjFyHOuvwRGlLGxNIkr9tQXZPELGjd963KL-agOxw-s2OJaWTG7kROnjMkZRufs5pppf4iZF-uMBXPV6Ur-8nnb_gFy6QoVZMsvC5Lg5fWVbREp_bgKHnSaXHFhNTPbqMgSKMtg_0o-OKAcGm8kohQW6QpMMCO0-xj0kIM2p7Nrc9DBUNed1wqc13yzXDSlJxstczkFTHlRK__E24vm3_32ar4Kq-02MJd2waV9gyOzmT2Ahtt2xy9XYFAtTxoRoa_K8ztoYGz50PUyDDhCZUoU2qdWTghviHtiwmhpi670bVWkB3W0oAJJuy6jsk_5_ApQX29KCA9-tVPIq2TvRgazT7SA5CsifMpkUqIkxO7DhlgwPpwYP9EInKGAqugoleCcryEYiSZ-LRfVhkN9IKKB_TS6xiuh_pVdNu3v_B4LjDbuE1Q3-Vhh1mBFTlGvdj8xegao7BvZ6Bgy6gqcntPx7oMnnYoPdbeSTNmZAtAJEviVHy8hrVLiX6c2HhawGcUyfK2vyHfVtCf-NnrrBjJLNrEHKgmJOY4muQ3q6JGxPmA3gCMAQ1ecsjvrTDozIUpojsFghGTH7CjZZz5WbC_mu674RJqf8flcJKamdT-_QF7nOThS3_xTWNAvOE5OaEVqtos2QNBYO8PY8RrJ0klsG3Ih5O4u3DpjjsNLuYGEwmh44Kf5iisfxg0jhSSRHY7gXv-Vwi3i3r_MzO54wQ8J-DKTyFdwTABPmaqfrg-moC7P2bCZjtVdRzLVh3wx9qaOAd7SK7rZljVi7n92wXEocGo5UV3ght4VHuyDL3Hc4R4kio_n1KBbCi7FgY2Nav1nte_AUQfVU-V24svjzrz1oeg9i_PCi8-QPkPq4a_z936FngPpBOjOSs1BIEhspxjHjSleu8sI3pDKM1gd8U7seFDVfe672FyS7y9f9VjBjwlwbmgh6ZJCVVo7O4yfhesnCYba-j859NWxlsz2B9ZCcwDzI_BXoktZ7EMZ1aY0TsnnCWUIUjsxm2Q7pnmYC_s8fByZiv8YRN4gUCqTsJ4OTVl-8b93MNmOAJr6DnLOQrNxNPoRYawLtH5gkETH9iOiUW5TyT2ndyV9O68Kc09ZukzdnPjPfyu43JGKDw5DBCIQeEWTyPVH6JuXcWfUjcRpLZgvLsds4cHytE46jlFvkB8rojeq-4NZjqZ7b4Vz-va3COD5xb32ECL2hA_o2oDa9bdMG_FJ0EPgwREUfJvv6SPUWgzGbtnX1JvQN1SOCiT3eJQzqjaUvOOC9Po3FX1F3Z9j8Y4Z83ehdjY3t__7dl9m_Y-zh_-kS6yaELeYJsA_QJWbjvSZrsLVpZhkyckwK90gv1KkvXxApPYiT1YnqzgbX5a71N8WmkNz3KPYoviI-x56a1lMLiezRynCM7AghKa9b-eo4auc_5zJXvTuOsUCtJc_Gj844DOl-BRH5NxnCDVAn-4x10rpNw9tnIsKiT1S4eG_7Y2N-e5hGE1GABlR_bmW8jreoq7mPRYjBXyGviFgK-FAA9UMOhP909t3209q41kcW7A4dwMvcunuT9DxJJsyyCYwIsExH04QBtqekS-7v9hVbUqSLdFpWatfv4jDXH6_mJ8TjsXzQvHObqLYeYYJapsAqza9LzOpg8RyWm5DXfl2UBSFoPYjQZEBIc44wQ_wX4xd8iDJ5w-m0ArEq0OYvgHAmrF0MoMz3ffFxFnW4W5I6GzOSp9-9BmvitQaoAy-LcECTO1uJrzC5pme8CSGfJWZ8XjTPh0u7768O4gqqf6ftAWHusD1x0N1LswVUs"}"##
private let macJson = ##"{"deviceId":"Re5GxUFeLsPfdTbwfpD5GQ","name":"MacBook","platform":"macos","ecdhPublicKey":"BJ2HUqf5X3THYULZYVf96eeqvaThXhgjVr5Jn_9uuiDr6_aPRL_NJHfzcEO9KL0po-Ibm-YvCnzYIlQp8qNweNk","signingPublicKey":"BPCDGusjLC956sudFW8qRX3urwpqV94VUt5b6BeKgHRsntJkSveDPHFLBRGOR1AWfHcHz0Ybg9FcvfFFmRwdjA4"}"##
private let letterJson = ##"{"v":1,"epk":"BLsP8zCFxSobv0tnASSM2YVvX4tCpaJFGnC1RWDzusJCESmU58EgzfH_O56a5VtKlmIdy11tifz67drziewpFtw","kct":"fOGcHBy_sAwOVyh-UksmmolXJ9ybbOb4E4DRgZBe_tU-qPfd9Bpm4WBGvxrLIEp5oxXYTg7CI9HiuC6UGR4n96hGdFLFkQQiCUEmWn4OAdpnF8HZ2PCSAXv450u_vh88NJ6yFllG5PoFpP4PiVKjftZ-2xnJZ-SlDZF1d0OnM11SP99X2ke7eBoaWtof-zGHn-eGQlRMr8mxUc2PbkCF8I3nypUCb7hDvi0PW_9tus-37im2wUoH6We1xP-G3h0XG_dvYm5eroF7f_q2g9-7jq8CvfCPx9RHCXYT9ZGGztZ70mI2HRKzIsJ_TBAQRMDaOs7xiwbVrOYwQJLkreEZoi6Lp1ACnx7NyOuagOWn0L_LrtPT-DLbk97yhpt_ijPvLAQg_7iAjBKg5fWflBMhQ_WpnuDuyIsLXpacIP8tMbW0slD0Mw2_QUp64gQlL8iUn2VKeJ8DgbEOEtuvOPSpDbDQQ1j3AT_VwipxcC4wa_DPT3Wd_6A_zCAPRz8xbiIL5cawHQtA2wKksOhzg4OPQMk4eJbVcYmVbIiex78haXswScOEDCrmqXfVvndpvGVMFx2WO7pXi-pLgjPp5wwyBLfZVxHfGg_IaY0YWA6ehdwvIWqpx-UKPXK19E7CuGCzuDH3B3zU1SkIGwnV86AOy9sbwtkswnixWCVXvEmEmelhh3j6v4cJ8rnDWBatpO22TLjSpld7ApbWVSe4miJTsfn_nXQob0P71vdlXN3oHP4RPh9PJtjigtov73jRaETVimCos6_hQeHM33YZC4tMSORQmvKyFPQsjwy2eSjWHHolMddGtdk3Ran9kkFz7Evgvj06NoH8pi7ZaLLkYN_u-gKMMoBkMjJ1bd4l4f-FLa9YfHL6pSnUlJuHgjn_T1aHUxzw31saStzaBjUFGXAp5acR-3iLmeZuPWJouPtaBhPCEhHTgykkvs_6O9OklADzOK3_8hpzBQ8hEPBLvQ5zBW8wmx-t0tQufJxC4sitFsNsxNiR7ZWlxg9y3uB-VN5VQx7BPBJeDq-tIxyv09CZfuo2hrvxibP7LiLebRe5-exVcegBGd6qDvod3wv-2crkTY1cJJ9-LlG1AipZ-ykhLY-4LN4aGumPkrJ5DVSgfQ_I3RFJk8d_WN5smgXWUlGFyAf-s8DnsmoxQ-C-ufb0JYqHsQUb1M48ZfzO3-0JLmgR1Yn9u8xNagtj_Y1rtF8octgqGzzdeCRLB2f4u0XARymuJIkOq7bn-g0iFaoX9-xeoq5R6iwQvmmkT5NPOPA2mSEpxY8IzkfIQPxCX54O_UBsOITHnWLC3mshSCy6oyuqx0cwOWECcKpTZhQzjU3913SJXaYbSpHAi9oTZyz3rhPUYABbsDCxhzIxDrHoW15_J9O1MURuJ_5OwfKc-qfYoQqc2j1yhEZoHMyNut568ueaqaXrYKquYU46ducvfVI","sid":"Ws9oZU6uEgjgy1FYTsab2li88EM0sqR-AiQBCfE7Yr5n0GXW4oJVIDE6kyfXf2qZp8_GUXBM2d2pgJ6g37FE6soyIU0gRTo202fT8dVou9bgUpt0d6dl-Q2C_hs7A9-bRhAwesLhe_-zQ90kFI5xzqAtJhcQFN804CwDCmN0fYU9fekm3oM4KidZRNbNeykqYBBXqIKWgpcvgcA692hxi2nnusQWKAYpL-KBDu2q_D5r4FPT4WMJvrodz-5DxJxXwZyFZNF7SfxFmoNUfGoEcrSCii9ptix5A4zGhuOkyqtO6PmrrOGjKVW8hZdg8rEOGdDBGYgwledQUuJoI3FGxfHPx0dyk-N8dbx9HAQmfAj38TWyxEG-HMmoWEe_8RTbUERacJDQ9mjfA31AaoD0ned1uXZefdq-5bk9TQ","ct":"AIRiaocDygmDR4SRH8Zr2tK8muuHDTG2pJWtKdvE4gWPTQ76VsrqNUdLe47Qu5oZAyUXT3RMrNkpvL9WqiazEO0jm8_3luMiwcd5w2qE9wDfghw-Y4eW_YtkQIblckuQT9bvmrWbX_13bitORRoxiDx5BRFr-MZ6S9KKci9kfXuEdEImdCay0iGv0164hSmf3ANIvwJ2iFWhiAqs-JeSC0jmVMYfw_i_-MHUI55PSdAHJfezfGPFL4C94bOMKjMZxybOvixDiWmwRxOu6jDbMoBnX4aB25DEySls3R5thy898M45XjSFbEKtlef4ZO6PSc4-XsIPENCHtJLkYHKTGna5vt79swgCrc9k3660YBIm9XxTnRdbh8IwJRmqXh5pDl8lJNqdxO_ve-oQdsm2I2h8QMr684NHA3pxTrHqD5mUNbkvgM0"}"##
private let recordHlc = "001790000000000:000001:Re5GxUFeLsPfdTbwfpD5GQ"

private func object(_ json: String) -> Any? {
    try? JSONSerialization.jsonObject(with: Data(json.utf8))
}

final class KarmaMuhurTests: XCTestCase {
    private var mac: DevicePublicInfo { DevicePublicInfo(json: object(macJson))! }

    private func requireMlKem() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-KEM-768'i macOS 26 / iOS 26 ister.") }
    }

    func testKarmaMühürlüMektupML_KEMAnahtarıylaAçılmalı() throws {
        try requireMlKem()
        let keys = try DeviceKeys(keysJson: iphoneKeys, kemJson: kemJson)
        XCTAssertEqual(keys.deviceId, iphoneId)
        XCTAssertNotNil(keys.kem)
        XCTAssertNotNil((object(letterJson) as? [String: Any])?["kct"])

        let opened = try Envelope.open(object(letterJson), recipient: keys, trusted: [mac])
        let records = try UpdateLetter.records(opened.plaintext)

        XCTAssertEqual(opened.sender.deviceId, mac.deviceId)
        XCTAssertEqual(records.map(\.id), ["kuantum-kaydi"])
        XCTAssertEqual(records[0].hlc, recordHlc)
        XCTAssertEqual(records[0].entry?.username, "deniz@ornek.com")
        XCTAssertEqual(records[0].entry?.host, "github.com")
        XCTAssertEqual(try UpdateLetter.credential(id: "kuantum-kaydi", hlc: recordHlc, in: opened.plaintext)?.password, "kuantum-gizli-1")
    }

    func testML_KEMAnahtarıOlmadanKarmaMühürAçılmamalı_ECDHYetmez() throws {
        try requireMlKem()
        let ecdhOnly = try DeviceKeys(keysJson: iphoneKeys)
        XCTAssertNil(ecdhOnly.kem)
        XCTAssertThrowsError(try Envelope.open(object(letterJson), recipient: ecdhOnly, trusted: [mac])) { error in
            XCTAssertEqual(error as? PostaFailure, .unreadable)
        }
        // Başka bir adla şifrelenmiş ya da bozuk depo anahtar sayılmaz
        var blob = object(kemJson) as! [String: Any]
        blob["ciphertext"] = String((blob["ciphertext"] as! String).dropFirst(4))
        let corrupt = String(decoding: try JSONSerialization.data(withJSONObject: blob), as: UTF8.self)
        XCTAssertNil(try DeviceKeys(keysJson: iphoneKeys, kemJson: corrupt).kem)
    }

    func testKurcalananKarmaMühürReddedilmeli() throws {
        try requireMlKem()
        let keys = try DeviceKeys(keysJson: iphoneKeys, kemJson: kemJson)
        let original = object(letterJson) as! [String: Any]
        var tampered = original
        var kct = Array(original["kct"] as! String)
        kct[kct.count / 2] = kct[kct.count / 2] == "A" ? "B" : "A"
        tampered["kct"] = String(kct)
        var stripped = original
        stripped.removeValue(forKey: "kct")

        for envelope in [tampered, stripped] {
            XCTAssertThrowsError(try Envelope.open(envelope, recipient: keys, trusted: [mac])) { error in
                XCTAssertEqual(error as? PostaFailure, .unreadable)
            }
        }
        XCTAssertThrowsError(try Envelope.open(original, recipient: keys, trusted: [])) { error in
            XCTAssertEqual(error as? PostaFailure, .untrusted)
        }
    }
}
