import Foundation

/// iPhone uzantısının hızlı yazma önerilerine mektupla gelen değişiklik (inceleme bulgusu O13). Uygulama kilit açılınca
/// bütün önerileri kasadan yeniden yazar; uzantı o zamana kadar mektupla gelenleri yazar. Önceden yalnız kasada olmayan
/// kayıtlar ekleniyordu: mektupla değişen kaydın (kullanıcı adı, site) eski önerisi kalıyor, yenisi yazılmıyor; mektupla
/// silinen kaydın önerisi kalıyordu.
public enum SuggestionUpdate {
    /// local: kasadaki kayıtlar (uygulamanın yazdığı öneriler bunlardandır), merged: mektuplarla birleşmiş liste (silinen
    /// kayıt yok). remove: önerisi kalkacak kayıtların kasadaki hali (değişen ve silinen), add: önerisi yazılacaklar (yeni ve
    /// değişen).
    public static func between(local: [VaultEntry], merged: [VaultEntry]) -> (remove: [VaultEntry], add: [VaultEntry]) {
        let before = Dictionary(local.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let after = Set(merged.map(\.id))
        var remove: [VaultEntry] = []
        var add: [VaultEntry] = []
        for credential in merged {
            guard let old = before[credential.id] else {
                add.append(credential)
                continue
            }
            if !sameSuggestion(old, credential) {
                remove.append(old)
                add.append(credential)
            }
        }
        remove += local.filter { !after.contains($0.id) }
        return (remove, add)
    }

    /// Öneriye giren alanlar aynı mı: site (adresten), kullanıcı adı, parolanın ve kodun olup olmadığı, etiket
    /// (başlık), geçiş anahtarının açık alanları. Yalnız parola ya da kod anahtarı değiştiyse öneri değişmez (liste bilgisi
    /// gizli alanları taşımaz).
    static func sameSuggestion(_ old: VaultEntry, _ new: VaultEntry) -> Bool {
        old.host == new.host && old.username == new.username && old.title == new.title &&
            old.hasPassword == new.hasPassword && old.hasOtp == new.hasOtp && old.passkey == new.passkey
    }
}
