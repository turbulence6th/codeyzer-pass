@testable import CodeyzerKasa
import Foundation
import XCTest

/// iPhone otomatik doldurma uzantısının mektup çekimi (inceleme bulgusu O5): kaynak başına son başarılı bakış App Group'ta
/// durur, uzantı son dakikada bakılmış kaynağa yeniden bakmaz. Depo burada bellekte.
final class PostaKismaTests: XCTestCase {
    private var depo: [String: Double] = [:]
    private lazy var log = LetterFetchLog(read: { self.depo[$0] }, write: { self.depo[$0] = $1 })
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    func testHiçBakılmamışKaynaklarınHepsineBakılmalı() {
        XCTAssertEqual(log.due(at: t0), [.network, .icloud, .drive])
    }

    func testSonDakikadaBakılanKaynağaYenidenBakılmamalı() {
        log.succeeded(.network, at: t0)
        XCTAssertEqual(log.due(at: t0.addingTimeInterval(30)), [.icloud, .drive])
        log.succeeded(.drive, at: t0.addingTimeInterval(30))
        XCTAssertEqual(log.due(at: t0.addingTimeInterval(59)), [.icloud])
        // Bir dakika dolunca yeniden
        XCTAssertEqual(log.due(at: t0.addingTimeInterval(60)), [.network, .icloud])
        XCTAssertEqual(LetterFetchLog.interval, 60)
    }

    func testSaatGeriAlındıysaBakılmalı() {
        log.succeeded(.icloud, at: t0)
        XCTAssertEqual(log.due(at: t0.addingTimeInterval(-5)), [.network, .icloud, .drive])
    }

    func testBakışlarAyrıAnahtarlardaKalıcıOlmalı() {
        log.succeeded(.network, at: t0)
        log.succeeded(.icloud, at: t0)
        log.succeeded(.drive, at: t0)
        XCTAssertEqual(Set(depo.keys).count, 3)
        // Uygulama ile uzantı aynı depoyu okur: yeni bir kayıt nesnesi de aynı sonucu verir
        let other = LetterFetchLog(read: { self.depo[$0] }, write: { self.depo[$0] = $1 })
        XCTAssertEqual(other.due(at: t0.addingTimeInterval(10)), [])
    }
}
