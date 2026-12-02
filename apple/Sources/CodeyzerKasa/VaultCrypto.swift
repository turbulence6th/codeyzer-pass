import CryptoKit
import Foundation

/// Otomatik doldurma listesinde bir hesap: yalnız liste bilgisi (başlık, site, kullanıcı adı, parola ve kod var mı, geçiş
/// anahtarının açık alanları). Parola, doğrulama kodu anahtarı ve geçiş anahtarının özel anahtarı burada yoktur; seçilen
/// hesap için ayrıca çözülür (VaultCrypto.credential(id:), mektuptan gelen kayıtta UpdateLetter.credential(id:)).
public struct VaultEntry: Equatable {
    public let id: String
    public let title: String
    public let host: String?
    public let username: String
    public let hasPassword: Bool
    /// Doğrulama kodu anahtarı var mı (kodun okunup okunamadığı seçilince anlaşılır).
    public let hasOtp: Bool
    /// Geçiş anahtarının açık alanları; yoksa nil.
    public let passkey: PasskeyInfo?
    /// Son değişikliğin damgası: mektuplarla birleştirirken son yazan kazanır.
    public let hlc: String

    /// Aynı hesap, verilen geçiş anahtarıyla (kayda henüz yazılmamış, kullanıcının bu kayda eklediği anahtar).
    public func with(passkey: PasskeyInfo) -> VaultEntry {
        VaultEntry(id: id, title: title, host: host, username: username, hasPassword: hasPassword, hasOtp: hasOtp, passkey: passkey, hlc: hlc)
    }
}

/// Seçilen tek kaydın gizli alanları: yalnız kullanılacağı an çözülür, kullanıldıktan sonra bırakılır.
public struct VaultCredential {
    public let id: String
    public let hlc: String
    public let username: String
    public let password: String
    /// Doğrulama kodu anahtarı (otpauth bağlantısı); yoksa nil.
    public let otp: String?
    /// Geçiş anahtarı (özel anahtarıyla); yoksa nil.
    public let passkey: StoredPasskey?

    public init(id: String, hlc: String, username: String, password: String, otp: String? = nil, passkey: StoredPasskey? = nil) {
        self.id = id
        self.hlc = hlc
        self.username = username
        self.password = password
        self.otp = otp
        self.passkey = passkey
    }

    /// Aynı hesap, verilen geçiş anahtarıyla (kayda henüz yazılmamış, bekleme deposundaki anahtar).
    public func with(passkey: StoredPasskey) -> VaultCredential {
        VaultCredential(id: id, hlc: hlc, username: username, password: password, otp: otp, passkey: passkey)
    }

    /// Kaydın içeriğindeki (yerel kayıt ya da mektup) `data` nesnesinden; kullanıcı adı ya da parola yoksa nil. Parola ilk
    /// sürümlerde `sifre` alanındaydı (uygulamada normalizeParolaData): ikisi de okunur. Okunamayan geçiş anahtarı kaydı
    /// okutmaz değil: parolası yine verilir.
    static func from(data: Any?, id: String, hlc: String) -> VaultCredential? {
        guard let data = data as? [String: Any], let username = data["kullaniciAdi"] as? String,
              let password = (data["parola"] ?? data["sifre"]) as? String else { return nil }
        return VaultCredential(id: id, hlc: hlc, username: username, password: password, otp: data["otp"] as? String, passkey: StoredPasskey(json: data["passkey"]))
    }
}

/// Kasa kayıtlarının çözülmesi; uygulamadaki LocalCipher'ın biçimiyle birebir (src/core/crypto/LocalCipher.ts):
/// AES-256-GCM, 12 bayt IV, etiket şifreli metnin sonunda, AAD = JSON.stringify(["codeyzer-local-v1", id, hlc, deleted]).
/// Kaydın yanında isteğe bağlı ayrı şifreli özeti (liste bilgisi) durur: aynı anahtarla, `summaryIv`, AAD =
/// JSON.stringify(["codeyzer-local-summary-v1", id, hlc, deleted, iv]) (başka kayda, damgaya ve içeriğe taşınamaz;
/// KASA_VE_ANAHTARLAR.md 3.6, örnekler test-verileri/yerel-kasa/). Liste yalnız özetleri çözer; özeti olmayan ya da
/// açılmayan eski kayıtta tam içerik çözülür ama listede yine yalnız liste bilgisi kalır. Gizli alanlar seçilen tek kayıt
/// için çözülür (credential(id:)); açılan düz metin kullanıldıktan sonra sıfırlanır.
/// Anahtarın ve şifreli kayıtların nereden okunacağı platformun işidir (iOS: VaultStore, Anahtar Zinciri + App Group).
public enum VaultCrypto {
    private static let localContext = "codeyzer-local-v1"
    private static let summaryContext = "codeyzer-local-summary-v1"
    private static let blobContext = "codeyzer-local-blob-v1"
    private static let tagBytes = 16

    public enum Failure: LocalizedError {
        case unreadable

        public var errorDescription: String? {
            Loc.t("Kasa okunamadı.")
        }
    }

    public struct StoredRecord: Decodable {
        public let v: Int
        public let id: String
        public let hlc: String
        public let deleted: Bool
        public let iv: String
        public let ciphertext: String
        /// Özet (liste bilgisi), isteğe bağlı: eski kayıtlarda yoktur.
        public let summaryIv: String?
        public let summary: String?
    }

    private struct DeviceKeys: Decodable {
        let localKey: String
    }

    /// Kasa dışındaki cihaza özel şifreli veri (LocalCipher.encryptBlob).
    private struct StoredBlob: Decodable {
        let v: Int
        let iv: String
        let ciphertext: String
    }

    /// Cihaz anahtarları (codeyzer.anahtarlar) ve şifreli kayıtlar (codeyzer.kayitlar) JSON'undan listeyi çıkarır.
    public static func entries(keysJson: String, recordsJson: String?) throws -> [VaultEntry] {
        let key = try localKey(keysJson)
        guard let recordsJson else { return [] }
        return entries(try storedRecords(recordsJson), key: key)
    }

    /// Silinmiş ve çözülemeyen kayıtlar atlanır (uygulama da onları listelemez). Özeti açılan kayıtta tam içerik çözülmez.
    public static func entries(_ records: [StoredRecord], key: SymmetricKey) -> [VaultEntry] {
        records.compactMap { record in
            guard record.v == 1, !record.deleted else { return nil }
            return summaryEntry(record, key: key) ?? fullEntry(record, key: key)
        }
    }

    /// Kaydın özetinden liste bilgisi; özet yoksa, başka kaydın ya da damganın özetiyse, açılmıyor ya da çözümlenemiyorsa nil
    /// (tam içerikten okunur). Özetin sürümüne bakılmaz: alanlar yalnız genişler, bilinmeyen alan yok sayılır.
    public static func summaryEntry(_ record: StoredRecord, key: SymmetricKey) -> VaultEntry? {
        guard record.v == 1, !record.deleted, let summaryIv = record.summaryIv, let summary = record.summary else { return nil }
        let aad = summaryAad(id: record.id, hlc: record.hlc, deleted: record.deleted, iv: record.iv)
        guard var plaintext = try? open(iv: summaryIv, sealed: summary, key: key, aad: aad) else { return nil }
        defer { wipe(&plaintext) }
        // Uygulamanın okuduğu kural (src/app/recordSummary.ts): metadata nesne, kullanıcı adı dize, parola ve kod mantıksal
        guard let object = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any],
              let metadata = object["metadata"] as? [String: Any], let username = object["kullaniciAdi"] as? String,
              let hasPassword = object["parola"] as? Bool, let hasOtp = object["otp"] as? Bool else { return nil }
        return entry(
            id: record.id, hlc: record.hlc, username: username, hasPassword: hasPassword, hasOtp: hasOtp,
            passkey: PasskeyInfo(json: object["passkey"]), metadata: metadata
        )
    }

    /// Özeti olmayan (eski) kayıt: tam içerik çözülür, yalnız liste bilgisi alınır, düz metin sıfırlanır.
    private static func fullEntry(_ record: StoredRecord, key: SymmetricKey) -> VaultEntry? {
        guard var plaintext = try? openRecord(record, key: key) else { return nil }
        defer { wipe(&plaintext) }
        guard let payload = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any] else { return nil }
        return entry(id: record.id, hlc: record.hlc, payload: payload)
    }

    /// Seçilen tek kaydın gizli alanları: kimlik diskte açıktır, yalnız o kaydın tam içeriği çözülür. Kayıt yoksa, silinmişse
    /// ya da tam içeriği açılmıyorsa Failure.unreadable (özeti sağlam olsa da: listede görünür, seçilince okunamaz).
    public static func credential(id: String, keysJson: String, recordsJson: String?) throws -> VaultCredential {
        let key = try localKey(keysJson)
        guard let recordsJson, let record = try storedRecords(recordsJson).last(where: { $0.id == id }) else { throw Failure.unreadable }
        return try credential(record, key: key)
    }

    public static func credential(_ record: StoredRecord, key: SymmetricKey) throws -> VaultCredential {
        guard record.v == 1, !record.deleted else { throw Failure.unreadable }
        var plaintext = try openRecord(record, key: key)
        defer { wipe(&plaintext) }
        guard let payload = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any],
              let credential = VaultCredential.from(data: payload["data"], id: record.id, hlc: record.hlc) else { throw Failure.unreadable }
        return credential
    }

    /// Cihaza özel veriyi kasa anahtarıyla şifreler (LocalCipher.encryptBlob): { v: 1, iv, ciphertext } JSON'u.
    public static func sealBlob(name: String, plaintext: Data, keysJson: String) throws -> String {
        let aad = "[\(jsonString(blobContext)),\(jsonString(name))]"
        let box = try AES.GCM.seal(plaintext, using: try localKey(keysJson), authenticating: Data(aad.utf8))
        let blob = ["v": 1, "iv": Base64URL.encode(Data(box.nonce)), "ciphertext": Base64URL.encode(box.ciphertext + box.tag)] as [String: Any]
        return String(decoding: try JSONSerialization.data(withJSONObject: blob), as: UTF8.self)
    }

    /// Kasa anahtarıyla şifreli cihaza özel veriyi açar (LocalCipher.decryptBlob): AAD = ["codeyzer-local-blob-v1", ad].
    public static func openBlob(name: String, json: String, keysJson: String) throws -> Data {
        let key = try localKey(keysJson)
        guard let blob = try? JSONDecoder().decode(StoredBlob.self, from: Data(json.utf8)), blob.v == 1 else { throw Failure.unreadable }
        return try open(iv: blob.iv, sealed: blob.ciphertext, key: key, aad: "[\(jsonString(blobContext)),\(jsonString(name))]")
    }

    /// Kaydın tam içeriğinden (yerel kayıt ya da mektuptaki `payload`) liste bilgisi; kullanıcı adı ya da parola yoksa nil.
    /// Parola ve kod "var mı": boş olmayan dize (uygulamanın özetiyle aynı kural).
    public static func entry(id: String, hlc: String, payload: [String: Any]) -> VaultEntry? {
        guard let data = payload["data"] as? [String: Any], let username = data["kullaniciAdi"] as? String,
              let password = (data["parola"] ?? data["sifre"]) as? String else { return nil }
        let otp = data["otp"] as? String ?? ""
        return entry(
            id: id, hlc: hlc, username: username, hasPassword: !password.isEmpty, hasOtp: !otp.isEmpty,
            passkey: StoredPasskey(json: data["passkey"])?.info, metadata: payload["metadata"] as? [String: Any]
        )
    }

    private static func entry(
        id: String, hlc: String, username: String, hasPassword: Bool, hasOtp: Bool, passkey: PasskeyInfo?, metadata: [String: Any]?
    ) -> VaultEntry {
        entry(
            id: id, hlc: hlc, username: username, hasPassword: hasPassword, hasOtp: hasOtp, passkey: passkey,
            serviceName: metadata?["serviceName"] as? String, url: metadata?["url"] as? String, android: metadata?["android"] as? String
        )
    }

    /// Listede görünen ad uygulamadakiyle aynı: site adı, yoksa alan adı, Android paketi.
    public static func entry(
        id: String, hlc: String, username: String, hasPassword: Bool, hasOtp: Bool = false, passkey: PasskeyInfo? = nil,
        serviceName: String?, url: String?, android: String?
    ) -> VaultEntry {
        let host = hostOf(url)
        let name = serviceName?.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = [name, host, android].compactMap { $0 }.first { !$0.isEmpty } ?? Loc.t("Adsız kayıt")
        return VaultEntry(id: id, title: title, host: host, username: username, hasPassword: hasPassword, hasOtp: hasOtp, passkey: passkey, hlc: hlc)
    }

    /// Kayıt deposundaki her kaydın (silinenler dahil) son damgası; bunlar depoda zaten açıktır, anahtar gerekmez.
    public static func index(recordsJson: String?) -> [String: String] {
        guard let recordsJson, let records = try? JSONDecoder().decode([StoredRecord].self, from: Data(recordsJson.utf8)) else { return [:] }
        return Dictionary(records.map { ($0.id, $0.hlc) }, uniquingKeysWith: { first, second in max(first, second) })
    }

    /// Çözülmüş düz metni kullanıldıktan sonra sıfırlar (arabellek başka yerde paylaşılmıyorsa yerinde silinir).
    public static func wipe(_ data: inout Data) {
        data.resetBytes(in: 0..<data.count)
    }

    private static func localKey(_ keysJson: String) throws -> SymmetricKey {
        guard let keys = try? JSONDecoder().decode(DeviceKeys.self, from: Data(keysJson.utf8)),
              let rawKey = base64UrlDecode(keys.localKey), rawKey.count == 32 else { throw Failure.unreadable }
        return SymmetricKey(data: rawKey)
    }

    private static func storedRecords(_ recordsJson: String) throws -> [StoredRecord] {
        guard let records = try? JSONDecoder().decode([StoredRecord].self, from: Data(recordsJson.utf8)) else { throw Failure.unreadable }
        return records
    }

    private static func openRecord(_ record: StoredRecord, key: SymmetricKey) throws -> Data {
        try open(iv: record.iv, sealed: record.ciphertext, key: key, aad: aad(id: record.id, hlc: record.hlc, deleted: record.deleted))
    }

    private static func open(iv: String, sealed: String, key: SymmetricKey, aad: String) throws -> Data {
        guard let iv = base64UrlDecode(iv), let sealed = base64UrlDecode(sealed), sealed.count > tagBytes else { throw Failure.unreadable }
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: sealed.dropLast(tagBytes), tag: sealed.suffix(tagBytes))
        return try AES.GCM.open(box, using: key, authenticating: Data(aad.utf8))
    }

    public static func aad(id: String, hlc: String, deleted: Bool) -> String {
        "[\(jsonString(localContext)),\(jsonString(id)),\(jsonString(hlc)),\(deleted)]"
    }

    /// Özetin ek doğrulama verisi: son eleman kaydın kendi `iv`'si (özet başka şifreli içeriğe taşınamaz).
    public static func summaryAad(id: String, hlc: String, deleted: Bool, iv: String) -> String {
        "[\(jsonString(summaryContext)),\(jsonString(id)),\(jsonString(hlc)),\(deleted),\(jsonString(iv))]"
    }

    /// JSON.stringify'ın dize kaçışlarının aynısı; AAD baytları uygulamadakiyle birebir eşleşmeli.
    public static func jsonString(_ value: String) -> String {
        var out = "\""
        for scalar in value.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\u{08}": out += "\\b"
            case "\u{0C}": out += "\\f"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case _ where scalar.value < 0x20: out += String(format: "\\u%04x", scalar.value)
            default: out.unicodeScalars.append(scalar)
            }
        }
        return out + "\""
    }

    public static func base64UrlDecode(_ text: String) -> Data? {
        var base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        return Data(base64Encoded: base64)
    }

    /// recordView.ts › hostOf ile aynı: "github.com/login" → "github.com", "www." atılır.
    public static func hostOf(_ url: String?) -> String? {
        guard let url = url?.trimmingCharacters(in: .whitespacesAndNewlines), !url.isEmpty else { return nil }
        let value = url.contains("://") ? url : "https://\(url)"
        guard let host = URLComponents(string: value)?.host?.lowercased(), !host.isEmpty else { return nil }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
}
