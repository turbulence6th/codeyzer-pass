@testable import CodeyzerKasa
import Foundation
import XCTest

/// Kasa sırrının doğrulamaya bağlanması (inceleme bulgusu G4). Anahtar zinciri burada bellekte; korumaya almanın her
/// yazması ayrı ayrı yarıda kesilir ve sırrın her durumda okunabildiği, sonraki açılışın işi bitirdiği denetlenir.
final class SirKorumasiTests: XCTestCase {
    /// Yazmanın yarıda kalışı: işlem hata verir ve süreç sürer, ya da süreç işlemden önce veya sonra ölür.
    private enum Kesinti: CaseIterable { case hata, öncesindeÖlüm, sonrasındaÖlüm }

    private struct Hata: Error {}

    /// Bellekteki anahtar zinciri.
    private final class Bellek: SecretItems {
        var items: [String: SecretItem] = [:]
        /// n. yazma (ekleme ya da silme) yarıda kalır.
        var kesinti: (sıra: Int, tür: Kesinti)?
        /// Bu öğenin okunması reddedilir (Face ID iptal).
        var reddedilen: String?
        private(set) var okunanlar: [String] = []
        private(set) var yazma = 0
        private var öldü = false

        /// Süreç yeniden başlar: öğeler durur, kesinti kalkar.
        func yenidenBaşla() {
            öldü = false
            kesinti = nil
            yazma = 0
        }

        private func yaz(_ etki: () throws -> Void) throws {
            guard !öldü else { throw Hata() }
            yazma += 1
            guard let kesinti, kesinti.sıra == yazma else { return try etki() }
            switch kesinti.tür {
            case .hata:
                throw Hata()
            case .öncesindeÖlüm:
                öldü = true
                throw Hata()
            case .sonrasındaÖlüm:
                try etki()
                öldü = true
                throw Hata()
            }
        }

        func read(_ account: String) throws -> SecretItem? {
            guard !öldü, reddedilen != account else { throw Hata() }
            okunanlar.append(account)
            return items[account]
        }

        func addProtected(_ account: String, value: String) throws {
            try yaz {
                // Anahtar zinciri aynı adda ikinci öğeyi kabul etmez (errSecDuplicateItem)
                guard items[account] == nil else { throw Hata() }
                items[account] = SecretItem(value: value, protected: true)
            }
        }

        func delete(_ account: String) throws {
            try yaz { items[account] = nil }
        }
    }

    private let account = "codeyzer.anahtarlar"
    private var copy: String { SecretProtection.copyAccount(of: account) }

    /// Kilit ekranı yokken kurulmuş kasa: öğe doğrulamasız.
    private func açıkKasa(_ value: String = "anahtarlar") -> Bellek {
        let bellek = Bellek()
        bellek.items[account] = SecretItem(value: value, protected: false)
        return bellek
    }

    /// Uygulamanın kilit açışı: okur, gerekiyorsa korumaya alır (hatası kilidi açmayı bozmaz).
    private func unlock(_ bellek: Bellek, passcodeSet: Bool = true) throws -> String? {
        guard let item = try SecretProtection.load(account, from: bellek) else { return nil }
        if SecretProtection.needsProtection(item, passcodeSet: passcodeSet) {
            try? SecretProtection.protect(account, value: item.value, in: bellek)
        }
        return item.value
    }

    /// Sır doğrulamaya bağlı. Kopya ancak son silme yarıda kalırsa durur: o da aynı sır, aynı korumayla.
    private func assertKorumalı(_ bellek: Bellek, _ durum: String, file: StaticString = #filePath, line: UInt = #line) {
        let korumalı = SecretItem(value: "anahtarlar", protected: true)
        XCTAssertEqual(bellek.items[account], korumalı, durum, file: file, line: line)
        if let kopya = bellek.items[copy] { XCTAssertEqual(kopya, korumalı, durum, file: file, line: line) }
        XCTAssertEqual(Set(bellek.items.keys).subtracting([account, copy]), [], durum, file: file, line: line)
    }

    func testParolaSonradanKurulunca_ilkKilitAçılışındaÖğeDoğrulamayaBağlanmalı() throws {
        let bellek = açıkKasa()

        XCTAssertEqual(try unlock(bellek), "anahtarlar")

        XCTAssertEqual(bellek.items, [account: SecretItem(value: "anahtarlar", protected: true)])
    }

    func testCihazdaParolaYokkenVeÖğeZatenKorumalıykenDokunulmamalı() throws {
        let açık = SecretItem(value: "x", protected: false)
        let korumalı = SecretItem(value: "x", protected: true)
        XCTAssertTrue(SecretProtection.needsProtection(açık, passcodeSet: true))
        XCTAssertFalse(SecretProtection.needsProtection(açık, passcodeSet: false))
        XCTAssertFalse(SecretProtection.needsProtection(korumalı, passcodeSet: true))
        XCTAssertFalse(SecretProtection.needsProtection(korumalı, passcodeSet: false))

        let parolasız = açıkKasa()
        XCTAssertEqual(try unlock(parolasız, passcodeSet: false), "anahtarlar")
        XCTAssertEqual(parolasız.items, [account: SecretItem(value: "anahtarlar", protected: false)])
        XCTAssertEqual(parolasız.yazma, 0)

        let korunan = Bellek()
        korunan.items[account] = SecretItem(value: "anahtarlar", protected: true)
        XCTAssertEqual(try unlock(korunan), "anahtarlar")
        XCTAssertEqual(korunan.yazma, 0)
        XCTAssertEqual(korunan.okunanlar, [account])
    }

    func testKorumayaAlmaHangiYazmadaYarıdaKalırsaKalsın_sırOkunmalı_sonrakiAçılışİşiBitirmeli() throws {
        for tür in Kesinti.allCases {
            for sıra in 1...6 {
                let durum = "\(tür), \(sıra). yazma"
                let bellek = açıkKasa()
                bellek.kesinti = (sıra, tür)
                XCTAssertEqual(try unlock(bellek), "anahtarlar", "\(durum): bu açılış")

                bellek.yenidenBaşla()
                XCTAssertEqual(try unlock(bellek), "anahtarlar", "\(durum): sonraki açılış")
                assertKorumalı(bellek, durum)
            }
        }
    }

    func testSonrakiAçılışDaYarıdaKalsa_sırOkunmalı_birSonrakiİşiBitirmeli() throws {
        for tür in Kesinti.allCases {
            for ilk in 1...5 {
                for ikinci in 1...3 {
                    let durum = "\(tür), önce \(ilk). sonra \(ikinci). yazma"
                    let bellek = açıkKasa()
                    bellek.kesinti = (ilk, tür)
                    XCTAssertEqual(try unlock(bellek), "anahtarlar", durum)

                    bellek.yenidenBaşla()
                    bellek.kesinti = (ikinci, tür)
                    XCTAssertEqual(try unlock(bellek), "anahtarlar", durum)

                    bellek.yenidenBaşla()
                    XCTAssertEqual(try unlock(bellek), "anahtarlar", durum)
                    assertKorumalı(bellek, durum)
                }
            }
        }
    }

    func testAsılÖğeYoksaYarıdaKalanKopyadanOkunmalı_asılÖğeYerineKonmalı() throws {
        let bellek = Bellek()
        bellek.items[copy] = SecretItem(value: "anahtarlar", protected: true)

        let item = try SecretProtection.load(account, from: bellek)

        XCTAssertEqual(item, SecretItem(value: "anahtarlar", protected: true))
        XCTAssertEqual(bellek.items, [account: SecretItem(value: "anahtarlar", protected: true)])
    }

    func testAsılÖğeVarkenEskiKopyaOkunmamalı_korumayaAlırkenSilinmeli() throws {
        let bellek = açıkKasa("yeni")
        bellek.items[copy] = SecretItem(value: "eski", protected: true)

        XCTAssertEqual(try unlock(bellek), "yeni")

        XCTAssertEqual(bellek.okunanlar, [account])
        XCTAssertEqual(bellek.items, [account: SecretItem(value: "yeni", protected: true)])
    }

    func testOkumaReddedilirseKopyayaBakılmamalı_hiçbiriYoksaBoş() throws {
        let bellek = açıkKasa()
        bellek.items[copy] = SecretItem(value: "anahtarlar", protected: true)
        bellek.reddedilen = account

        XCTAssertThrowsError(try SecretProtection.load(account, from: bellek))
        XCTAssertEqual(bellek.okunanlar, [])
        XCTAssertNil(try SecretProtection.load(account, from: Bellek()))
    }

    func testKasaSilinirkenKopyaDaSilinmeli() throws {
        let bellek = açıkKasa()
        bellek.items[copy] = SecretItem(value: "anahtarlar", protected: true)

        try SecretProtection.remove(account, from: bellek)

        XCTAssertEqual(bellek.items, [:])
    }
}
