import CloudKit
import CodeyzerBulut
import XCTest

final class IcloudPostaTests: XCTestCase {
    /// Ayarlar › İzinler: iCloud'un kalıcı reddi koduyla taşınır. Depolama dolunca kayıt kayıt sonuçlanan gönderimde hata
    /// kaydın kendisinde ya da kısmi hatanın içinde gelir (gerçek Mac'te: "Error saving record … Quota exceeded").
    func testKotaVeHesapHatalarıTanınmalı_geçiciHatalarTanınmamalı() {
        let record = CKRecord.ID(recordName: "mektup")
        XCTAssertEqual(IcloudPosta.issue(of: CKError(.quotaExceeded)), "icloud-dolu")
        XCTAssertEqual(
            IcloudPosta.issue(of: CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.quotaExceeded)]])),
            "icloud-dolu"
        )
        XCTAssertEqual(IcloudPosta.issue(of: CKError(.notAuthenticated)), "icloud-hesap")
        XCTAssertNil(IcloudPosta.issue(of: CKError(.networkFailure)))
        XCTAssertNil(IcloudPosta.issue(of: CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound)]])))
        XCTAssertNil(IcloudPosta.issue(of: URLError(.notConnectedToInternet)))
    }

    /// Silinen bölge (inceleme bulgusu S20): toplu işlemin hatası kısmi hatadır; kullanıcı Ayarlar'dan iCloud verisini
    /// silince kod `userDeletedZone`'dur. İkisi de tanınmazsa bölge unutulmuyor, o eşe gönderim uygulama yeniden başlayana
    /// kadar başarısız oluyordu.
    func testSilinenBölgeKısmiHatadaVeKullanıcıSilinceDeTanınmalı() {
        let record = CKRecord.ID(recordName: "mektup")
        let other = CKRecord.ID(recordName: "öteki")
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.zoneNotFound)))
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.userDeletedZone)))
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound)]])))
        XCTAssertTrue(
            IcloudPosta.isMissingZone(
                CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.userDeletedZone), other: CKError(.zoneNotFound)]])
            )
        )
        XCTAssertFalse(
            IcloudPosta.isMissingZone(
                CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound), other: CKError(.quotaExceeded)]])
            )
        )
        XCTAssertFalse(IcloudPosta.isMissingZone(CKError(.networkFailure)))
        XCTAssertFalse(IcloudPosta.isMissingZone(URLError(.notConnectedToInternet)))
    }

    /// Bir bakışın sınırı (inceleme bulgusu H7): uygulamanın gelen kutusuyla aynı, 500 mektup ve 16 MB.
    func testBakışınSınırı_sayıVeToplamBoyut_ilkMektupHerZaman() {
        let mb = 1024 * 1024
        XCTAssertTrue(IcloudPosta.fits(letters: 0, bytes: 0, adding: 20 * mb))
        XCTAssertTrue(IcloudPosta.fits(letters: 2, bytes: 12 * mb, adding: 4 * mb))
        XCTAssertFalse(IcloudPosta.fits(letters: 2, bytes: 12 * mb, adding: 4 * mb + 1))
        XCTAssertTrue(IcloudPosta.fits(letters: 499, bytes: 0, adding: 1))
        XCTAssertFalse(IcloudPosta.fits(letters: 500, bytes: 0, adding: 1))
    }
}
