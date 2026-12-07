@testable import CodeyzerKasa
import Foundation
import XCTest

// WebCrypto'nun (Node, src/core/crypto/kem.ts'nin varsayılan arka ucu) ürettiği ML-KEM-1024 anahtarı ve ona kapsüllenen
// sır: iPhone'un yerel arka ucu (MlKem, CryptoKit) aynı tohumu açmalı. Ters yönü (CryptoKit'in anahtarını WebCrypto'nun
// açması) src/__tests__/core/kem.test.ts denetler: WebKit desteği gelince anahtar değişmeden WebCrypto'ya geçilir.
private let webCrypto = (
    seed: "94KkYD4ivfBfNS336Ms0OmKhzHL3uOsfybcCct1VqqCCr4MEu2aJaWpYX6PA8be10_NpUhg4T3Ay1ehUpUctuA",
    publicKey: "mLaeo8UFpuYOIDWmZrep32wHihV57vBBd_xnGKV3YANMpFcWCVF9afIoWZDIgEAfH5pTjspJtjK6YSlA_mVw5iVjlrjIm5yvxbR0p4hw90WD9jQ8BevFafoGaPdpc-csOlm4XlUDGdpczjILBKYw9WgFmZC-JWI8x1xEDFWFKOFAq2VWBcNlYNJ9jyEZrWYQwdNvWSIKUfa0v_pIOyrNfTFoUABY6dUCBYqJT0VjIla_Qdh2wMOx5KKxTqmz-7i-yhV6nvOt6eqb1ugDIkeyMXgqjJA997al2iVTjEt1xcV7UNQLXGa05IUp66w5KcAekTdmMvd9FBaYOTiCqJCbnvVOLXSJwkaRVwZRlfgX5kamX3g7o2VJL3oobPkNqAU22eQVDsEE3NqxCOqu-pRogQWXLSkS2ktZjrspD_KBI1i6afaW1yM3vbIUTqRGRgKMyHJKlUu9YDlnYdSy27lgXZu48Vh9bAWgsPZNEghxQ_snGxEbXWAHSDAjtbG9UWk86kOisIQSyxh8jVIyEgOYiupEztSkxGPEJQKXL-MfkYS_uBcQfDhLftDFVboyhOVkzCxUdMdLx-kUneweZWwJoHwoDXWAjIkqDVmLUUYD7OUaZWmUHzYtd-nPzJSm7vWQKUUSjMN2RMKY4fWIC4oMxtU_B1Rkp0Ys8AIPIyEV6uGwOXKy_LlIqxiOe3liC-Rx0IUFg_Z_a1gELgkqsEISmSFNZWpnGHt6KrZvt6V0CdCMAkBKjuBchroR-TC9knR1szIIm5oPolQBw0bIs8BaFzt6Oas0QkwX-vZw31xqCkxzDqSjyXaX9MVfiepzMNe_aKQ4qVwRYTJxwhWI-5LK1szLu_RxSXAch7gh33Q62iU932YHjlS_7dwcixUVBKalEVwIonueCRitNyatQEcFalnCzTA8HsitPeNURdUDIjHHh1NcfXoxXyiN4aWBpeSge4gJvCNFWbc0LkMh97pJooKkceJsmYA03maf5sqML0d115S0IEOAjmFnr3AYxkwVO3sVptAg5iPHtYkzHtO8xcEDKBY7X1oP1XI11LNN2OgTiDMNK6RKJtZ5SzdjXAuqA8ak0ClZKNBdfAEW6ttSBOymXIcegSjExbFj04UGBtqb3QOVroQyk2os3mhJ0sGjRtQDvWty57CAESAGVTPPzjFa7iyHKNHBc7Y5lxwU_7AREIZD6QGBW3m8dblLGLGECYvPPshclIt367sq8quRMXGdhZxQdDYkcEubILkpkPuHF1IJV_OHQFczjlm4WNZsCnClLkOdUoJN2Pxjo3WqGhU7sXOFuNVrDvKGN9mct1Brkns32veiSMVEOsqXeRl5oWSArdRiRokTzJjMhIgEt_RWXGSEDxCFhiHPTJeuyJc8T1SSE7kQ7AVxS1yAICMpUHnFvVhcwUGNRTp5YqM883nKdUSadge6UmgRLmK0EPNI1BE18qMZXXWxWWsUT3hKAAICvYZiqGmW2puvE0An69pWvvZ-ssPOZmqjMXRvbwbOcJQTkhtgTllp7iKUidoe_scoxnSl6fEHtLuIGnLD-fQU0PM78SWPrgE5ldJIFYGr5UMD_bWUdojDzpU-p7Oc11EgQ2aP-6S9cRpcnclIh8C8OTUuP0xr5ulCIPE5ONMzHYWsvlwpwgyuoOM9hnlYGUY1FaW1v0MUWDDIuOWqwkI6_RhFv6SY-4vNBFNB1Wh8tsGEn7KnlVY3zJtB7mLI5YwVI5lMzaSd-fQOCPjLvVibTQlsHGzPAGqdlZewODYGjEe0jFeMhpVXhIwOczxqhESvd7ioiJFr0XyV6tkYrPodJrGMO9sRhkBdlnwXY4fAXaulxxGSbBcTyLA_p1ydnAyenVMsTZkVGHlhjZWR-aW5PBFb6Yky_Ne6uiWJBNI3ExdevLtsjEMF9sGfe2Cgu9ZtZmeAOlkZTXcSLwMTR-p66wZKqgwaD6psBkKj_txuSryyQxfL6CYmCAJ9EvposSeF1qsLjnUA2Os3R0Od6kqqNPsJllKoIwisu4FZ9BmM-SqbeOljHPEm3HEYIdCty_BjSjlD5a34PDoYY4gvFNoj66tN5RrM88aeyymxIzA",
    ciphertext: "okAh7q9jkkfit6UwIxSBh_9vTJVJnfVxndwQtPdqT3jZrmXEHbLcG7SI8faDSgcMJV_xWIZbbvZeM5w2KGxubDtP0Wvi6NCLVIuCn3TuQqnpxbIdvk50eSq7Zgp25isSWJrXO8nMc3Liap0swGBz1vyV4eQXW1OolwtQZdIIqjbA1x83yZvxE0CBmMu783IVpBxceta3UzTqX7XNsA_AGtpVBkVBVLAj5ZiHtFq-qk1d7j63H3AFpp-a1C1MaGHSjmocAXW6x9Vnz7qWrARa_0W1Nuow8qcjn-L4UtDJMhy55b7KGDz_rdz6lefh50jalibBonqEm1ldfy_8Zl8o-tosDTvrBaChpaijuC8n_L2yP11m1sHPKEjtakheATO_K2UQ20fj7djjqF3pZDahbU3wwYeXkBMdVAi0L50uBDOO6-TDOZyeIneOjDli9uKCjUWW2qDnatLspn72K4dk-w8YZnk_Ko9cC6ObsRRD1JWFRQr9HzfzlBvaN7xDSRdQKJeCaDVUuCWdiH7VeBpen3gVuYw8rJo7VhSCudBcUA0KSHuVPkX_8YYUnxSKkCRHU6oD9WmCmQU9jLir3ViHkfIVLAUC5k27NVlCkofHY3Vrh6SAI6wRO71LFwD0QJPdcJ_AA93kC0d8yH1HS4PyIaZGI3pKcvUsNEZleHJOtL3mMn39ibLgT08GSalrW7Ad3rosJDXIEXBC6PKvBr3XXUjeKDArGvLLcZPcXY4pyeZtI210Mx2U9YhCnfNBaVZkb4DKTv4LPxwGbZhxqAB6Ke4gFeMIJbAZnvPAOCisWBSEuBtL2_4lVwZtqwsJ-5LS7QEzvB2mb-WCtCgdbKIthVxHEEfaQwHU_ZsI5IlSqbeu62Pq6FdkGGi_DcVdAExlQ5839YIaLoc5xlQ4hyjwlYrxdYX4JqeNEmQTuBRyoaaacivrvQ8fobJyOis0QgJMF20yEnmBqowOXYf7bIjLllOCkbf5FutH7jJZIFVJ381o63Yi65LEBgHuHGn2FhhEcNytPFXHplr7pKTp3ZVB1WRB5fCOHQwm0d1ouPl8eSOZD17mCfbm-o9Cd2bjh3050uTAKN8gpTJ8rbScPVpkiBolelSgaccszdn_6BI2_7s0OYfyXRPuC9vH5u3v7ZkLZC4BM5d60CnW401ogyPujE0Njvqyi-C6C745KK8tjDNiHx4MzpsQ5Vwe0hIHkP3rOtZkIF8ExHsI7a0eLWvO5PRe7NcI5Rho9unQNeVMV1hgnNXLzC-XgzqbibqjkT8WgZOSym8xxu1nFmIqxQmTiZXu7VVqC8bVL4A_Zbe5IYhoh8YSPlguS6ZGBrQCYSjhvds0BpCpozHHDFrZ-Au0o5xEKqrFP8Y2T6Wy0_oonctNDEY2gvJeqJdFk_-thQWNAe-lB9217jKannot471koMi4aOBQWbLqjoBmRLJi5V1Zz5oigBqBHtURdqYJZ8YqelF7eTsvSqB9QAsIfxRkBTdjqQQM9UUyVQiFjaAN_B5Qb1UOlfn4_7tHaXZHuEijOoHo_6Q0-szRJAhCn6o9Gn4XnpwMdnC5YfScJ-WVxQiLJ2i13FNdI4294lhyEaeT0QmZoBZ2e15B-SsVwP8VjCWMS2ntVJ5xWlADZ0i2bvUBdpXuQ5dNfJPrVz94q5oUCz65D3I46iLj7npGNUopAr6Hby8sXsQdt0sIihemzfJE87lcfVU30tmrN8FzBooBplwWlPbwNZfh8A_22RVwd5IYtq9xynCzU1NIwnAIStaobOMUghZh1ZOOKR7p7F_iO-ZaYmusSOOQBNFBtiTiV4bjsZJ-Bt26KP37p8_XrvhfNmAIDNlrdjHd4_SpnyqUrdzE15pFNJT8w4qbtKprxo62bU84YtKKkMvy1HL54YtkPogY6y6v5iUoaoMQLgIQCn8MLg09IHDD0I9dTwlxPjekLC_IevWtwqJA216U3AEWqm1_KVtDt59MlCYbWlOEqhvLeL_W5Zhb306-viB86fEgGXFMlQ30aOI1Xk9iTFKIff2fLjQyBChBXz4HVZ_T7PsUZwRyPl_ZWc_KM-1Qk-Hs4Bp_JkYJYK74lMgDKSI",
    sharedSecret: "6-IgNH4QQ2-k3JkBxhlyupFZBu3EyeTo9jgNHwkq9a4"
)

/// Algoritma adıyla çağrılır (QuantumAlgorithm).
private let kem = QuantumAlgorithm.mlKem1024.id

final class MlKemTests: XCTestCase {
    private func requireMlKem() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-KEM-1024'i macOS 26 / iOS 26 ister.") }
    }

    func testÜretilenAnahtarlaKapsüllenenSırAçılmalı() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let pair = try MlKem.generate(alg: kem)
        XCTAssertEqual(Base64URL.decode(pair.seed)?.count, 64)
        XCTAssertEqual(Base64URL.decode(pair.publicKey)?.count, 1568)
        let sealed = try MlKem.encapsulate(alg: kem, publicKey: pair.publicKey)
        XCTAssertEqual(Base64URL.decode(sealed.ciphertext)?.count, 1568)
        XCTAssertEqual(Base64URL.decode(sealed.sharedSecret)?.count, 32)
        XCTAssertEqual(try MlKem.decapsulate(alg: kem, seed: pair.seed, publicKey: pair.publicKey, ciphertext: sealed.ciphertext), sealed.sharedSecret)
    }

    func testWebCryptonunAnahtarıVeKapsülüAçılmalı() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let opened = try MlKem.decapsulate(alg: kem, seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: webCrypto.ciphertext)
        XCTAssertEqual(opened, webCrypto.sharedSecret)
        // CryptoKit WebCrypto'nun açık anahtarına da kapsüller, aynı tohumla açılır
        let sealed = try MlKem.encapsulate(alg: kem, publicKey: webCrypto.publicKey)
        XCTAssertEqual(try MlKem.decapsulate(alg: kem, seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: sealed.ciphertext), sealed.sharedSecret)
    }

    func testUyuşmayanÇiftReddedilmeli() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let other = try MlKem.generate(alg: kem)
        XCTAssertThrowsError(try MlKem.decapsulate(alg: kem, seed: webCrypto.seed, publicKey: other.publicKey, ciphertext: webCrypto.ciphertext))
    }

    func testYanlışBoyutReddedilmeli() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        let short = Base64URL.encode(Data(repeating: 1, count: 10))
        XCTAssertThrowsError(try MlKem.encapsulate(alg: kem, publicKey: short))
        XCTAssertThrowsError(try MlKem.encapsulate(alg: kem, publicKey: "base64url değil!"))
        XCTAssertThrowsError(try MlKem.decapsulate(alg: kem, seed: short, publicKey: webCrypto.publicKey, ciphertext: webCrypto.ciphertext))
        XCTAssertThrowsError(try MlKem.decapsulate(alg: kem, seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: short))
    }

    /// Yalnız tablodaki ve arka ucu olan ad: başka parametre kümesi, yazım farkı ya da imza algoritmasının adı reddedilir.
    func testBilinmeyenAlgoritmaReddedilmeli() throws {
        try requireMlKem()
        guard #available(macOS 26.0, iOS 26.0, *) else { return }
        XCTAssertTrue(MlKem.supports(kem))
        for alg in ["ML-KEM-768", "ml-kem-1024", "ML-DSA-87", "ZZ-TEST-KEM", ""] {
            XCTAssertFalse(MlKem.supports(alg), alg)
            XCTAssertThrowsError(try MlKem.generate(alg: alg), alg) { XCTAssertEqual($0 as? MlKem.Failure, .unsupported, alg) }
            XCTAssertThrowsError(try MlKem.encapsulate(alg: alg, publicKey: webCrypto.publicKey), alg) {
                XCTAssertEqual($0 as? MlKem.Failure, .unsupported, alg)
            }
            XCTAssertThrowsError(
                try MlKem.decapsulate(alg: alg, seed: webCrypto.seed, publicKey: webCrypto.publicKey, ciphertext: webCrypto.ciphertext), alg
            ) { XCTAssertEqual($0 as? MlKem.Failure, .unsupported, alg) }
        }
    }
}
