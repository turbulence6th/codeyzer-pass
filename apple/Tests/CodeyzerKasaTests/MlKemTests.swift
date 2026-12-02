@testable import CodeyzerKasa
import Foundation
import XCTest

// WebCrypto'nun (Node, src/core/crypto/kem.ts'nin varsayılan arka ucu) ürettiği ML-KEM-768 anahtarı ve ona kapsüllenen
// sır: iPhone'un yerel arka ucu (MlKem, CryptoKit) aynı tohumu açmalı. Ters yönü (CryptoKit'in anahtarını WebCrypto'nun
// açması) src/__tests__/core/kem.test.ts denetler: WebKit desteği gelince anahtar değişmeden WebCrypto'ya geçilir.
private let webCrypto = (
    seed: "XNXHK8qwrjMmjRToAQyS1xNZNyLy6dl8XAfWujoBbS4FwPzZ9Sq5Mk__3EzkDoOBk8oFC9QC2823yMHrDwXqyw",
    publicKey: "iFWNVACV7HxDFrwsOGxQ9GRBkeesycquvKbFrFtN0Torm3R_OCmn_Up4d5LH8OVHSiVYKKpplkwkFhIXInWw8cqPmTUmctCvu0bG9OgrWJTNZwvC3SqTO5uYp8tpvGaIIvaTFAo3ZdSIQ-p6aUejC7kwXDbEg-w-w0quXEMnDpwAquLNaaiR5VNPV3VJaHtW5KevigAmnXuN6eAwD4yGBndAGqK5_HY9cCCebGObv1ulvdWWMZZG8jkfkLsNwKK8YrXF-BYYGfFWEAp5w9QlPbMnfZvC_DYAQuBO27GU33NyZbUdcXydQZfD9uGc1EW_AhUB5CIXBrrKLRI-8sqDVMusnpc_TdN-fkBVPVkWGVitSqk3oMMdaCAqyHBHksgSSDITD_d1CBCijxpTRZkYrBjJ3SeBA9NXnXvNXQIm8dRmQiNMVLO0hpxQIQaz6qiITsCwS2R90CE8JmDN6sy7Mss2jsV4HSJZeXRdZRM7v9ONIXPL_sqDfXDBDgavh0oJ7si0YMA4k9Zq9yFMmyWjW1zEA1AjQAsUMLoXgGQjIRGT-WsOJamMimtoRPu8s9JDlsZfCNkPDtIFFGXJTqU6LUtKsLsYxHmfCskfn3BQY2ObEYmVLmCqfhDPMjcjbQZTrYwK_bUvqsM6y4s7ovxt4-lyQPtFa1g73xRRQwEKT4EINEOkUdswn0RqA7tPktpnSGETBaSey2tBuSGIF5ZrI3Ui7VFT5sov9GsQJYeUdykFQ7qLCrNfryQSxsS260l29zMad2YvQMTID2N-XLqF7HUGqKND4iqqztwafeQ17vttGGU-6AKx00SyS1wqxBMftWhM27yh6wIbKRKRy0Ftcck-V_dyExNTvLeStCoVGWe9i3dETSZHyCUurvuCdksJ9iORzgMnMqPEXANXLHNNP3BwG3F6-JSOF9pa_SfGJeJ3fhsxHKnAKOF78XqnSfzFiaRCjeGKMDO9lHkyTTcsi9TEb5gn2JiyIFWuQ4RlsKSzmpi0jEqszryb1tJSenAukyESbqwFO7UI_2YfqQpZ_3iaZvlaCapsoYoIIwqEDWVVVEaljhkYDWu_9mAJMWlKLYJMOUY4m9jHMaHDNpYr7TtoeJMg-gpdGxGB7ICMsQJIM8E037qBhBEAYgTN_laer3JSSvsPhpqG8EeATzUQELkFcWMXxCsT6bef4bRD6Nk1kvVpB6mMu2RcLRdeQIaGsuwmbKJEJXE00MPKuKM3Vgt4h9mdpwCpubSWanQK_0sQeKg9w7C_abuY9vGRRrIfyBeyZsI05JYu5YZ2bMZPBNmC5OU-1nCMHkomONFWSvVJycC65VWJoOCsK4KDLlTI6UWVvKo0yRm6LOdTl0YmbphOP7iSoXOvVYiZW-RQibhkVPCkxoZWMMQt7IMQJ2Wze1BdqvU1w-Ey5oWrvwqRI1VQivkOmFuIa4wl9tNj_hwC8QBNWcNyqJi6wDhsfamHBGhcd1YkwRkyrJwTeep_HZGlfyCucUofCOuELrgH2auHI4wj7kVWk2BOeiPIXYiQHGy4T9JXNcOypsC8qlZAUdToIHEiz9URh0HHDIxRnIo",
    ciphertext: "XdfbV-3c-ScL7VkFyZzmVkgkEwNZurvxu0lNnCWQsB0E_ME1lXHb2-QLRZwO6xJTCDaEcDXvelZyED__FMk47P9rcrOgvx6lHLr39LRUatlGBqG_YC2PpsroTFqf3Xy1DIHyWbtsHuag0Rmv2k9XjsAaRON08s7rblRqv2GhltDNng2ZxyWM9LNNTVgdkcDE-mTL5GznJ_QAsCKvKOePoyOf0aVKG0LVZQOpQDx_tDk8bkhlk3dIJlmPLLSqAX8cRF0MmzODWZdP5JtYmYA_rvqhYijlepMZIYOq_A6n2J5ILJZCoKzpeblXGnPbeXMmDiJLTebPHtMnQYu-G0WVx5sg4GI7pnT3aV_8dVuifxR7Dr4yz6OCOm-VH3IhQzr0YfNr8zJbSRjSUPoGZCiz5blTecTKy4vP9ioh6XGYPhQt86raMVPEHRT8dCaAuI4mT_6SS-UMUG5BtA6dp3V5kWdrTcl1ogNbvbI45YchRdUBgW1Sb3QaewFh0LRIpCf0WDQH3wxxcJjcBQ1aDUvwSuo5JhTfRTuUIRyP37oQJ5XN5Re83ppAhMKkWhqHf69N6OzvhA--qkCYpZmPZehVniQrFW9BGa_BiaZK2Hi-FvzI4y0aDDM-Pbv-l7gx8_Ir1i1YyMUqHjS_u87gEcnz4mpm0yZQe0jeR2VVwqk7TtSL0PPPIn4mUHU2zSKe3td2C_M0g_1MQjZSdTqE4lBzAX94j0FRNKG8JY9A4pBi2dJIjzUioGy7HiFLlAEDYsZQZxsZyw_VOZ7nn6bIDNyUnq5LZL-yDOoq_7gQ_9Rv_fiID_R6XG5m2fzDt_kf2lqZtl2bbFbkypyCo9hd2VZmJcuLgA3FuRGzTTSDOn-jbcTmgURMF33fWhEyGGNlDCckFQILCdPuP_OKnCfEvKBHOId03t2fpDzF4rmmvOLmVD1PuZBq8d3oP1twBDaVeu7mplKIZ1YcJmaLyTGP-6D0-zQrAjwLLxF2dw_UEKFWryC7qrBE5ThLCmcDFQsGaI673SjSJyjW1AMTEZJnmUQbqEbsdVFVVI3GZqUbeWKrMvFisRjtM_Zv9zcMTIHp_C2kk51Lf-spOObXmEuYAIiiguOBJQyexl8sK84xeTqj7TslQpsQ-DgrB5KUNjipMG5mmcBGwav8nTJ3-godfodczT1AwMQ7XzVDzAgYv0guvQMjsprkgKMsqgh6P6p4Ft8FzbxdWml2WIII8JtwSmDaL70SpHzAPFUT4vSsOxoYK15aFMYVWQDF1MlVApwzpe1_qbDWpm0VM5zq2BMyqxmTZDQ_9_Z2dYnB5DBWAH_jOmghsPX4FuBn_cteoQFTbis9AE5tGuxmekSQ2SH4oXtIIHapaA7W50lnL9fYEM6yVVfALoYtz51tMFaTR6hfJtHsTj5HJZk8ziRP1ZWEWtCJo3pI7R_Xxz5jMO_j8WNZ6Jw",
    sharedSecret: "HMtOdlXhc815bEGEp2kEooRjNIBMJD1sGxbo5fWHgK8"
)

final class MlKemTests: XCTestCase {
    private func requireMlKem() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-KEM-768'i macOS 26 / iOS 26 ister.") }
    }

    func testÜretilenAnahtarlaKapsüllenenSırAçılmalı() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let pair = try MlKem.generate()
        XCTAssertEqual(Base64URL.decode(pair.seed)?.count, 64)
        XCTAssertEqual(Base64URL.decode(pair.publicKey)?.count, 1184)
        let sealed = try MlKem.encapsulate(publicKey: pair.publicKey)
        XCTAssertEqual(Base64URL.decode(sealed.ciphertext)?.count, 1088)
        XCTAssertEqual(Base64URL.decode(sealed.sharedSecret)?.count, 32)
        XCTAssertEqual(try MlKem.decapsulate(seed: pair.seed, publicKey: pair.publicKey, ciphertext: sealed.ciphertext), sealed.sharedSecret)
    }

    func testWebCryptonunAnahtarıVeKapsülüAçılmalı() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let opened = try MlKem.decapsulate(seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: webCrypto.ciphertext)
        XCTAssertEqual(opened, webCrypto.sharedSecret)
        // CryptoKit WebCrypto'nun açık anahtarına da kapsüller, aynı tohumla açılır
        let sealed = try MlKem.encapsulate(publicKey: webCrypto.publicKey)
        XCTAssertEqual(try MlKem.decapsulate(seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: sealed.ciphertext), sealed.sharedSecret)
    }

    func testUyuşmayanÇiftReddedilmeli() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let other = try MlKem.generate()
        XCTAssertThrowsError(try MlKem.decapsulate(seed: webCrypto.seed, publicKey: other.publicKey, ciphertext: webCrypto.ciphertext))
    }

    func testYanlışBoyutReddedilmeli() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let short = Base64URL.encode(Data(repeating: 1, count: 10))
        XCTAssertThrowsError(try MlKem.encapsulate(publicKey: short))
        XCTAssertThrowsError(try MlKem.encapsulate(publicKey: "base64url değil!"))
        XCTAssertThrowsError(try MlKem.decapsulate(seed: short, publicKey: webCrypto.publicKey, ciphertext: webCrypto.ciphertext))
        XCTAssertThrowsError(try MlKem.decapsulate(seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: short))
    }
}
