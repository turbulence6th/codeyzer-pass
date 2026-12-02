import CodeyzerKasa
import Foundation
import LocalAuthentication
import Security

/// Uygulama ile otomatik doldurma uzantısının paylaştığı kasa erişimi.
/// - Kayıtlar App Group klasöründe dosyalardadır; içerikleri zaten yerel kasa anahtarıyla şifrelidir (VaultApp).
/// - Cihaz anahtarları Anahtar Zinciri'ndedir. Cihazda parola varsa öğe kullanıcı varlığına bağlanır: okumak için
///   işletim sistemi Face ID / Touch ID ya da cihaz parolası ister; anahtar bu doğrulama olmadan çıkmaz. Kasa parola
///   yokken kurulduysa parola kurulduktan sonraki ilk kilit açılışında öğe doğrulamaya bağlanır (`protectIfNeeded`).
/// - Erişim grubu verilmez: yeni öğe entitlements'taki ilk anahtar zinciri grubuna (uygulama ve uzantı ortak) yazılır.
enum VaultStore {
    static let appGroup = "group.com.codeyzer.pass.v4"
    private static let keychainService = "com.codeyzer.pass.kasa"

    enum Failure: LocalizedError {
        case denied
        case noAppGroup
        case invalidKey
        case keychain(OSStatus)

        var errorDescription: String? {
            switch self {
            case .denied: return "Kimlik doğrulanamadı."
            case .noAppGroup: return "Uygulama grubu klasörüne erişilemedi."
            case .invalidKey: return "Geçersiz depo anahtarı."
            case let .keychain(status): return "Anahtar zinciri hatası (\(status))."
            }
        }
    }

    // MARK: - Dosyalar

    static func read(_ key: String) throws -> String? {
        let url = try fileURL(key)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try String(contentsOf: url, encoding: .utf8)
    }

    static func write(_ key: String, _ value: String) throws {
        try Data(value.utf8).write(to: fileURL(key), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static func remove(_ key: String) throws {
        let url = try fileURL(key)
        if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
    }

    /// Uygulama ile uzantının birlikte yazdığı dosya (gelen kutusu): okuma, değiştirme ve yazma süreçler arası kilitle
    /// tek iştir (CodeyzerKasa.LockedFile; inceleme bulgusu O3).
    static func lockedFile(_ key: String) throws -> LockedFile {
        LockedFile(url: try fileURL(key))
    }

    /// Depoların klasörü: App Group'ta, uygulama ile uzantı ortak.
    static func directory() throws -> URL {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else {
            throw Failure.noAppGroup
        }
        let directory = container.appendingPathComponent("Library/Application Support/Kasa", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    private static func fileURL(_ key: String) throws -> URL {
        guard key.range(of: "^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$", options: .regularExpression) != nil else {
            throw Failure.invalidKey
        }
        return try directory().appendingPathComponent(key, isDirectory: false)
    }

    // MARK: - Anahtar Zinciri

    /// "face" | "fingerprint" | "biometric" | "passcode" | "none" (SecretStore.UnlockMethod)
    static func unlockMethod() -> String {
        let context = LAContext()
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) {
            switch context.biometryType {
            case .faceID: return "face"
            case .touchID: return "fingerprint"
            default: return "biometric"
            }
        }
        return context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) ? "passcode" : "none"
    }

    /// Doğrulama penceresi açılabileceği için ana iş parçacığında çağrılmamalı.
    static func loadSecret(_ key: String, reason: String) throws -> String? {
        try loadSecretItem(key, reason: reason)?.value
    }

    /// Sır ve doğrulamaya bağlı olup olmadığı. Korumaya alma yarıda kaldıysa sır kopyadan okunur (SecretProtection).
    static func loadSecretItem(_ key: String, reason: String) throws -> SecretItem? {
        let context = LAContext()
        context.localizedReason = reason
        return try SecretProtection.load(key, from: KeychainItems(context: context))
    }

    /// Kasa cihaz parolası yokken kurulduysa sır doğrulamasız öğededir; sonradan kurulan parola onu korumaz. Parola
    /// artık varsa sır doğrulamaya bağlı öğeye taşınır (inceleme bulgusu G4). Kilit açıldıktan sonra çağrılır;
    /// başarısızsa sır yerinde kalır, sonraki açılış yeniden dener.
    static func protectIfNeeded(_ key: String, _ item: SecretItem) {
        guard SecretProtection.needsProtection(item, passcodeSet: passcodeSet()) else { return }
        try? SecretProtection.protect(key, value: item.value, in: KeychainItems(context: nil))
    }

    /// Doğrulamasız sır (ağ sırları: keşif ve posta anahtarları): kasa kilitliyken ve arka planda da okunur.
    /// Pencere hiç açılmaz; öğe erişim denetimliyse (kasa anahtarları) okuma başarısız olur.
    static func loadBackgroundSecret(_ key: String) throws -> String? {
        let context = LAContext()
        context.interactionNotAllowed = true
        var query = baseQuery(key)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecUseAuthenticationContext as String] = context

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        switch status {
        case errSecSuccess:
            guard let data = item as? Data, let value = String(data: data, encoding: .utf8) else {
                throw Failure.keychain(errSecDecode)
            }
            return value
        case errSecItemNotFound:
            return nil
        default:
            throw Failure.keychain(status)
        }
    }

    /// background: cihazın ilk kilit açılışından sonra doğrulamasız okunan öğe (sadece ağ sırları için).
    static func saveSecret(_ key: String, _ value: String, background: Bool = false) throws {
        var query = baseQuery(key)
        // Silmek doğrulama istemez; öğe her yazımda erişim denetimiyle yeniden oluşturulur. Yarım kalmış korumaya almanın
        // kopyası da gider: eski sır yeni kasanın yerine okunmasın.
        SecItemDelete(query as CFDictionary)
        if !background { SecItemDelete(baseQuery(SecretProtection.copyAccount(of: key)) as CFDictionary) }
        query[kSecValueData as String] = Data(value.utf8)
        if background {
            query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        } else if let access = userPresenceAccess() {
            query[kSecAttrAccessControl as String] = access
        } else {
            query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        }
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else { throw Failure.keychain(status) }
    }

    static func removeSecret(_ key: String) throws {
        try SecretProtection.remove(key, from: KeychainItems(context: nil))
    }

    private static func passcodeSet() -> Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
    }

    /// Cihazda parola varsa: sadece bu cihazda, parola kaldırılırsa silinir, okumak kullanıcı doğrulaması ister.
    /// Parola yoksa (ör. simülatör) erişim denetimi kurulamaz; öğe yine sadece bu cihazda ve kilit açıkken okunur.
    private static func userPresenceAccess() -> SecAccessControl? {
        guard passcodeSet() else { return nil }
        return SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil)
    }

    /// SecretProtection'ın Anahtar Zinciri karşılığı. context: okumada doğrulama penceresinin metni.
    private struct KeychainItems: SecretItems {
        let context: LAContext?

        func read(_ account: String) throws -> SecretItem? {
            var query = baseQuery(account)
            query[kSecReturnData as String] = true
            query[kSecReturnAttributes as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            if let context { query[kSecUseAuthenticationContext as String] = context }

            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            switch status {
            case errSecSuccess:
                guard let attributes = result as? [String: Any], let data = attributes[kSecValueData as String] as? Data,
                      let value = String(data: data, encoding: .utf8)
                else { throw Failure.keychain(errSecDecode) }
                // Doğrulamasız öğe yalnız cihazda parola yokken yazılır (saveSecret); başka her erişim sınıfı korumalı
                // sayılır, ona dokunulmaz
                let accessible = attributes[kSecAttrAccessible as String] as? String
                return SecretItem(value: value, protected: accessible != (kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String))
            case errSecItemNotFound:
                return nil
            case errSecUserCanceled, errSecAuthFailed:
                throw Failure.denied
            default:
                throw Failure.keychain(status)
            }
        }

        func addProtected(_ account: String, value: String) throws {
            guard let access = userPresenceAccess() else { throw Failure.keychain(errSecNotAvailable) }
            var query = baseQuery(account)
            query[kSecValueData as String] = Data(value.utf8)
            query[kSecAttrAccessControl as String] = access
            let status = SecItemAdd(query as CFDictionary, nil)
            guard status == errSecSuccess else { throw Failure.keychain(status) }
        }

        func delete(_ account: String) throws {
            let status = SecItemDelete(baseQuery(account) as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.keychain(status) }
        }
    }

    private static func baseQuery(_ key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: key,
            kSecAttrSynchronizable as String: false,
        ]
    }
}
