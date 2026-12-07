import CodeyzerKasa
import Foundation

/// Kasayı sadece okur: cihaz anahtarı Anahtar Zinciri'nden (doğrulamayla), şifreli kayıtlar App Group'tan gelir;
/// çözme ortak pakettedir (apple/Sources/CodeyzerKasa). Listede yalnız liste bilgisi durur (VaultEntry: başlık, site,
/// kullanıcı adı, parola ve kod var mı, geçiş anahtarının açık alanları); parola, kod anahtarı ve geçiş anahtarının özel
/// anahtarı kullanıcı bir hesabı seçince yalnız o kayıt için çözülür (Vault.credential(for:in:)).
enum VaultReader {
    static let recordsKey = "codeyzer.kayitlar"
    static let keysKey = "codeyzer.anahtarlar"
    /// Karma mühürlü mektuplar için KEM anahtarları (bugün ML-KEM-1024; kasa anahtarıyla şifreli, uygulama yazar; KemKey).
    static let kemKey = "codeyzer.kem-anahtarlari"
    /// Bu uzantının oluşturduğu, uygulamanın henüz kayda yazmadığı geçiş anahtarları (kasa anahtarıyla şifreli).
    static let pendingPasskeysKey = "codeyzer.\(PendingPasskeys.storeName)"

    enum Failure: LocalizedError {
        case noVault

        var errorDescription: String? {
            Loc.t("Bu cihazda henüz kasa yok.")
        }
    }

    /// Kasa ile gelen kutusunun birleşik listesi ve mektuptan gelen kayıtların zarfları (kimlik → mühürlü zarf): mektuptan
    /// gelen hesap seçilince yalnız o zarf yeniden açılır, o kayıt alınır. Zarflar mühürlüdür, liste gizli alan taşımaz.
    struct Merged {
        let entries: [VaultEntry]
        let letters: [String: Any]

        static let empty = Merged(entries: [], letters: [:])
    }

    /// Kasanın liste bilgisi ve mektupları açmak için cihazın anahtarları: sadece uzantı açıkken bellekte durur.
    struct Vault {
        let local: [VaultEntry]
        /// Kayıt deposundaki her kaydın (silinenler dahil) damgası: mektuplarla son yazan kazanır.
        let index: [String: String]
        let keys: DeviceKeys?
        /// Ağ sırları (bu cihazın kimliği, eşlerin keşif ve posta anahtarları; uygulama imzalı cihaz listesinden yazar):
        /// mektup çekenler de bunu kullanır, Anahtar Zinciri bir kez okunur.
        let secrets: NetworkSecrets?
        /// Mektup gönderebilecek cihazlar (ağ sırlarındaki eşler).
        var trusted: [DevicePublicInfo] {
            secrets?.peers.map(\.info) ?? []
        }
        /// Kasa anahtarı (seçilen kaydı çözmek ve geçiş anahtarı oluşturulunca bekleme deposunu şifrelemek için); sadece
        /// uzantı açıkken bellekte.
        let keysJson: String
        /// Kayıt deposunun açıldığı anki şifreli hali: seçilen tek kayıt buradan çözülür (liste ile seçilen aynı sürümden).
        let recordsJson: String?
        /// Bekleme deposunun şifreli hali (kayda henüz yazılmamış geçiş anahtarları ve kullanıcının onlar için seçtiği
        /// kayıtlar): listede anahtarın açık alanları, özel anahtar imzalanacağı an buradan.
        let pendingJson: String?

        /// Kasa ile gelen kutusundaki mektuplar birleşik: diğer cihazlarda yapılıp uygulama henüz açılmadan gelenler de
        /// görünür. Açılamayan ya da güvenilmeyen göndericinin mektubu yok sayılır. Kayda henüz yazılmamış geçiş
        /// anahtarı kullanıcının seçtiği kayıtta, seçim yoksa ayrı hesap olarak görünür (PendingPasskeys.merge).
        /// Gelen kutusundaki her zarf açılır, yalnız liste bilgisi alınır, düz metin sıfırlanır: kilit açılınca ve mektup
        /// gelince bir kez, ana iş parçacığında değil.
        func merged() -> Merged {
            var entries = local
            var letters: [String: Any] = [:]
            if let keys {
                let trusted = trusted
                var records: [LetterRecord] = []
                // Kaydın en yeni sürümünü taşıyan zarf
                var sources: [String: (hlc: String, envelope: Any)] = [:]
                for envelope in Inbox.letters() {
                    guard var plaintext = try? Envelope.open(envelope, recipient: keys, trusted: trusted).plaintext else { continue }
                    let opened = (try? UpdateLetter.records(plaintext)) ?? []
                    VaultCrypto.wipe(&plaintext)
                    for record in opened where !record.deleted && (sources[record.id].map { record.hlc > $0.hlc } ?? true) {
                        sources[record.id] = (record.hlc, envelope)
                    }
                    records += opened
                }
                if !records.isEmpty {
                    entries = VaultMerge.merge(local: local, index: index, letters: records)
                    for (id, record) in VaultMerge.winners(index: index, letters: records) where !record.deleted {
                        if let source = sources[id], source.hlc == record.hlc { letters[id] = source.envelope }
                    }
                }
            }
            let pending = PendingPasskeys.decode(json: pendingJson, keysJson: keysJson)
            return Merged(entries: PendingPasskeys.merge(entries, pending: pending), letters: letters)
        }

        /// Seçilen hesabın gizli alanları: yalnız o kayıt çözülür. Mektuptan gelen kayıtta o zarf yeniden açılır; kayda henüz
        /// yazılmamış geçiş anahtarı bekleme deposundan alınır. Düz metin kullanıldıktan sonra sıfırlanır. Kayıt okunamazsa
        /// (tam içeriği bozuk, özeti sağlam) hata.
        func credential(for entry: VaultEntry, in merged: Merged) throws -> VaultCredential {
            let pending = PendingPasskeys.decode(json: pendingJson, keysJson: keysJson)
            return try PendingPasskeys.credential(for: entry, pending: pending) {
                guard let envelope = merged.letters[entry.id] else {
                    return try VaultCrypto.credential(id: entry.id, keysJson: keysJson, recordsJson: recordsJson)
                }
                guard let keys else { throw VaultCrypto.Failure.unreadable }
                var plaintext = try Envelope.open(envelope, recipient: keys, trusted: trusted).plaintext
                defer { VaultCrypto.wipe(&plaintext) }
                guard let credential = try UpdateLetter.credential(id: entry.id, hlc: entry.hlc, in: plaintext) else {
                    throw VaultCrypto.Failure.unreadable
                }
                return credential
            }
        }
    }

    /// Doğrulama penceresi açılabileceği için ana iş parçacığında çağrılmamalı.
    static func load(reason: String) throws -> Vault {
        guard let keysJson = try VaultStore.loadSecret(keysKey, reason: reason) else { throw Failure.noVault }
        let recordsJson = try VaultStore.read(recordsKey)
        return Vault(
            local: try VaultCrypto.entries(keysJson: keysJson, recordsJson: recordsJson),
            index: VaultCrypto.index(recordsJson: recordsJson),
            keys: try? DeviceKeys(keysJson: keysJson, kemJson: try? VaultStore.read(kemKey)),
            secrets: PostaFetcher.loadSecrets(),
            keysJson: keysJson,
            recordsJson: recordsJson,
            pendingJson: try? VaultStore.read(pendingPasskeysKey)
        )
    }

    /// Yeni geçiş anahtarını bekleme deposuna ekler; uygulama kilit açılınca kayda yazar ve eşitler. `target`: kullanıcının
    /// seçtiği kayıt (kayıt kimliği ya da PendingPasskeys.newRecord); sorulmadıysa nil, uygulama olağan kuralla yazar.
    static func addPending(_ passkey: StoredPasskey, target: String?, keysJson: String) throws {
        var contents = PendingPasskeys.decode(json: try VaultStore.read(pendingPasskeysKey), keysJson: keysJson)
        contents.passkeys.append(passkey)
        if let target { contents.targets[passkey.credentialId] = target }
        try VaultStore.write(pendingPasskeysKey, PendingPasskeys.encode(contents, keysJson: keysJson))
    }
}
