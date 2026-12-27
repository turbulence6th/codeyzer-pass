import CodeyzerBulut
import CodeyzerKasa
import Foundation

/// iCloud posta kutusundaki mektupları gelen kutusuna alır ve iCloud'da "alındı" diye işaretler (POSTA_VE_BULUT.md 3.12 ›
/// Alındı işareti; kasa açılınca uygulama siler): otomatik doldurma (Face ID'den sonra),
/// arka plan yenilemesi ve iCloud'un sessiz bildirimi kullanır. Cihaz kimliği ağ sırlarından gelir; kasa anahtarı
/// gerekmez. Telefon evde olmasa da, internet olan her yerde çalışır.
enum IcloudInbox {
    /// Eklenen mektup sayısı ve bakışın tamamlanıp tamamlanmadığı (kutu okundu, işlenenler silindi). Ana iş parçacığında
    /// değil. Cihaz kimliği verilmezse ağ sırlarından okunur.
    static func pull(selfId: String? = nil, completion: @escaping (_ added: Int, _ complete: Bool) -> Void) {
        guard let selfId = selfId ?? PostaFetcher.loadSecrets()?.selfId else { return completion(0, false) }
        let posta = IcloudPosta()
        // İşaretli olup gelen kutusunda duranlar inmez
        posta.fetch(for: selfId, skipping: Set(Inbox.ids())) { result in
            guard case let .success(letters) = result else { return completion(0, false) }
            guard !letters.isEmpty else { return completion(0, true) }
            // Gönderen başına gelen kutusuna (CodeyzerKasa.LetterIntake): okunamayanlar silinir, kutuda duranlar işaretlenir
            // (zaten işaretli olan bir daha işaretlenmez; kalıcı olarak işaretlenemeyeni IcloudPosta.hold siler, geçici hatada
            // işaretsiz kalır ve bakış eksik sayılır). Gelen kutusu doluysa gerisi iCloud'da kalır (inceleme bulgusu H7): hata
            // değildir, kasa açılınca uygulama alır.
            let taken = LetterIntake.take(letters.map { ($0.id, Data($0.envelope.utf8), $0.from) }, append: Inbox.append)
            let alreadyHeld = Set(letters.filter(\.held).map(\.id))
            let toHold = taken.stored.filter { !alreadyHeld.contains($0) }
            posta.hold(for: selfId, ids: toHold) { holdError in
                posta.remove(for: selfId, ids: taken.unreadable) { error in completion(taken.added, holdError == nil && error == nil) }
            }
        }
    }

    /// Kutuya mektup gelince iCloud'un sessiz bildirimi istenir (uygulama açılışında; tekrar istemek zararsızdır).
    static func subscribe() {
        guard let selfId = PostaFetcher.loadSecrets()?.selfId else { return }
        IcloudPosta().subscribe(for: selfId) { _ in }
    }

    static func isLetterNotification(_ userInfo: [AnyHashable: Any]) -> Bool {
        guard let selfId = PostaFetcher.loadSecrets()?.selfId else { return false }
        return IcloudPosta.isLetterNotification(userInfo, for: selfId)
    }
}
