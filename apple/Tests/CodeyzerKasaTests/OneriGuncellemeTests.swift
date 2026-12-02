@testable import CodeyzerKasa
import XCTest

/// iPhone uzantısının hızlı yazma önerilerine mektupla gelen değişiklik (inceleme bulgusu O13): değişen kaydın eski önerisi
/// kalkıp yenisi yazılır, silinen kaydın önerisi kalkar.
final class OneriGuncellemeTests: XCTestCase {
    private static func hesap(_ id: String, kullanici: String = "deniz", parola: String = "gizli", otp: String? = nil, url: String) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "h", username: kullanici, hasPassword: !parola.isEmpty, hasOtp: otp != nil, serviceName: id, url: url, android: nil)
    }

    func testMektuplaGelenYeniDegisenVeSilinenKayitlar() {
        let github = Self.hesap("gh", url: "https://github.com")
        let gmail = Self.hesap("gm", url: "https://mail.google.com")
        let silinen = Self.hesap("eski", url: "https://eski.com")
        let yeni = Self.hesap("yeni", url: "https://yeni.com")
        // GitHub'ın kullanıcı adı değişti, Gmail'in yalnız parolası; eski silindi, yeni geldi
        let degisiklik = SuggestionUpdate.between(
            local: [github, gmail, silinen],
            merged: [Self.hesap("gh", kullanici: "deniz2", url: "https://github.com"), Self.hesap("gm", parola: "yeni", url: "https://mail.google.com"), yeni]
        )
        XCTAssertEqual(degisiklik.remove.map(\.id), ["gh", "eski"])
        // Kaldırılan, uygulamanın yazdığı eski öneri
        XCTAssertEqual(degisiklik.remove.first?.username, "deniz")
        XCTAssertEqual(degisiklik.add.map(\.id), ["gh", "yeni"])
        XCTAssertEqual(degisiklik.add.first?.username, "deniz2")
    }

    func testSiteKodVeParolaninVarligiOneriyiDegistirir() {
        let once = Self.hesap("gh", url: "https://github.com")
        let ayni = SuggestionUpdate.between(local: [once], merged: [once])
        XCTAssertTrue(ayni.remove.isEmpty && ayni.add.isEmpty)
        XCTAssertEqual(SuggestionUpdate.between(local: [once], merged: [Self.hesap("gh", url: "https://gitlab.com")]).add.map(\.id), ["gh"])
        XCTAssertEqual(SuggestionUpdate.between(local: [once], merged: [Self.hesap("gh", parola: "", url: "https://github.com")]).remove.map(\.id), ["gh"])
        let kodlu = Self.hesap("gh", otp: "otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP", url: "https://github.com")
        XCTAssertEqual(SuggestionUpdate.between(local: [once], merged: [kodlu]).add.map(\.id), ["gh"])
    }
}
