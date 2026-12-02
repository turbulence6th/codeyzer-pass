@testable import CodeyzerKasa
import CryptoKit
import Foundation
import XCTest

// Uygulamanın gerçek çekirdeğiyle (src/core) üretilmiş sabit örnek: LocalCipher'ın şifrelediği, özel anahtarı WebCrypto'nun
// ürettiği (PKCS#8) geçiş anahtarlı kayıt. Anahtarlar yalnızca bu test içindir.
private let keysJson = ##"{"v":1,"localKey":"ZRfsCyH2cw7JaMC5wE7Zx7xhyuioxWFQb69LRBziULU"}"##
private let recordsJson = ##"[{"v":1,"id":"gecis-kaydi","hlc":"001790000000000:000001:aaaaaaaaaaaaaaaaaaaaaa","deleted":false,"iv":"0h2ej8HPCddFZ0ex","ciphertext":"zD6OQLFHcuXzWk_HMFhUK9C2ZfFQBe9fblSboI3Q-huD7ETu_PVRfNFgqlnLgw6cXSBWMa8ySy_GtRrI7yIRZ08q5GM_PFdZLJQWFjNnQAXKgFKyP6Uugggn5SyK6rcci65sXWyr5lHENcyP1i2ZglL-PFqEN_Rpm3qo56PIvgIzhIO521TS_1lT7pwFLDaQY_Kvc_GO54SRdBbkld2-5CPAfyknQ0NICVbRKG2SsiqkcMVeDtzChVghxiReDwA9p6jNvaYCI0JXBmfAhcbW9mhO8Gq_XuUlY0SGPCmIxcdpCeCD1uC3c6dK9UTdi9UsODH54HFKS-KNns-CFqcevr2wUXy9iOnVqhoLGZjk8OaRA5pWeDFAgsBj3nwRjtS7aTh2xj-YIxVUEmvcKRSbx6Rm6szE4VkpACrvNi8tBt3b7tavX1rRpl0q8nNFYKqEelF9Ql3Br0PVa5aM-fhfMjBGv00tHUPKWNgQNcPtel1LoySvGQ0PKOcOr5MYxc6Y1q2yeh3doSaDtMssy5hl_ZZvN4kuJC0DXgEm5T6Eac4dWxYbcmsgka2Hk_b3SRZDoSXaajYOJUj9NMhWs-OCs3jw"}]"##
private let publicKey = "BKQXotBfmMyg0AHzY6hhkhKU7A31-9m020w28As_hIKXDIGUcwSyFW5ga6lyaq6yMCD2hmaBaTeCm7HJNHJAIac"

final class PasskeyTests: XCTestCase {
    private let clientDataHash = Data(SHA256.hash(data: Data(#"{"type":"webauthn.get","challenge":"AAEC","origin":"https://whatsapp.com"}"#.utf8)))

    func testKayıtYanıtıWebAuthnBiçimindeOlmalı() throws {
        let userHandle = Data("deniz-123".utf8)
        let registration = Passkey.register(rpId: "whatsapp.com", userHandle: userHandle, userName: "deniz", now: Date(timeIntervalSince1970: 1_790_000_000))
        let object = try CBORReader.decode(registration.attestationObject) as? [String: Any]
        XCTAssertEqual(object?["fmt"] as? String, "none")
        XCTAssertEqual((object?["attStmt"] as? [String: Any])?.count, 0)
        let authData = try XCTUnwrap(object?["authData"] as? Data)

        // rpIdHash ‖ bayraklar (UP, UV, BE, BS, AT) ‖ sayaç 0 ‖ AAGUID ‖ kimlik uzunluğu ‖ kimlik ‖ COSE anahtarı
        XCTAssertEqual(authData.prefix(32), Data(SHA256.hash(data: Data("whatsapp.com".utf8))))
        XCTAssertEqual(authData[32], 0x5D)
        XCTAssertEqual(authData.subdata(in: 33..<37), Data([0, 0, 0, 0]))
        XCTAssertEqual(authData.subdata(in: 37..<53), withUnsafeBytes(of: Passkey.aaguid.uuid) { Data($0) })
        let length = Int(authData[53]) << 8 | Int(authData[54])
        XCTAssertEqual(authData.subdata(in: 55..<(55 + length)), registration.credentialId)
        let cose = try CBORReader.decode(authData.subdata(in: (55 + length)..<authData.count)) as? [Int: Any]
        XCTAssertEqual(cose?[1] as? Int, 2)
        XCTAssertEqual(cose?[3] as? Int, -7)
        XCTAssertEqual(cose?[-1] as? Int, 1)

        // Saklanan anahtar COSE'daki açık anahtarın çifti; kimlik ve kullanıcı saklanır
        let stored = registration.passkey
        let key = try P256.Signing.PrivateKey(derRepresentation: XCTUnwrap(Base64URL.decode(stored.privateKey)))
        let x = try XCTUnwrap(cose?[-2] as? Data)
        let y = try XCTUnwrap(cose?[-3] as? Data)
        XCTAssertEqual(key.publicKey.x963Representation, Data([4]) + x + y)
        XCTAssertEqual(stored.credentialIdData, registration.credentialId)
        XCTAssertEqual(stored.userHandleData, userHandle)
        XCTAssertEqual(stored.createdAt, 1_790_000_000_000)
    }

    func testGirişİmzasıAçıkAnahtarlaDoğrulanmalı() throws {
        let registration = Passkey.register(rpId: "whatsapp.com", userHandle: Data([1, 2, 3]), userName: "deniz")
        let assertion = try Passkey.assert(registration.passkey, clientDataHash: clientDataHash)
        let key = try P256.Signing.PrivateKey(derRepresentation: XCTUnwrap(Base64URL.decode(registration.passkey.privateKey)))

        XCTAssertEqual(assertion.authenticatorData.count, 37)
        XCTAssertEqual(assertion.authenticatorData[32], 0x1D)
        let signature = try P256.Signing.ECDSASignature(derRepresentation: assertion.signature)
        XCTAssertTrue(key.publicKey.isValidSignature(signature, for: assertion.authenticatorData + clientDataHash))
        XCTAssertFalse(key.publicKey.isValidSignature(signature, for: assertion.authenticatorData + Data(repeating: 0, count: 32)))
    }

    func testUygulamanınŞifrelediğiKayıttakiGeçişAnahtarıOkunmalıVeİmzalamalı() throws {
        let entry = try XCTUnwrap(VaultCrypto.entries(keysJson: keysJson, recordsJson: recordsJson).first)
        XCTAssertEqual(entry.passkey?.rpId, "whatsapp.com")
        XCTAssertFalse(entry.hasPassword)
        let credential = try VaultCrypto.credential(id: entry.id, keysJson: keysJson, recordsJson: recordsJson)
        let passkey = try XCTUnwrap(credential.passkey)
        XCTAssertEqual(passkey.rpId, "whatsapp.com")
        XCTAssertEqual(passkey.userName, "deniz")
        XCTAssertEqual(passkey.userHandleData, Data("deniz-123".utf8))
        XCTAssertEqual(credential.password, "")

        // WebCrypto'nun PKCS#8 anahtarı CryptoKit'te imzalar, JS'in açık anahtarıyla doğrulanır
        let assertion = try Passkey.assert(passkey, clientDataHash: clientDataHash)
        let verifier = try P256.Signing.PublicKey(x963Representation: XCTUnwrap(Base64URL.decode(publicKey)))
        let signature = try P256.Signing.ECDSASignature(derRepresentation: assertion.signature)
        XCTAssertTrue(verifier.isValidSignature(signature, for: assertion.authenticatorData + clientDataHash))
    }

    func testBekleyenGeçişAnahtarlarıKasaAnahtarıylaŞifreliSaklanmalı() throws {
        let first = Passkey.register(rpId: "whatsapp.com", userHandle: Data([1]), userName: "deniz").passkey
        let second = Passkey.register(rpId: "github.com", userHandle: Data([2]), userName: "deniz").passkey
        let pending = PendingPasskeys.Contents(passkeys: [first, second], targets: [first.credentialId: "kayit-1", second.credentialId: PendingPasskeys.newRecord])
        let json = try PendingPasskeys.encode(pending, keysJson: keysJson)

        XCTAssertFalse(json.contains(first.privateKey))
        XCTAssertFalse(json.contains("whatsapp.com"))
        XCTAssertFalse(json.contains("kayit-1"))
        XCTAssertEqual(PendingPasskeys.decode(json: json, keysJson: keysJson), pending)
        // Seçim yoksa alan yazılmaz (uygulamanın okuduğu biçim: { v: 1, passkeys, targets? })
        let plain = try VaultCrypto.openBlob(name: PendingPasskeys.storeName, json: PendingPasskeys.encode(.init(passkeys: [first]), keysJson: keysJson), keysJson: keysJson)
        XCTAssertEqual(Set(try XCTUnwrap(JSONSerialization.jsonObject(with: plain) as? [String: Any]).keys), ["v", "passkeys"])
        // Başka kasanın anahtarıyla ya da bozuk depo boş sayılır
        XCTAssertEqual(PendingPasskeys.decode(json: json, keysJson: ##"{"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}"##), .init())
        XCTAssertEqual(PendingPasskeys.decode(json: "bozuk", keysJson: keysJson), .init())
        XCTAssertEqual(PendingPasskeys.decode(json: nil, keysJson: keysJson), .init())
    }

    /// Uygulamanın (JS) yazdığı depo: seçimler korunur.
    func testUygulamanınYazdığıBeklemeDeposuSeçimleriyleOkunmalı() throws {
        let passkey = Passkey.register(rpId: "google.com", userHandle: Data([1]), userName: "deniz@gmail.com").passkey
        let store = try JSONSerialization.data(withJSONObject: [
            "v": 1, "targets": [passkey.credentialId: "kayit-1", "baska": 5],
            "passkeys": [try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(passkey)))],
        ] as [String: Any])
        let json = try VaultCrypto.sealBlob(name: PendingPasskeys.storeName, plaintext: store, keysJson: keysJson)
        XCTAssertEqual(PendingPasskeys.decode(json: json, keysJson: keysJson), .init(passkeys: [passkey], targets: [passkey.credentialId: "kayit-1"]))
    }

    private func hesap(_ id: String, _ username: String, _ url: String, passkey: StoredPasskey? = nil) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "", username: username, hasPassword: true, passkey: passkey?.info, serviceName: nil, url: url, android: nil)
    }

    func testOluştururkenSitenınKayıtlarıSorulmalıAynıKullanıcıAdlıKayıtÖnerilmeli() throws {
        let kayitlar = [
            hesap("github", "deniz", "https://github.com"),
            hesap("is", "deniz.is", "https://google.com"),
            hesap("kisisel", "Deniz", "https://accounts.google.com/signin"),
            hesap("anahtarli", "baska", "https://google.com", passkey: Passkey.register(rpId: "google.com", userHandle: Data([9]), userName: "baska").passkey),
        ]
        let choice = try XCTUnwrap(PasskeyChoice.make(rpId: "google.com", userName: "deniz@gmail.com", userHandle: Data([1]), credentials: kayitlar))
        // Önerilen önde; anahtarı olan ve başka sitenin kaydı sorulmaz
        XCTAssertEqual(choice.records.map(\.id), ["kisisel", "is"])
        XCTAssertEqual(choice.suggested, "kisisel")
        // Aramada bütün kasanın anahtarsız kayıtları
        XCTAssertEqual(Set(choice.searchable.map(\.id)), ["github", "is", "kisisel"])

        // E-postanın tamamı da tutar; aynı adlı birden çok kayıt varsa öneri yok, sitenin tek kaydı önerilir
        XCTAssertEqual(PasskeyChoice.make(rpId: "google.com", userName: "deniz@gmail.com", userHandle: Data([1]), credentials: [hesap("a", "deniz@gmail.com", "https://google.com"), hesap("b", "deniz.is", "https://google.com")])?.suggested, "a")
        XCTAssertNil(PasskeyChoice.make(rpId: "google.com", userName: "deniz", userHandle: Data([1]), credentials: [hesap("a", "deniz", "https://google.com"), hesap("b", "deniz", "https://google.com")])?.suggested)
        XCTAssertEqual(PasskeyChoice.make(rpId: "google.com", userName: "deniz", userHandle: Data([1]), credentials: [hesap("tek", "ali", "https://google.com")])?.suggested, "tek")
    }

    func testOrtakAlanlardaSadeceAynıAltAlanınKayıtlarıSorulmalı() {
        // github.io gibi herkesin alt alan adı aldığı alanlarda her alt alan ayrı sitedir (uygulamadaki siteOf)
        let kayitlar = [hesap("kotu", "deniz", "https://kotu.github.io"), hesap("deniz", "deniz", "https://deniz.github.io/blog")]
        let choice = PasskeyChoice.make(rpId: "deniz.github.io", userName: "deniz", userHandle: Data([1]), credentials: kayitlar)
        XCTAssertEqual(choice?.records.map(\.id), ["deniz"])
        XCTAssertEqual(choice?.suggested, "deniz")
        XCTAssertNil(PasskeyChoice.make(rpId: "baska.github.io", userName: "deniz", userHandle: Data([1]), credentials: kayitlar))
    }

    func testSorulacakKayıtYoksaYaDaSiteAynıKullanıcınınAnahtarınıYeniliyorsaSorulmamalı() {
        // Sitenin kaydı yok: doğrudan yeni kayıt (uygulama olağan kuralla yazar)
        XCTAssertNil(PasskeyChoice.make(rpId: "google.com", userName: "deniz", userHandle: Data([1]), credentials: [hesap("github", "deniz", "https://github.com")]))
        // Aynı kullanıcının anahtarı (kayıtta ya da henüz bekleyen): yenisiyle değişir
        let eski = Passkey.register(rpId: "google.com", userHandle: Data([1]), userName: "deniz").passkey
        XCTAssertNil(PasskeyChoice.make(rpId: "google.com", userName: "deniz", userHandle: Data([1]), credentials: [hesap("k", "deniz", "https://google.com", passkey: eski), hesap("x", "x", "https://google.com")]))
        // Bekleyen anahtarların ayrı hesap gibi görünen satırları kayıt değildir, seçilemez
        let bekleyen = PendingPasskeys.merge([], pending: .init(passkeys: [Passkey.register(rpId: "google.com", userHandle: Data([2]), userName: "is").passkey]))
        XCTAssertNil(PasskeyChoice.make(rpId: "google.com", userName: "deniz", userHandle: Data([1]), credentials: bekleyen))
    }

    func testSeçilenKayıttakiBekleyenAnahtarUzantınınListesindeOKaydaGörünmeli() {
        let secilen = Passkey.register(rpId: "google.com", userHandle: Data([1]), userName: "deniz@gmail.com").passkey
        let yeni = Passkey.register(rpId: "slack.com", userHandle: Data([2]), userName: "deniz").passkey
        let silinmis = Passkey.register(rpId: "x.com", userHandle: Data([3]), userName: "deniz").passkey
        let merged = PendingPasskeys.merge(
            [hesap("eski", "deniz", "https://accounts.google.com")],
            pending: .init(passkeys: [secilen, yeni, silinmis], targets: [secilen.credentialId: "eski", yeni.credentialId: PendingPasskeys.newRecord, silinmis.credentialId: "yok"])
        )
        XCTAssertEqual(merged.map(\.id), ["eski", "gecis-\(yeni.credentialId)", "gecis-\(silinmis.credentialId)"])
        XCTAssertEqual(merged[0].passkey, secilen.info)
        XCTAssertTrue(merged[0].hasPassword)
        XCTAssertEqual(merged[1].username, "deniz")
        // Kasada zaten olan anahtar ikinci kez eklenmez
        XCTAssertEqual(PendingPasskeys.merge(merged, pending: .init(passkeys: [secilen])).count, 3)
    }

    /// Listede bekleyen anahtarın yalnız açık alanları durur; özel anahtar seçilince bekleme deposundan alınır.
    func testSeçilenHesabınBekleyenAnahtarıDepodanAlınmalı() throws {
        let secilen = Passkey.register(rpId: "google.com", userHandle: Data([1]), userName: "deniz@gmail.com").passkey
        let ayri = Passkey.register(rpId: "slack.com", userHandle: Data([2]), userName: "deniz").passkey
        let pending = PendingPasskeys.Contents(passkeys: [secilen, ayri], targets: [secilen.credentialId: "eski"])
        let merged = PendingPasskeys.merge([hesap("eski", "deniz", "https://accounts.google.com"), hesap("diger", "ali", "https://x.com")], pending: pending)
        XCTAssertFalse(String(describing: merged).contains(secilen.privateKey))
        let kayit = VaultCredential(id: "eski", hlc: "", username: "deniz", password: "gizli")

        let eski = try PendingPasskeys.credential(for: merged[0], pending: pending) { kayit }
        XCTAssertEqual(eski.passkey, secilen)
        XCTAssertEqual(eski.password, "gizli")
        // Ayrı satır kayıt değildir: kaydı çözen çağrılmaz
        let satir = try XCTUnwrap(merged.first { $0.id == "gecis-\(ayri.credentialId)" })
        let ayriHesap = try PendingPasskeys.credential(for: satir, pending: pending) { throw VaultCrypto.Failure.unreadable }
        XCTAssertEqual(ayriHesap.passkey, ayri)
        XCTAssertEqual(ayriHesap.password, "")
        // Bekleyen anahtarı olmayan hesap kaydın kendisidir
        XCTAssertNil(try PendingPasskeys.credential(for: merged[1], pending: pending) { VaultCredential(id: "diger", hlc: "", username: "ali", password: "p") }.passkey)
    }
}

/// Testler için en küçük CBOR okuyucu: tam sayı, bayt dizisi, metin, dizi ve sözlük.
private struct CBORReader {
    private let bytes: [UInt8]
    private var index = 0

    init(_ data: Data) { bytes = Array(data) }

    static func decode(_ data: Data) throws -> Any {
        var reader = CBORReader(data)
        return try reader.value()
    }

    mutating func value() throws -> Any {
        let first = try next()
        let major = first >> 5
        let length = try argument(first & 0x1F)
        switch major {
        case 0: return Int(length)
        case 1: return -1 - Int(length)
        case 2: return Data(try take(Int(length)))
        case 3: return String(decoding: try take(Int(length)), as: UTF8.self)
        case 4: return try (0..<length).map { _ in try value() }
        case 5:
            var text: [String: Any] = [:]
            var numbers: [Int: Any] = [:]
            for _ in 0..<length {
                let key = try value()
                if let key = key as? String { text[key] = try value() } else if let key = key as? Int { numbers[key] = try value() }
            }
            return numbers.isEmpty ? text as Any : numbers as Any
        default: throw CocoaError(.coderReadCorrupt)
        }
    }

    private mutating func argument(_ info: UInt8) throws -> UInt64 {
        switch info {
        case 0..<24: return UInt64(info)
        case 24: return UInt64(try next())
        case 25: return try take(2).reduce(0) { $0 << 8 | UInt64($1) }
        case 26: return try take(4).reduce(0) { $0 << 8 | UInt64($1) }
        default: throw CocoaError(.coderReadCorrupt)
        }
    }

    private mutating func next() throws -> UInt8 { try take(1)[0] }

    private mutating func take(_ count: Int) throws -> [UInt8] {
        guard index + count <= bytes.count else { throw CocoaError(.coderReadCorrupt) }
        defer { index += count }
        return Array(bytes[index..<(index + count)])
    }
}
