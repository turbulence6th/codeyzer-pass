@testable import CodeyzerKasa
import Foundation
import XCTest

/// Google Drive'ın bir saatlik erişim belirteci (inceleme bulgusu O5): uygulama, otomatik doldurma uzantısı ve arka plan
/// yenilemesi aynı belirteci kullanır, süresi dolana kadar yenisi istenmez. Depo (iPhone'da Anahtar Zinciri) bellekte.
final class ErisimBelirteciTests: XCTestCase {
    private var saklanan: AccessToken?
    private var istekler = 0
    private lazy var cache = AccessTokenCache(load: { self.saklanan }, save: { self.saklanan = $0 })
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    private func yenisi(_ value: String) -> () async throws -> AccessToken? {
        { self.istekler += 1; return AccessToken(value: value, expiresAt: self.t0.addingTimeInterval(3600)) }
    }

    func testBelirteçYoksaYenisiİstenipSaklanmalı() async throws {
        let token = try await cache.token(now: t0, refresh: yenisi("b1"))
        XCTAssertEqual(token?.value, "b1")
        XCTAssertEqual(saklanan?.value, "b1")
        XCTAssertEqual(istekler, 1)
    }

    func testSüresiDolmayanBelirteçYenidenKullanılmalı() async throws {
        saklanan = AccessToken(value: "b1", expiresAt: t0.addingTimeInterval(3600))
        let token = try await cache.token(now: t0.addingTimeInterval(1800), refresh: yenisi("b2"))
        XCTAssertEqual(token?.value, "b1")
        XCTAssertEqual(istekler, 0)
    }

    func testSüresiDolmakÜzereyseYenisiİstenmeli() async throws {
        // İstek yoldayken geçersizleşmesin: son dakikada kullanılmaz
        saklanan = AccessToken(value: "b1", expiresAt: t0.addingTimeInterval(59))
        let token = try await cache.token(now: t0, refresh: yenisi("b2"))
        XCTAssertEqual(token?.value, "b2")
        XCTAssertEqual(saklanan?.value, "b2")
        XCTAssertEqual(AccessTokenCache.margin, 60)
    }

    func testReddedilenBelirteçYerineYenisiİstenmeli() async throws {
        saklanan = AccessToken(value: "b1", expiresAt: t0.addingTimeInterval(3600))
        let yeni = try await cache.token(stale: "b1", now: t0, refresh: yenisi("b2"))
        XCTAssertEqual(yeni?.value, "b2")
        XCTAssertEqual(istekler, 1)
        // Başka bir süreç (uzantı, uygulama) yenisini çoktan aldıysa onun belirteci kullanılır
        let ikinci = try await cache.token(stale: "b1", now: t0, refresh: yenisi("b3"))
        XCTAssertEqual(ikinci?.value, "b2")
        XCTAssertEqual(istekler, 1)
    }

    func testBağlıDeğilseSaklananBelirteçSilinmeli() async throws {
        saklanan = AccessToken(value: "b1", expiresAt: t0.addingTimeInterval(10))
        let token = try await cache.token(now: t0) { nil }
        XCTAssertNil(token)
        XCTAssertNil(saklanan)
    }

    func testYenisiAlınamazsaHataÇıkmalı() async {
        struct AğYok: Error {}
        do {
            _ = try await cache.token(now: t0) { throw AğYok() }
            XCTFail("Hata bekleniyordu")
        } catch {
            XCTAssertTrue(error is AğYok)
        }
        XCTAssertNil(saklanan)
        // Geçici ağ hatası saklanan belirteci silmez
        saklanan = AccessToken(value: "b1", expiresAt: t0.addingTimeInterval(30))
        _ = try? await cache.token(now: t0) { throw AğYok() }
        XCTAssertEqual(saklanan?.value, "b1")
    }

    func testYeniGirişinBelirteciSaklananınYerineGeçmeli() async throws {
        // Başka bir Google hesabıyla yeniden bağlanıldı: önceki hesabın geçerli belirteci kullanılmamalı
        saklanan = AccessToken(value: "eski-hesap", expiresAt: t0.addingTimeInterval(3000))
        cache.store(AccessToken(value: "yeni-hesap", expiresAt: t0.addingTimeInterval(3600)))
        XCTAssertEqual(saklanan?.value, "yeni-hesap")
        let token = try await cache.token(now: t0, refresh: yenisi("b2"))
        XCTAssertEqual(token?.value, "yeni-hesap")
        XCTAssertEqual(istekler, 0)
    }

    func testBelirteçJSONOlarakSaklanabilmeli() throws {
        let token = AccessToken(value: "ya29.x", expiresAt: t0)
        XCTAssertEqual(try JSONDecoder().decode(AccessToken.self, from: JSONEncoder().encode(token)), token)
    }
}
