import Foundation

/// iPhone otomatik doldurma listesine girecek hesaplar (Mac uzantısıyla aynı kural: hasPassword, hasCode). Parola
/// isteğinde parolası olanlar: parolasız kayıt (yalnız doğrulama kodu ya da kullanıcı adı olan) seçilince boş parola
/// doluyordu (inceleme bulgusu O13); geçiş anahtarı olanlar ayrı bölümde. Doğrulama kodu isteğinde kodu olanlar, metin
/// eklemede (iOS 18) yazılacak bir şeyi olanlar. Liste yalnız liste bilgisini tutar (kod anahtarı listede yoktur): kodu
/// okunamayan kayıt listede görünür, seçilince "kodu okunamadı" denir.
public enum AutofillListContent {
    public enum Request {
        case password, code, text
    }

    public static func usable(_ entries: [VaultEntry], for request: Request) -> [VaultEntry] {
        switch request {
        case .password: return entries.filter(\.hasPassword)
        case .code: return entries.filter(\.hasOtp)
        case .text: return entries.filter { !$0.username.isEmpty || $0.hasPassword || $0.hasOtp }
        }
    }
}
