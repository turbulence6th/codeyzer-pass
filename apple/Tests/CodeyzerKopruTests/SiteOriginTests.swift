import CodeyzerKopru
import XCTest

/// Sitenin hesapları sorulurken Mac uygulamasına yalnız sayfanın kökeni gider (inceleme bulgusu C3).
final class SiteOriginTests: XCTestCase {
    func testUzunGirisAdresiKokeneIner() {
        // Microsoft, Okta, SAML girişleri: sorgu dizesi kolayca 2 KB'ı geçer, içinde belirteçler de olur
        let uzun = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=x&state=" + String(repeating: "a", count: 3000) + "#kod"
        XCTAssertEqual(SiteOrigin.of(uzun, isURL: true), "https://login.microsoftonline.com")
    }

    func testKapiKalirKullaniciBilgisiVeYolGider() {
        XCTAssertEqual(SiteOrigin.of("http://127.0.0.1:4400/giris?x=1", isURL: true), "http://127.0.0.1:4400")
        XCTAssertEqual(SiteOrigin.of("https://deniz:gizli@GitHub.com/login", isURL: true), "https://github.com")
        XCTAssertEqual(SiteOrigin.of("http://[::1]:8080/yol", isURL: true), "http://[::1]:8080")
    }

    func testSisteminVerdigiAlanAdiHttpsSayilir() {
        XCTAssertEqual(SiteOrigin.of("zoom.us", isURL: false), "https://zoom.us")
    }

    func testAdresOlmayanBosDoner() {
        XCTAssertEqual(SiteOrigin.of("adres değil", isURL: true), "")
        XCTAssertEqual(SiteOrigin.of("about:blank", isURL: true), "")
    }
}
