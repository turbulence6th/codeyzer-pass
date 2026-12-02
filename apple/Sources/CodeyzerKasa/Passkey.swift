import CryptoKit
import Foundation

/// Geçiş anahtarı (WebAuthn, ES256): kasa kaydının gizli kısmında `data.passkey` (src/types/Parola.ts › PasskeyData).
/// iPhone'un otomatik doldurma uzantısı oluşturur ve onunla giriş yapar; kayıtla birlikte diğer cihazlara eşitlenir.
/// Özel anahtar PKCS#8 (DER) biçimindedir: WebCrypto, Android ve CryptoKit aynı biçimi okur.
public struct StoredPasskey: Codable, Equatable {
    /// base64url
    public let credentialId: String
    public let rpId: String
    /// base64url
    public let userHandle: String
    public let userName: String
    /// PKCS#8 (DER), base64url
    public let privateKey: String
    /// Oluşturulma anı (ms)
    public let createdAt: Double

    public init(credentialId: String, rpId: String, userHandle: String, userName: String, privateKey: String, createdAt: Double) {
        self.credentialId = credentialId
        self.rpId = rpId
        self.userHandle = userHandle
        self.userName = userName
        self.privateKey = privateKey
        self.createdAt = createdAt
    }

    /// Kayıttaki ya da mektuptaki JSON nesnesinden; eksik ya da bozuk alan varsa nil.
    public init?(json: Any?) {
        guard let object = json as? [String: Any], JSONSerialization.isValidJSONObject(object),
              let data = try? JSONSerialization.data(withJSONObject: object),
              let passkey = try? JSONDecoder().decode(StoredPasskey.self, from: data) else { return nil }
        self = passkey
    }

    public var credentialIdData: Data? { Base64URL.decode(credentialId) }
    public var userHandleData: Data? { Base64URL.decode(userHandle) }

    /// Listede tutulacak açık alanlar (özel anahtarsız).
    public var info: PasskeyInfo {
        PasskeyInfo(credentialId: credentialId, rpId: rpId, userHandle: userHandle, userName: userName, createdAt: createdAt)
    }
}

/// Geçiş anahtarının özel anahtarsız alanları: listede ve kaydın özetinde (`passkey`) durur, öneriler bunlardan yazılır.
/// Özel anahtar yalnız imzalanacağı an kaydın tam içeriğinden (ya da bekleme deposundan) çözülür.
public struct PasskeyInfo: Codable, Equatable {
    public let credentialId: String
    public let rpId: String
    public let userHandle: String
    public let userName: String
    public let createdAt: Double

    public init(credentialId: String, rpId: String, userHandle: String, userName: String, createdAt: Double) {
        self.credentialId = credentialId
        self.rpId = rpId
        self.userHandle = userHandle
        self.userName = userName
        self.createdAt = createdAt
    }

    /// Özetteki JSON nesnesinden; eksik ya da bozuk alan varsa nil. Bilinmeyen alanlar (özel anahtar dahil) alınmaz.
    public init?(json: Any?) {
        guard let object = json as? [String: Any], let credentialId = object["credentialId"] as? String,
              let rpId = object["rpId"] as? String, let userHandle = object["userHandle"] as? String,
              let userName = object["userName"] as? String, let createdAt = (object["createdAt"] as? NSNumber)?.doubleValue else { return nil }
        self.init(credentialId: credentialId, rpId: rpId, userHandle: userHandle, userName: userName, createdAt: createdAt)
    }

    public var credentialIdData: Data? { Base64URL.decode(credentialId) }
    public var userHandleData: Data? { Base64URL.decode(userHandle) }
}

/// Doğrulayıcının (authenticator) işleri: anahtar üretme, kayıt yanıtı (attestation, "none" biçimi) ve giriş imzası.
/// İmza sayacı hep 0'dır, anahtar eşitlendiği için yedeklenebilir ve yedekli işaretlenir (BE, BS); kasa her istekte
/// Face ID / Touch ID ya da cihaz parolasıyla açıldığı için kullanıcı doğrulanmıştır (UV).
public enum Passkey {
    /// Codeyzer Pass'in AAGUID'i: siteler sağlayıcıyı bununla tanıyabilir; tasdik (attestation) yoktur.
    public static let aaguid = UUID(uuidString: "FC8377E4-7AEB-4BE5-88BF-818EB258D1C3")!
    /// COSE ES256 (ECDSA P-256, SHA-256): tek desteklenen algoritma.
    public static let es256 = -7

    enum Flag {
        static let userPresent: UInt8 = 0x01
        static let userVerified: UInt8 = 0x04
        static let backupEligible: UInt8 = 0x08
        static let backedUp: UInt8 = 0x10
        static let attestedData: UInt8 = 0x40
    }

    public struct Registration {
        public let passkey: StoredPasskey
        public let credentialId: Data
        public let attestationObject: Data
    }

    public struct Assertion {
        public let authenticatorData: Data
        /// ECDSA imzası (DER)
        public let signature: Data
    }

    /// Yeni anahtar çifti ve sitenin kayıt yanıtındaki tasdik nesnesi: { fmt: "none", attStmt: {}, authData }.
    public static func register(rpId: String, userHandle: Data, userName: String, now: Date = Date()) -> Registration {
        let key = P256.Signing.PrivateKey()
        let credentialId = SymmetricKey(size: .bits128).withUnsafeBytes { Data($0) }
        let attested = uuidBytes(aaguid) + bigEndian16(credentialId.count) + credentialId + coseKey(key.publicKey)
        let flags = Flag.userPresent | Flag.userVerified | Flag.backupEligible | Flag.backedUp | Flag.attestedData
        let attestation = CBOR.map([
            (CBOR.text("fmt"), CBOR.text("none")),
            (CBOR.text("attStmt"), CBOR.map([])),
            (CBOR.text("authData"), CBOR.bytes(authenticatorData(rpId: rpId, flags: flags) + attested)),
        ])
        let passkey = StoredPasskey(
            credentialId: Base64URL.encode(credentialId),
            rpId: rpId,
            userHandle: Base64URL.encode(userHandle),
            userName: userName,
            privateKey: Base64URL.encode(key.derRepresentation),
            createdAt: (now.timeIntervalSince1970 * 1000).rounded()
        )
        return Registration(passkey: passkey, credentialId: credentialId, attestationObject: attestation)
    }

    /// Giriş: imza authenticatorData ‖ clientDataHash üzerinedir (sistem istemci verisinin özetini verir).
    public static func assert(_ passkey: StoredPasskey, clientDataHash: Data) throws -> Assertion {
        guard let der = Base64URL.decode(passkey.privateKey) else { throw PostaFailure.unreadable }
        let key = try P256.Signing.PrivateKey(derRepresentation: der)
        let flags = Flag.userPresent | Flag.userVerified | Flag.backupEligible | Flag.backedUp
        let authData = authenticatorData(rpId: passkey.rpId, flags: flags)
        let signature = try key.signature(for: authData + clientDataHash)
        return Assertion(authenticatorData: authData, signature: signature.derRepresentation)
    }

    /// rpIdHash (SHA-256) ‖ bayraklar ‖ imza sayacı (4 bayt, hep 0).
    static func authenticatorData(rpId: String, flags: UInt8) -> Data {
        Data(SHA256.hash(data: Data(rpId.utf8))) + Data([flags, 0, 0, 0, 0])
    }

    /// COSE_Key (EC2, P-256, ES256); anahtarlar CTAP2'nin kanonik sırasıyla: 1, 3, -1, -2, -3.
    static func coseKey(_ publicKey: P256.Signing.PublicKey) -> Data {
        let point = publicKey.x963Representation
        return CBOR.map([
            (CBOR.int(1), CBOR.int(2)),
            (CBOR.int(3), CBOR.int(es256)),
            (CBOR.int(-1), CBOR.int(1)),
            (CBOR.int(-2), CBOR.bytes(point.subdata(in: 1..<33))),
            (CBOR.int(-3), CBOR.bytes(point.subdata(in: 33..<65))),
        ])
    }

    private static func uuidBytes(_ uuid: UUID) -> Data {
        withUnsafeBytes(of: uuid.uuid) { Data($0) }
    }

    private static func bigEndian16(_ value: Int) -> Data {
        Data([UInt8(value >> 8 & 0xFF), UInt8(value & 0xFF)])
    }
}

/// Uzantının oluşturduğu, uygulamanın henüz kasaya işlemediği geçiş anahtarları (`codeyzer.ios-gecis-anahtarlari`):
/// kasa anahtarıyla şifreli ({ v: 1, passkeys, targets? }). Uzantı kasaya yazmaz; uygulama kilit açılınca anahtarı kayda
/// yazar, eşitler ve buradan siler (src/app/VaultApp.ts › applyPendingPasskeys). O zamana kadar uzantı buradan da kullanır.
/// `targets`: kullanıcının oluştururken seçtiği kayıt (anahtar kimliği → kayıt kimliği ya da `newRecord`); seçim
/// sorulmadıysa yoktur, uygulama olağan kuralla yazar (src/app/passkeys.ts › passkeyChanges).
public enum PendingPasskeys {
    public static let storeName = "ios-gecis-anahtarlari"
    /// Kullanıcı "Yeni kayıt"ı seçti (uygulamadaki NEW_RECORD_TARGET).
    public static let newRecord = "yeni"

    public struct Contents: Equatable {
        public var passkeys: [StoredPasskey]
        public var targets: [String: String]

        public init(passkeys: [StoredPasskey] = [], targets: [String: String] = [:]) {
            self.passkeys = passkeys
            self.targets = targets
        }
    }

    private struct Store: Encodable {
        let v: Int
        let passkeys: [StoredPasskey]
        let targets: [String: String]?
    }

    /// Okunamayan ya da başka anahtarla şifrelenmiş depo boş sayılır. Seçimlerden metin olmayanlar atlanır.
    public static func decode(json: String?, keysJson: String) -> Contents {
        guard let json, let plaintext = try? VaultCrypto.openBlob(name: storeName, json: json, keysJson: keysJson),
              let object = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any], object["v"] as? Int == 1,
              let list = object["passkeys"] as? [Any] else { return Contents() }
        let targets = (object["targets"] as? [String: Any] ?? [:]).compactMapValues { $0 as? String }
        return Contents(passkeys: list.compactMap(StoredPasskey.init(json:)), targets: targets)
    }

    public static func encode(_ contents: Contents, keysJson: String) throws -> String {
        let store = Store(v: 1, passkeys: contents.passkeys, targets: contents.targets.isEmpty ? nil : contents.targets)
        return try VaultCrypto.sealBlob(name: storeName, plaintext: JSONEncoder().encode(store), keysJson: keysJson)
    }

    /// Uzantının listesi: kayda henüz yazılmamış anahtar, kullanıcının seçtiği kayıt kasada ve anahtarsızsa o kayıtta;
    /// değilse ayrı hesap olarak (`gecis-<anahtar kimliği>`). Kasada zaten olan anahtar eklenmez. Listeye anahtarın yalnız açık
    /// alanları girer; özel anahtar imzalanacağı an `credential(for:)` ile bekleme deposundan alınır.
    public static func merge(_ entries: [VaultEntry], pending: Contents) -> [VaultEntry] {
        var merged = entries
        var known = Set(entries.compactMap { $0.passkey?.credentialId })
        for passkey in pending.passkeys where !known.contains(passkey.credentialId) {
            known.insert(passkey.credentialId)
            if let target = pending.targets[passkey.credentialId],
               let index = merged.firstIndex(where: { $0.id == target && $0.passkey == nil }) {
                merged[index] = merged[index].with(passkey: passkey.info)
            } else {
                merged.append(VaultCrypto.entry(
                    id: rowPrefix + passkey.credentialId, hlc: "", username: passkey.userName, hasPassword: false, passkey: passkey.info,
                    serviceName: nil, url: "https://\(passkey.rpId)", android: nil
                ))
            }
        }
        return merged
    }

    /// Bekleyen anahtarın ayrı satırının kimlik öneki (kayıt değildir).
    public static let rowPrefix = "gecis-"

    /// Seçilen hesabın gizli alanları, bekleyen anahtarıyla: listede anahtarı bekleme deposundan gelen hesapta (ayrı satır ya
    /// da kullanıcının seçtiği kayıt) özel anahtar oradan alınır. `record`: kaydın kendisini çözer (ayrı satırda çağrılmaz).
    public static func credential(for entry: VaultEntry, pending: Contents, record: () throws -> VaultCredential) throws -> VaultCredential {
        let waiting = entry.passkey.flatMap { info in pending.passkeys.first { $0.credentialId == info.credentialId } }
        if let waiting, entry.id == rowPrefix + waiting.credentialId {
            return VaultCredential(id: entry.id, hlc: entry.hlc, username: waiting.userName, password: "", passkey: waiting)
        }
        let credential = try record()
        if let waiting, credential.passkey == nil { return credential.with(passkey: waiting) }
        return credential
    }
}

/// Yeni geçiş anahtarı hangi kayda eklensin (uzantıda oluştururken sorulur): anahtarın sitesinin anahtarsız kayıtları,
/// önerilen önde. Önerilen: kullanıcı adı anahtardakiyle ya da e-postanın @ öncesiyle aynı olan tek kayıt ("deniz" ↔
/// "deniz@gmail.com"); öyle kayıt yoksa sitenin tek kaydı. Uygulamadaki passkeyTargets'in kuralı (src/app/passkeys.ts).
public struct PasskeyChoice {
    /// Sitenin kayıtları (önerilen önde).
    public let records: [VaultEntry]
    public let suggested: String?
    /// Aramada: kasanın bütün anahtarsız kayıtları.
    public let searchable: [VaultEntry]

    /// Sorulacak bir şey yoksa nil: sitenin anahtarsız kaydı yok ya da site aynı kullanıcının anahtarını yeniliyor (eskisi
    /// yenisiyle değişir). Bekleyen anahtarların ayrı satırları (`gecis-…`) kayıt değildir, seçilemez.
    public static func make(rpId: String, userName: String, userHandle: Data, credentials: [VaultEntry]) -> PasskeyChoice? {
        let renewing = credentials.contains { credential in
            guard let passkey = credential.passkey else { return false }
            return passkey.rpId.caseInsensitiveCompare(rpId) == .orderedSame && passkey.userHandleData == userHandle
        }
        if renewing { return nil }
        // Uygulamadaki siteOf (Public Suffix List): ortak alanlarda (github.io) her alt alan ayrı site
        let list = PublicSuffixList.shared
        let site = list.site(rpId)
        let searchable = credentials
            .filter { $0.passkey == nil && !$0.id.hasPrefix(PendingPasskeys.rowPrefix) }
            .sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
        let same = searchable.filter { list.isSite(site, of: $0.host) }
        if same.isEmpty { return nil }
        let normal = { (name: String) in name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(with: Locale(identifier: "tr")) }
        let names: Set<String> = [normal(userName), normal(String(userName.split(separator: "@", omittingEmptySubsequences: false).first ?? ""))]
        let named = same.filter { names.contains(normal($0.username)) }
        let suggested = named.count == 1 ? named[0].id : named.isEmpty && same.count == 1 ? same[0].id : nil
        let records = same.filter { $0.id == suggested } + same.filter { $0.id != suggested }
        return PasskeyChoice(records: records, suggested: suggested, searchable: searchable)
    }
}

/// CTAP2'nin kullandığı kadarı: tam sayı, bayt dizisi, metin ve sözlük (kanonik sıra çağıranın işi).
enum CBOR {
    static func int(_ value: Int) -> Data {
        value >= 0 ? head(0, UInt64(value)) : head(1, UInt64(-1 - value))
    }

    static func bytes(_ data: Data) -> Data {
        head(2, UInt64(data.count)) + data
    }

    static func text(_ string: String) -> Data {
        let utf8 = Data(string.utf8)
        return head(3, UInt64(utf8.count)) + utf8
    }

    static func map(_ pairs: [(Data, Data)]) -> Data {
        pairs.reduce(head(5, UInt64(pairs.count))) { $0 + $1.0 + $1.1 }
    }

    private static func head(_ major: UInt8, _ value: UInt64) -> Data {
        let type = major << 5
        switch value {
        case 0..<24: return Data([type | UInt8(value)])
        case 24..<0x100: return Data([type | 24, UInt8(value)])
        case 0x100..<0x10000: return Data([type | 25, UInt8(value >> 8), UInt8(value & 0xFF)])
        default: return Data([type | 26, UInt8(value >> 24 & 0xFF), UInt8(value >> 16 & 0xFF), UInt8(value >> 8 & 0xFF), UInt8(value & 0xFF)])
        }
    }
}
