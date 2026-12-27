@testable import CodeyzerKasa
import Foundation
import XCTest

// Önceki sürümlerin donmuş örnekleri (test-verileri/onceki-surumler/<tarih>/; TEST_STRATEJISI.md 9.5): bir sürümün diske
// yazdıkları ve gönderdiği mektuplar. Uygulama sürümü üretir (src/__tests__/app/oncekiSurumler.test.ts); iPhone'un otomatik
// doldurma uzantısı kasayı doğrudan okuduğu için her klasörde iPhone'un dökümünü uzantının yoluyla okuruz: kasa anahtarları
// (`anahtarlar`), KEM deposu (`kem-anahtarlari`), ağ sırları (`ag-sirlari`), kayıtlar (`kayitlar`); ve iPhone'a gelen her
// dondurulmuş mektubu açarız. Dökümde anahtarların öneki test platformununki (`test.`), uygulamada `codeyzer.`.

private let kök = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("test-verileri/onceki-surumler")

private func jsonOku(_ dosya: URL) throws -> [String: Any] {
    try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dosya)) as? [String: Any], dosya.path)
}

final class OncekiSurumlerTests: XCTestCase {
    private struct Örnek {
        let klasör: URL
        let ad: String
        let manifest: [String: Any]
        /// Manifest'teki iPhone (platform ios) ve onun dökümü.
        let iphone: String
        let depo: [String: String]
        let sırlar: [String: String]

        func cihazId(_ ad: String) -> String? {
            ((manifest["cihazlar"] as? [String: Any])?[ad] as? [String: Any])?["deviceId"] as? String
        }

        var kayıtlar: [[String: String]] { (manifest["kayitlar"] as? [[String: String]]) ?? [] }
        var keysJson: String { sırlar["test.anahtarlar"] ?? "" }
        var recordsJson: String? { depo["test.kayitlar"] }
    }

    /// Klasörler örneklerin parçasıdır: hiç yoksa ya da okunamazsa test düşer.
    private func örnekler() throws -> [Örnek] {
        let klasörler = try FileManager.default.contentsOfDirectory(at: kök, includingPropertiesForKeys: nil)
            .filter { FileManager.default.fileExists(atPath: $0.appendingPathComponent("manifest.json").path) }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        XCTAssertFalse(klasörler.isEmpty)
        return try klasörler.map { klasör in
            let manifest = try jsonOku(klasör.appendingPathComponent("manifest.json"))
            let cihazlar = try XCTUnwrap(manifest["cihazlar"] as? [String: [String: Any]])
            let (ad, bilgi) = try XCTUnwrap(cihazlar.first { $0.value["platform"] as? String == "ios" }, klasör.lastPathComponent)
            let döküm = try jsonOku(klasör.appendingPathComponent(try XCTUnwrap(bilgi["dosya"] as? String)))
            return Örnek(
                klasör: klasör, ad: klasör.lastPathComponent, manifest: manifest, iphone: ad,
                depo: try XCTUnwrap(döküm["depo"] as? [String: String]), sırlar: try XCTUnwrap(döküm["sirlar"] as? [String: String])
            )
        }
    }

    private func requireMlKem() throws {
        guard #available(macOS 26.0, iOS 26.0, *) else { throw XCTSkip("CryptoKit'in ML-KEM-1024'ü ve ML-DSA-87'si macOS 26 / iOS 26 ister.") }
    }

    /// Uzantının listesi kayıtların özetinden; seçilen hesabın parolası ve kodu yalnız o kayıttan.
    func testKayıtlarOkunmalı() throws {
        for örnek in try örnekler() {
            let liste = try VaultCrypto.entries(keysJson: örnek.keysJson, recordsJson: örnek.recordsJson)
            XCTAssertEqual(liste.map(\.title).sorted(), örnek.kayıtlar.compactMap { $0["servis"] }.sorted(), örnek.ad)
            for beklenen in örnek.kayıtlar {
                let entry = try XCTUnwrap(liste.first { $0.title == beklenen["servis"] }, örnek.ad)
                XCTAssertEqual(entry.username, beklenen["kullaniciAdi"], örnek.ad)
                XCTAssertEqual(entry.host, beklenen["url"], örnek.ad)
                XCTAssertTrue(entry.hasPassword, örnek.ad)
                XCTAssertEqual(entry.hasOtp, beklenen["otp"] != nil, örnek.ad)
                let credential = try VaultCrypto.credential(id: entry.id, keysJson: örnek.keysJson, recordsJson: örnek.recordsJson)
                XCTAssertEqual(credential.password, beklenen["parola"], "\(örnek.ad) \(entry.title)")
                XCTAssertEqual(credential.otp, beklenen["otp"], "\(örnek.ad) \(entry.title)")
            }
        }
    }

    /// Ağ sırlarındaki eş tanınır (algKeys genel biçim kurallarına uyar) ve ML-DSA-87 anahtarı okunur; kasa anahtarları ve
    /// KEM deposu açılır.
    func testAnahtarlarVeAğSırlarıOkunmalı() throws {
        try requireMlKem()
        for örnek in try örnekler() {
            let sırlar = try XCTUnwrap(NetworkSecrets(json: try XCTUnwrap(örnek.sırlar["test.ag-sirlari"])), örnek.ad)
            XCTAssertEqual(sırlar.selfId, örnek.cihazId(örnek.iphone), örnek.ad)
            let eşler = (örnek.manifest["cihazlar"] as? [String: Any] ?? [:]).keys.filter { $0 != örnek.iphone }.compactMap(örnek.cihazId)
            XCTAssertEqual(sırlar.peers.map(\.info.deviceId).sorted(), eşler.sorted(), örnek.ad)
            sırlar.peers.forEach { XCTAssertEqual(Array($0.info.signatureKeys.keys), ["ML-DSA-87"], örnek.ad) }
            let keys = try DeviceKeys(keysJson: örnek.keysJson, kemJson: örnek.depo["test.kem-anahtarlari"])
            XCTAssertEqual(keys.deviceId, örnek.cihazId(örnek.iphone), örnek.ad)
            XCTAssertEqual(Array(keys.kemKeys.keys), ["ML-KEM-1024"], örnek.ad)
        }
    }

    /// iPhone'a gelen her dondurulmuş mektup uzantının yoluyla açılır: gönderen ağ sırlarındaki eşlerden, imzası doğrulanır.
    func testİPhoneaGelenMektuplarAçılmalı() throws {
        try requireMlKem()
        var açılan = 0
        // Geçişli bilgi (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2026-12-25-gorulen): uzantı seen alanını bilmez, mektubu yine açar
        var geçişli = 0
        for örnek in try örnekler() {
            let keys = try DeviceKeys(keysJson: örnek.keysJson, kemJson: örnek.depo["test.kem-anahtarlari"])
            let güvenilen = try XCTUnwrap(NetworkSecrets(json: try XCTUnwrap(örnek.sırlar["test.ag-sirlari"]))).peers.map(\.info)
            let mektuplar = (örnek.manifest["mektuplar"] as? [[String: String]] ?? []).filter { $0["kime"] == örnek.iphone }
            for mektup in mektuplar {
                let dosya = try XCTUnwrap(mektup["dosya"])
                let zarf = try JSONSerialization.jsonObject(with: Data(contentsOf: örnek.klasör.appendingPathComponent(dosya)))
                let açık = try Envelope.open(zarf, recipient: keys, trusted: güvenilen)
                XCTAssertEqual(açık.sender.deviceId, örnek.cihazId(try XCTUnwrap(mektup["kimden"])), dosya)
                let düz = try JSONSerialization.jsonObject(with: açık.plaintext) as? [String: Any]
                let tür = düz?["type"] as? String
                XCTAssertEqual(tür, mektup["tur"], dosya)
                if düz?["seen"] != nil { geçişli += 1 }
                if tür == "update" {
                    for kayıt in try UpdateLetter.records(açık.plaintext) where !kayıt.deleted {
                        XCTAssertNotNil(try UpdateLetter.credential(id: kayıt.id, hlc: kayıt.hlc, in: açık.plaintext), dosya)
                    }
                }
                açılan += 1
            }
        }
        XCTAssertGreaterThan(açılan, 0)
        XCTAssertGreaterThan(geçişli, 0)
    }
}
