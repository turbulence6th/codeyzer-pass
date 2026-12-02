@testable import CodeyzerKasa
import XCTest

/// iPhone otomatik doldurma listesine girecek hesaplar (inceleme bulgusu O13): parola isteğinde parolasız kayıt yok.
final class ListeIcerigiTests: XCTestCase {
    private static let kod = "otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP&issuer=Ornek"

    private static func hesap(_ id: String, kullanici: String = "deniz", parola: String = "", otp: String? = nil) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "h", username: kullanici, hasPassword: !parola.isEmpty, hasOtp: otp != nil, serviceName: id, url: "https://\(id).com", android: nil)
    }

    func testParolaIstegindeYalnizParolasiOlanlarKodIstegindeKoduOlanlar() {
        let hepsi = [
            Self.hesap("parolali", parola: "gizli"),
            Self.hesap("kod", otp: Self.kod),
            Self.hesap("kullanici"),
            Self.hesap("bozuk", otp: "otpauth://bozuk"),
        ]
        // Yalnız kodu ya da kullanıcı adı olan kayıt seçilince boş parola dolardı
        XCTAssertEqual(AutofillListContent.usable(hepsi, for: .password).map(\.id), ["parolali"])
        // Liste kod anahtarını tutmaz: kodu okunamayan kayıt da görünür, seçilince "kodu okunamadı" denir
        XCTAssertEqual(AutofillListContent.usable(hepsi, for: .code).map(\.id), ["kod", "bozuk"])
        // Metin eklemede yazılacak bir şeyi olan her kayıt
        XCTAssertEqual(AutofillListContent.usable(hepsi, for: .text).map(\.id), ["parolali", "kod", "kullanici", "bozuk"])
        XCTAssertEqual(AutofillListContent.usable([Self.hesap("bos", kullanici: "")], for: .text).map(\.id), [])
    }
}
