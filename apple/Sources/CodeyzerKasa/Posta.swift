import CryptoKit
import Foundation

/// Kasa kilitliyken eşitlemenin (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md bölüm 13) Apple tarafı: uygulamadaki
/// çekirdekle (src/core) birebir aynı keşif etiketi, posta çerçevesi, alıcıya mühürlü zarf ve güncelleme mektubu.
/// Otomatik doldurma uzantısı ve arka plan yenilemesi kullanır; ağ işi CodeyzerAg'dadır.
public enum PostaFailure: LocalizedError {
    case unreadable
    case untrusted

    public var errorDescription: String? {
        switch self {
        case .unreadable: return Loc.t("Mektup okunamadı.")
        case .untrusted: return Loc.t("Mektubun göndereni güvenilir bir cihaz değil.")
        }
    }
}

// MARK: - Biçimler

/// src/core/encoding.ts › canonicalJson: anahtarları sıralı, boşluksuz JSON. Anahtar türetme girdileri ve AAD baytları
/// uygulamadakiyle birebir aynı olmalı. Metin, tam sayı, mantıksal değer, dizi ve sözlük desteklenir.
public enum CanonicalJSON {
    public static func string(_ value: Any) -> String {
        switch value {
        case let text as String:
            return VaultCrypto.jsonString(text)
        case let flag as Bool:
            return flag ? "true" : "false"
        case let number as Int:
            return String(number)
        case let list as [Any]:
            return "[" + list.map(string).joined(separator: ",") + "]"
        case let object as [String: Any]:
            let fields = object.keys.sorted().map { key in "\(VaultCrypto.jsonString(key)):\(string(object[key] as Any))" }
            return "{" + fields.joined(separator: ",") + "}"
        default:
            return "null"
        }
    }
}

enum Base64URL {
    static func encode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func decode(_ text: String) -> Data? {
        VaultCrypto.base64UrlDecode(text)
    }

    /// Yalnız standart yazılış (src/core/encoding.ts › base64UrlToBytes): dolgusuz, yalnız base64url harfleri, son karakterin
    /// kullanılmayan bitleri sıfır. Aynı baytların tek metni olur.
    static func decodeCanonical(_ text: String) -> Data? {
        decode(text).flatMap { encode($0) == text ? $0 : nil }
    }
}

/// Bir cihazın açık bilgisi (src/core/types.ts › DevicePublicInfo).
public struct DevicePublicInfo: Equatable {
    public let deviceId: String
    public let name: String
    public let platform: String
    public let ecdhPublicKey: String
    public let signingPublicKey: String
    /// Bilinen imza algoritmalarının açık anahtarları (algoritma adı → ham anahtar; `algKeys`'ten, AGENTS.md 3.14): uygulama
    /// ağ sırlarına eşin doğrulanmış (sabitlenmiş) anahtarlarını yazar. Algoritmayı destekleyen alıcı bu eşin mektubunu ancak
    /// o algoritmanın geçerli imzasıyla açar. Bilinmeyen algoritmaların anahtarları ve KEM anahtarları tutulmaz.
    public let signatureKeys: [String: Data]

    /// `algKeys` genel biçim kurallarına (AlgorithmList) uymuyorsa ya da bilinen bir algoritmanın anahtarı tam boyunda
    /// değilse bilgi geçersizdir (nil): eş tanınmaz, mektubu açılmaz. Eski `dsaPublicKey` alanı okunmaz.
    public init?(json: Any?) {
        guard let object = json as? [String: Any],
              let deviceId = object["deviceId"] as? String,
              let name = object["name"] as? String,
              let platform = object["platform"] as? String,
              let ecdhPublicKey = object["ecdhPublicKey"] as? String,
              let signingPublicKey = object["signingPublicKey"] as? String,
              let algKeys = try? AlgorithmList.parse(object["algKeys"], AlgorithmList.algKeys) else { return nil }
        var signatureKeys: [String: Data] = [:]
        for item in algKeys {
            guard let algorithm = QuantumAlgorithm.named(item.alg) else { continue }
            guard item.value.count == algorithm.publicKeyBytes else { return nil }
            if algorithm.kind == .signature { signatureKeys[item.alg] = item.value }
        }
        self.deviceId = deviceId
        self.name = name
        self.platform = platform
        self.ecdhPublicKey = ecdhPublicKey
        self.signingPublicKey = signingPublicKey
        self.signatureKeys = signatureKeys
    }

    /// Kimlik ve anahtarlar aynı mı (ad değişebilir; kimlik anahtarlardan türer).
    func sameKeys(_ other: DevicePublicInfo) -> Bool {
        deviceId == other.deviceId && ecdhPublicKey == other.ecdhPublicKey && signingPublicKey == other.signingPublicKey
    }
}

/// Bir eşle kasa kilitliyken konuşmak için: açık bilgisi, keşif ve posta anahtarları (src/app/networkSecrets.ts).
public struct PeerSecret {
    public let info: DevicePublicInfo
    public let discovery: Data
    public let post: Data
}

/// Ağ sırları: uygulama kasa açıkken türetip doğrulamasız Anahtar Zinciri öğesine yazar (`codeyzer.ag-sirlari`).
/// Kasa anahtarı değildir; hiçbir mektubu açamaz.
public struct NetworkSecrets {
    public let selfId: String
    public let peers: [PeerSecret]

    public init?(json: String) {
        guard let object = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any],
              (object["v"] as? Int) == 1,
              let selfId = object["self"] as? String,
              let peers = object["peers"] as? [[String: Any]] else { return nil }
        self.selfId = selfId
        self.peers = peers.compactMap { peer in
            guard let info = DevicePublicInfo(json: peer["info"]),
                  let discovery = (peer["discovery"] as? String).flatMap(Base64URL.decode),
                  let post = (peer["post"] as? String).flatMap(Base64URL.decode) else { return nil }
            return PeerSecret(info: info, discovery: discovery, post: post)
        }
    }
}

/// Bu cihazın ECDH anahtarı (kasa anahtarlarından, Face ID ile açılır) ve KEM anahtarları: mektupları açmak için.
public struct DeviceKeys {
    public let deviceId: String
    public let ecdhPublicKey: String
    let ecdh: P256.KeyAgreement.PrivateKey
    /// Karma mühürün alıcı payları, algoritma adına göre. Zarftaki KEM'lerden birinin anahtarı yoksa (depo yok, okunamıyor,
    /// algoritma bilinmiyor ya da sistem iOS 26'dan eski) o mektup açılmaz; klasik mühürlü mektuplar yine açılır.
    let kemKeys: [String: KemKey]

    /// - keysJson: `codeyzer.anahtarlar` içeriği: { identity: { ecdhPublicKey, ecdhPrivateKey (JWK), signingPublicKey, deviceId? },
    ///   localKey }. Saklanan deviceId varsa anahtarlardan türeyenle aynı olmalı, yoksa depo okunamaz sayılır (TypeScript'teki
    ///   DeviceIdentity.restore ile aynı kural; null yok demektir): anahtarları değişmiş cihazın kimliği anahtarlarından türemez
    ///   (anahtar değişimi, 4.1.0'da kapalı; KARMA_MUHUR.md 3.14).
    /// - kemJson: `codeyzer.kem-anahtarlari` içeriği (kasa anahtarıyla şifreli KEM anahtarları, KemKey.store); yoksa nil.
    public init(keysJson: String, kemJson: String? = nil) throws {
        try self.init(keysJson: keysJson, kemKeys: kemJson.map { KemKey.store(json: $0, keysJson: keysJson) } ?? [])
    }

    /// Açılmış KEM anahtarlarıyla.
    init(keysJson: String, kemKeys: [KemKey]) throws {
        guard let object = try? JSONSerialization.jsonObject(with: Data(keysJson.utf8)) as? [String: Any],
              let identity = object["identity"] as? [String: Any],
              let ecdhPublicKey = identity["ecdhPublicKey"] as? String,
              let signingPublicKey = identity["signingPublicKey"] as? String,
              let jwk = identity["ecdhPrivateKey"] as? [String: Any],
              let d = (jwk["d"] as? String).flatMap(Base64URL.decode),
              let ecdhRaw = Base64URL.decode(ecdhPublicKey),
              let signingRaw = Base64URL.decode(signingPublicKey) else { throw PostaFailure.unreadable }
        let key = try P256.KeyAgreement.PrivateKey(rawRepresentation: d)
        guard key.publicKey.x963Representation == ecdhRaw else { throw PostaFailure.unreadable }
        ecdh = key
        self.ecdhPublicKey = ecdhPublicKey
        // src/core/crypto/DeviceIdentity.ts › computeDeviceId: SHA-256(ECDH ‖ imza açık anahtarı) ilk 16 bayt
        let computed = Base64URL.encode(Data(SHA256.hash(data: ecdhRaw + signingRaw)).prefix(16))
        if let stored = identity["deviceId"], !(stored is NSNull), stored as? String != computed { throw PostaFailure.unreadable }
        deviceId = computed
        self.kemKeys = Dictionary(kemKeys.map { ($0.alg, $0) }, uniquingKeysWith: { first, _ in first })
    }
}

/// Bir KEM özel anahtarı (src/core/crypto/kem.ts). Uygulama (src/app/VaultApp.ts) cihazın KEM anahtarlarını kasa anahtarıyla
/// şifreli tek depoya yazar: `codeyzer.kem-anahtarlari`, içerik { v: 1, keys: [{ alg, seed, publicKey }] } (KARMA_MUHUR.md
/// 3.14). Burada bilinen ve bu sistemde çalışan algoritmaların öğeleri kullanılır (bugün ML-KEM-1024; CryptoKit'te iOS 26 ve
/// macOS 26'dan itibaren), diğerleri yok sayılır. Eski `codeyzer.mlkem-anahtari` deposu okunmaz.
struct KemKey {
    static let storeName = "kem-anahtarlari"
    let alg: String
    /// Ham açık anahtar: karma mühürün bağlamına özetiyle girer.
    let publicKey: Data
    let decapsulate: (Data) throws -> Data

    /// Deponun kullanılabilir anahtarları; okunamayan depo anahtarsızdır, açılamayan öğe (boyutu ya da çifti tutmayan,
    /// algoritması bilinmeyen) anahtar sayılmaz.
    static func store(json: String, keysJson: String) -> [KemKey] {
        guard let plaintext = try? VaultCrypto.openBlob(name: storeName, json: json, keysJson: keysJson),
              let object = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any], (object["v"] as? Int) == 1,
              let keys = object["keys"] as? [Any] else { return [] }
        var opened: [KemKey] = []
        for case let item as [String: Any] in keys {
            guard let alg = item["alg"] as? String, !opened.contains(where: { $0.alg == alg }),
                  let seed = (item["seed"] as? String).flatMap(Base64URL.decode),
                  let publicKey = (item["publicKey"] as? String).flatMap(Base64URL.decode),
                  let key = try? KemKey(alg: alg, seed: seed, publicKey: publicKey) else { continue }
            opened.append(key)
        }
        return opened
    }

    /// Tohum (ML-KEM'de d ‖ z, 64 bayt) ve ham açık anahtar. Boyutu algoritmanınkiyle tutmayan çift anahtar sayılmaz.
    init(alg: String, seed: Data, publicKey: Data) throws {
        guard #available(iOS 26.0, macOS 26.0, *) else { throw PostaFailure.unreadable }
        // Açık anahtar verilince CryptoKit tohumdan türeyenle karşılaştırır: uyuşmayan çift reddedilir
        decapsulate = try MlKem.decapsulator(alg: alg, seed: seed, publicKey: publicKey)
        self.alg = alg
        self.publicKey = publicKey
    }
}

// MARK: - Keşif

/// src/core/discovery.ts: ilan, her eş için o döneme ait kısa bir HMAC etiketi taşır; saat kaymasına karşı komşu dönemler
/// de kabul edilir.
public enum Discovery {
    public static let epochMilliseconds: Double = 10 * 60 * 1000
    private static let context = "codeyzer-discovery-v1"
    private static let tagLength = 11
    private static let maxTags = 64

    public static func epoch(at date: Date) -> Int {
        Int((date.timeIntervalSince1970 * 1000 / epochMilliseconds).rounded(.down))
    }

    public static func tag(key: Data, epoch: Int) -> String {
        let message = Data(CanonicalJSON.string([context, "tag", epoch]).utf8)
        let mac = HMAC<SHA256>.authenticationCode(for: message, using: SymmetricKey(data: key))
        return Base64URL.encode(Data(mac).prefix(8))
    }

    /// İlanın hangi eşe ait olduğunu bulur; tanınmayan ya da bozuk ilanda nil.
    public static func identify(txt: [String: String], peers: [PeerSecret], at date: Date) -> PeerSecret? {
        let advertised = tags(txt)
        guard !advertised.isEmpty else { return nil }
        let current = epoch(at: date)
        return peers.first { peer in
            [current, current - 1, current + 1].contains { advertised.contains(tag(key: peer.discovery, epoch: $0)) }
        }
    }

    static func tags(_ txt: [String: String]) -> Set<String> {
        var tags = Set<String>()
        guard txt["v"] == "1" else { return tags }
        for (key, value) in txt where key.range(of: "^t[0-9]{1,2}$", options: .regularExpression) != nil && value.count % tagLength == 0 {
            var start = value.startIndex
            while start < value.endIndex, tags.count < maxTags {
                let end = value.index(start, offsetBy: tagLength)
                tags.insert(String(value[start..<end]))
                start = end
            }
        }
        return tags
    }
}

// MARK: - Posta çerçevesi

/// src/core/post.ts: eşler arası posta anahtarıyla AES-256-GCM. İsteğin AAD'si ["codeyzer-posta-v1",1,"istek"],
/// cevabınki ["codeyzer-posta-v1",1,"cevap",id]: cevap isteğe bağlıdır.
public enum PostFrame {
    private static let context = "codeyzer-posta-v1"

    /// İsteği mühürler: taşıma katmanına gidecek JSON ve cevabı açarken gereken istek kimliği.
    public static func sealRequest(key: Data, from: String, request: [String: Any]) throws -> (body: String, id: String) {
        let id = Base64URL.encode(SymmetricKey(size: .bits128).withUnsafeBytes { Data($0) })
        var payload = request
        payload["id"] = id
        payload["from"] = from
        let plaintext = try JSONSerialization.data(withJSONObject: payload)
        let box = try AES.GCM.seal(plaintext, using: SymmetricKey(data: key), authenticating: aad([context, 1, "istek"]))
        let frame = try JSONSerialization.data(withJSONObject: ["v": 1, "posta": Base64URL.encode(pack(box))])
        return (String(decoding: frame, as: UTF8.self), id)
    }

    /// Cevabı açar; başka bir isteğin cevabı ya da kurcalanmış çerçeve reddedilir.
    public static func openReply(key: Data, id: String, frame: Any?) throws -> [String: Any] {
        guard let object = frame as? [String: Any], (object["v"] as? Int) == 1, let posta = object["posta"] as? String,
              let packed = Base64URL.decode(posta) else { throw PostaFailure.unreadable }
        let plaintext = try unpackAndOpen(packed, key: SymmetricKey(data: key), aad: aad([context, 1, "cevap", id]))
        guard let reply = try JSONSerialization.jsonObject(with: plaintext) as? [String: Any] else { throw PostaFailure.unreadable }
        return reply
    }
}

/// Posta istekleri (src/core/post.ts): uygulamanın ve Android'in kurduğuyla birebir aynı (test-verileri/posta).
public enum PostRequests {
    /// "Ayrılıyorum" (AWAY_REQUEST): mektupsuz, kısa özetsiz `birak`, `away: true`. Arka plan işi bir eşle konuşmayı bitirince
    /// gönderir: eş bu cihazı hemen bağlı saymaz olur, kartındaki "Bağlı" kalkar (POSTA_VE_BULUT.md 3.8 › Kart). Önceki sürüm
    /// alanı tanımaz, yoklama sayar.
    public static var away: [String: Any] { ["type": "birak", "letters": [Any](), "away": true] }

    /// Arka plan işinin konuşma sonundaki ayrılıyorumu: yalnız eş cevap verdiyse ve uygulama o an önde değilse (iş sürerken
    /// uygulama açıldıysa arayüz eşle konuşuyordur, geç giden ayrılıyorum eşin kartındaki "Bağlı"yı kaldırırdı; 27 Aralık 2026
    /// incelemesi, bulgu G). Ortak örnek test-verileri/posta/ayriliyorum.json › arkaPlanIsi.
    public static func farewell(answered: Bool, foreground: Bool) -> [String: Any]? {
        answered && !foreground ? away : nil
    }
}

// MARK: - Zarf ve mektup

/// src/core/crypto/envelope.ts › openEnvelope: { v: 1, epk, kem?: [{ alg, ct }], sid, ct, sg?: [{ alg, sig }] } (KARMA_MUHUR.md
/// 3.14). Önce gönderen bilgisi açılır ve güvenilir listede aranır, sonra içerik. Karma mühürde her KEM'in ortak sırrı da
/// anahtarlara katılır; algoritmanın adı ile şifreli metnin ve alıcının o algoritmadaki açık anahtarının SHA-256 özetleri
/// bağlamaya girer: zarftaki her KEM için alıcının anahtarı olmalı. Göndericinin bilinen bir imza algoritmasındaki anahtarı
/// biliniyorsa ve alıcı o algoritmayı destekliyorsa zarfın o algoritmadaki imzası (sg, içeriğin anahtarıyla şifreli) şarttır
/// ve zarfın açık parçalarına, iki cihaza, alıcının anahtarlarına, algoritmanın adına ve içeriğin özetine karşı doğrulanır;
/// diğer imzalar (bilinmeyen algoritmanın ya da anahtarı bilinmeyen) açılmaz, yok sayılır. Listeler AlgorithmList'in genel
/// biçim kurallarına uymalı.
public enum Envelope {
    private static let context = "codeyzer-envelope-v1"
    private static let signatureLabel = "sg"

    public static func open(_ envelope: Any?, recipient: DeviceKeys, trusted: [DevicePublicInfo]) throws -> (sender: DevicePublicInfo, plaintext: Data) {
        // Biçim: eski biçimin `sg` metni hatadır, `kct`'si bilinmeyen alandır (zarf açılamaz)
        guard let object = envelope as? [String: Any], (object["v"] as? Int) == 1,
              let epk = object["epk"] as? String, let sid = object["sid"] as? String, let ct = object["ct"] as? String,
              let ephemeralRaw = Base64URL.decode(epk), let sidPacked = Base64URL.decode(sid), let ctPacked = Base64URL.decode(ct),
              let kems = try? AlgorithmList.parse(object["kem"], AlgorithmList.envelopeKem),
              let signatures = try? AlgorithmList.parse(object[signatureLabel], AlgorithmList.envelopeSignatures)
        else { throw PostaFailure.unreadable }
        do {
            let ephemeral = try P256.KeyAgreement.PublicKey(x963Representation: ephemeralRaw)
            let es = try recipient.ecdh.sharedSecretFromKeyAgreement(with: ephemeral).withUnsafeBytes { Data($0) }
            var exchanged: [Any] = [epk]
            var recipientKeys: [Any] = [recipient.ecdhPublicKey]
            var kss = Data()
            for entry in kems {
                // Bilinmeyen KEM ya da başka adla yazılmış şifreli metin: alıcının o algoritmada anahtarı yok, açılmaz
                guard let kem = recipient.kemKeys[entry.alg] else { throw PostaFailure.unreadable }
                kss += try kem.decapsulate(entry.value)
                exchanged += [entry.alg, digest(entry.value)]
                recipientKeys += [entry.alg, digest(kem.publicKey)]
            }
            let senderKey = hkdf(es + kss, info: [context, "sender"] + exchanged + recipientKeys)
            let claimedData = try unpackAndOpen(sidPacked, key: senderKey, aad: aad([context, 1] + exchanged))
            guard let claimed = DevicePublicInfo(json: try JSONSerialization.jsonObject(with: claimedData)),
                  let sender = trusted.first(where: { $0.deviceId == claimed.deviceId }), sender.sameKeys(claimed),
                  let senderRaw = Base64URL.decode(sender.ecdhPublicKey) else { throw PostaFailure.untrusted }
            let ss = try recipient.ecdh.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PublicKey(x963Representation: senderRaw))
                .withUnsafeBytes { Data($0) }
            let payloadKey = hkdf(
                es + ss + kss,
                info: [context, "payload"] + exchanged + [sender.deviceId, sender.ecdhPublicKey, recipient.deviceId] + recipientKeys
            )
            let plaintext = try unpackAndOpen(ctPacked, key: payloadKey, aad: aad([context, 1] + exchanged + [sid]))
            // Göndericinin anahtarı bilinen her imza algoritması için imza şart: silinmiş, değiştirilmiş ya da başka anahtarla
            // atılmış imza reddedilir. iOS 26'dan eskide ML-DSA yok: uygulama da doğrulayamaz, klasik yetinir.
            if #available(iOS 26.0, macOS 26.0, *) {
                for (alg, publicKey) in sender.signatureKeys where MlDsa.supports(alg) {
                    guard let entry = signatures.first(where: { $0.alg == alg }) else { throw PostaFailure.unreadable }
                    let signature = try unpackAndOpen(
                        entry.value, key: payloadKey, aad: aad([context, 1] + exchanged + [sid, signatureLabel, alg])
                    )
                    let transcript = Data(CanonicalJSON.string(
                        [context, signatureLabel, alg] + exchanged + [sender.deviceId, recipient.deviceId] + recipientKeys + [digest(plaintext)]
                    ).utf8)
                    guard try MlDsa.verify(alg: alg, publicKey: publicKey, signature: signature, message: transcript) else {
                        throw PostaFailure.unreadable
                    }
                }
            }
            return (sender, plaintext)
        } catch PostaFailure.untrusted {
            throw PostaFailure.untrusted
        } catch {
            throw PostaFailure.unreadable
        }
    }

    private static func digest(_ data: Data) -> String {
        Base64URL.encode(Data(SHA256.hash(data: data)))
    }

    private static func hkdf(_ inputKeyMaterial: Data, info: [Any]) -> SymmetricKey {
        HKDF<SHA256>.deriveKey(
            inputKeyMaterial: SymmetricKey(data: inputKeyMaterial),
            salt: Data(),
            info: Data(CanonicalJSON.string(info).utf8),
            outputByteCount: 32
        )
    }
}

/// Mektuptaki bir kayıt: silme işareti ya da liste bilgisi (gizli alanlar yok; seçilince UpdateLetter.credential ile).
public struct LetterRecord {
    public let id: String
    public let hlc: String
    public let deleted: Bool
    public let entry: VaultEntry?
}

/// Tek yönlü güncelleme (src/core/sync/SyncEngine.ts › sealUpdate): { type: "update", records, ops, sentAt }. Mektup kaydın
/// tam içeriğini taşır: liste için yalnız liste bilgisi alınır, gizli alanlar seçilen kayıt için mektup yeniden açılarak.
public enum UpdateLetter {
    public static func records(_ plaintext: Data) throws -> [LetterRecord] {
        try raw(plaintext).compactMap { record in
            guard let id = record["id"] as? String, let hlc = record["hlc"] as? String, let deleted = record["deleted"] as? Bool
            else { return nil }
            if deleted { return LetterRecord(id: id, hlc: hlc, deleted: true, entry: nil) }
            guard let payload = record["payload"] as? [String: Any],
                  let entry = VaultCrypto.entry(id: id, hlc: hlc, payload: payload) else { return nil }
            return LetterRecord(id: id, hlc: hlc, deleted: false, entry: entry)
        }
    }

    /// Mektuptaki tek kaydın gizli alanları (kimliği ve damgası listedekiyle aynı olan); yoksa nil.
    public static func credential(id: String, hlc: String, in plaintext: Data) throws -> VaultCredential? {
        let record = try raw(plaintext).last { $0["id"] as? String == id && $0["hlc"] as? String == hlc && $0["deleted"] as? Bool == false }
        return record.flatMap { VaultCredential.from(data: ($0["payload"] as? [String: Any])?["data"], id: id, hlc: hlc) }
    }

    private static func raw(_ plaintext: Data) throws -> [[String: Any]] {
        guard let message = try? JSONSerialization.jsonObject(with: plaintext) as? [String: Any],
              message["type"] as? String == "update",
              let records = message["records"] as? [[String: Any]] else { throw PostaFailure.unreadable }
        return records
    }
}

/// Kasadaki kayıtlar ile mektuplardakiler: her kayıt için son yazan kazanır (src/core/sync/merge.ts).
public enum VaultMerge {
    /// - index: kayıt deposundaki her kaydın (silinenler dahil) damgası.
    public static func merge(local: [VaultEntry], index: [String: String], letters: [LetterRecord]) -> [VaultEntry] {
        var byId = Dictionary(local.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        for (id, record) in winners(index: index, letters: letters) {
            if record.deleted {
                byId.removeValue(forKey: id)
            } else if let entry = record.entry {
                byId[id] = entry
            }
        }
        return Array(byId.values)
    }

    /// Kasadakini ezen mektup kayıtları (kimlik başına en yenisi; kasadaki damga ondan eskiyse).
    public static func winners(index: [String: String], letters: [LetterRecord]) -> [String: LetterRecord] {
        var newest: [String: LetterRecord] = [:]
        for record in letters where newest[record.id].map({ record.hlc > $0.hlc }) ?? true {
            newest[record.id] = record
        }
        return newest.filter { id, record in index[id].map { $0 < record.hlc } ?? true }
    }
}

// MARK: - Ortak

/// WebCrypto biçimi: iv (12 bayt) ‖ şifreli metin ‖ etiket (16 bayt).
private func pack(_ box: AES.GCM.SealedBox) -> Data {
    Data(box.nonce) + box.ciphertext + box.tag
}

private func unpackAndOpen(_ packed: Data, key: SymmetricKey, aad: Data) throws -> Data {
    let bytes = Data(packed)
    guard bytes.count > 12 + 16 else { throw PostaFailure.unreadable }
    let box = try AES.GCM.SealedBox(
        nonce: AES.GCM.Nonce(data: bytes.prefix(12)),
        ciphertext: bytes.dropFirst(12).dropLast(16),
        tag: bytes.suffix(16)
    )
    return try AES.GCM.open(box, using: key, authenticating: aad)
}

private func aad(_ parts: [Any]) -> Data {
    Data(CanonicalJSON.string(parts).utf8)
}
