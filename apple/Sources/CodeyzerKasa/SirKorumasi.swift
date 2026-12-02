import Foundation

/// Anahtar zincirindeki bir sır: değeri ve okunmasının doğrulamaya (Face ID, Touch ID ya da cihaz parolası) bağlı olup
/// olmadığı.
public struct SecretItem: Equatable {
    public let value: String
    public let protected: Bool

    public init(value: String, protected: Bool) {
        self.value = value
        self.protected = protected
    }
}

/// Sırların durduğu yer: iPhone'da Anahtar Zinciri (`VaultStore`), testlerde bellek.
public protocol SecretItems {
    /// Öğeyi okur (doğrulamaya bağlıysa sistem sorar); yoksa nil, reddedilirse hata.
    func read(_ account: String) throws -> SecretItem?
    /// Doğrulamaya bağlı yeni öğe ekler; aynı adda öğe varsa hata.
    func addProtected(_ account: String, value: String) throws
    /// Öğeyi siler; öğe yoksa hata değildir.
    func delete(_ account: String) throws
}

/// Kasa cihaz parolası yokken kurulduysa anahtarları doğrulamasız öğededir ve sonradan kurulan parola onları korumaz
/// (inceleme bulgusu G4): kilit açılışında sır doğrulamaya bağlı yeni öğeye taşınır. Anahtar Zinciri öğenin erişim
/// denetimini yerinde güvenle değiştirmez; öğe silinip yeniden eklenir. Arada süreç ölürse sır kaybolmasın diye önce
/// korumalı bir kopya yazılır, asıl öğe ondan sonra silinir: her an sır asıl öğede ya da kopyada durur. Okuma asıl öğe
/// yoksa kopyaya bakar.
public enum SecretProtection {
    public static func copyAccount(of account: String) -> String { "\(account).korumali" }

    /// Öğe doğrulamasız ve cihazda artık parola var.
    public static func needsProtection(_ item: SecretItem, passcodeSet: Bool) -> Bool {
        passcodeSet && !item.protected
    }

    /// Sırrı okur. Asıl öğe yoksa korumaya alma yarıda kalmıştır: kopyadan okunur, asıl öğe yerine konur (konamazsa
    /// kopya durur, sonraki okuma yeniden dener).
    public static func load(_ account: String, from items: SecretItems) throws -> SecretItem? {
        if let item = try items.read(account) { return item }
        let copy = copyAccount(of: account)
        guard let item = try items.read(copy) else { return nil }
        if (try? items.addProtected(account, value: item.value)) != nil {
            try? items.delete(copy)
        }
        return item
    }

    /// Sırrı doğrulamaya bağlı öğeye taşır.
    public static func protect(_ account: String, value: String, in items: SecretItems) throws {
        let copy = copyAccount(of: account)
        // Önceki yarım kalan denemenin kopyası: asıl öğe durduğu için silinebilir
        try? items.delete(copy)
        try items.addProtected(copy, value: value)
        try items.delete(account)
        try items.addProtected(account, value: value)
        // Kalırsa zararsız (aynı sır, aynı koruma); kasa silinince ve yeniden yazılınca o da silinir
        try? items.delete(copy)
    }

    /// Kasa silinirken: asıl öğe ve yarım kalmış kopya.
    public static func remove(_ account: String, from items: SecretItems) throws {
        try items.delete(account)
        try items.delete(copyAccount(of: account))
    }
}
