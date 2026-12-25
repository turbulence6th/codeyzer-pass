import AuthenticationServices
import CodeyzerKasa
import UIKit

/// iOS otomatik doldurma: Safari ve uygulamalardaki giriş alanlarına Codeyzer Pass kasasından parola verir.
/// Kasa her istekte Face ID / Touch ID (ya da cihaz parolası) ile açılır. Listede yalnız liste bilgisi durur (başlık, site,
/// kullanıcı adı); parola, kod anahtarı ve geçiş anahtarının özel anahtarı seçilen hesap için o an çözülür. Açık veri sadece
/// bu ekran açıkken bellekte durur.
/// Hızlı yazma çubuğundaki öneriler (site + kullanıcı adı) uygulama tarafından kaydedilir; seçilince de doğrulama istenir.
/// iOS 18'de herhangi bir metin kutusunun menüsünden (Otomatik Doldur › Parolalar) seçilen hesabın kullanıcı adı, parolası
/// ya da doğrulama kodu yazılabilir: sistemin giriş alanı saymadığı kutular için. iOS 18'de doğrulama kodu alanında
/// (iki adımlı doğrulama) kodu olan hesaplar listelenir; kod anahtardan o an hesaplanır.
/// Liste açılınca aynı ağdaki cihazlardan bu iPhone'a bırakılmış mektuplar da o an çekilir: başka cihazda (ör. Mac'te
/// Chrome'dan) kaydedilen parola, Codeyzer Pass uygulaması hiç açılmadan listede görünür.
/// iOS 17'den itibaren geçiş anahtarı sağlayıcısıdır (Info.plist › ProvidesPasskeys): kasa açılınca yeni anahtar üretilir ve
/// bekleme deposuna yazılır (uygulama kayda işler), girişte anahtarla imzalanır (apple/Sources/CodeyzerKasa/Passkey.swift).
final class CredentialProviderViewController: ASCredentialProviderViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate {
    private enum Palette {
        static let ground = UIColor(hex: 0x0E1013)
        static let surface = UIColor(hex: 0x16191E)
        static let text = UIColor(hex: 0xECEEF2)
        static let muted = UIColor(hex: 0xA2A9B4)
        static let accent = UIColor(hex: 0x5EEAD4)
        static let warning = UIColor(hex: 0xFCD34D)
        static let avatars: [(bg: UIColor, fg: UIColor)] = [
            (UIColor(hex: 0x0F3330), UIColor(hex: 0x99F6E4)),
            (UIColor(hex: 0x3D1E1E), UIColor(hex: 0xFCA5A5)),
            (UIColor(hex: 0x16304A), UIColor(hex: 0x93C5FD)),
            (UIColor(hex: 0x14321F), UIColor(hex: 0x86EFAC)),
            (UIColor(hex: 0x3A2F12), UIColor(hex: 0xFCD34D)),
        ]
    }

    private let queue = DispatchQueue(label: "com.codeyzer.pass.otomatik-doldurma", qos: .userInitiated)
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private let searchBar = UISearchBar()
    private let stateIcon = UIImageView()
    private let stateTitle = UILabel()
    private let stateDetail = UILabel()
    private let stateButton = UIButton(type: .system)
    /// prepare… çağrıları ekran görünmeden gelir; Face ID o an sorulursa iOS doğrulama penceresini açamaz ve anahtar
    /// zinciri hata döner (errSecInteractionNotAllowed). Kilit, ekran göründüğünde açılır.
    private var appeared = false
    private var unlockOnAppear = false
    /// Sayfanın siteleri (kayıt edilebilir alan adı, AutofillSite): listenin üstünde onların hesapları.
    private var siteDomains = Set<String>()
    /// Sayfanın alan adları (AutofillSite.pages): bağlı siteler alan adıyla eşleşir (CHROME_EKLENTISI.md 6.15).
    private var pageHosts = Set<String>()
    /// Seçilen önerinin kaydı ve alan adı: kayıt hâlâ o sitedeyse sorulmadan doldurulur (AutofillSite.suggested).
    private var pendingRecordId: String?
    private var pendingDomain: String?
    /// iOS 18 metin ekleme: hesap seçilince kullanıcı adı mı parola mı yazılacağı sorulur.
    private var insertingText = false
    /// iOS 18 doğrulama kodu isteği: liste kodu olan hesaplar, seçilince kod verilir.
    private var providingCode = false
    /// Geçiş anahtarı isteği (iOS 17): yeni anahtar, sitenin isteğinde listeden ya da öneriden giriş. İstek nesnesinin türü
    /// sürüme bağlı olduğu için AnyObject olarak tutulur.
    private enum PasskeyMode {
        case register
        case list
        case assert
    }
    private var passkeyMode: PasskeyMode?
    private var passkeyRequest: AnyObject?
    /// Yeni anahtar hangi kayda eklensin: sitenin kayıtları varsa sorulur (PasskeyChoice), seçilince anahtar oluşturulur.
    /// Son satır "Yeni kayıt" (kimliği PendingPasskeys.newRecord).
    private var registrationChoice: PasskeyChoice?
    private var newRecordRow: VaultEntry?
    private static var choiceSection: String { Loc.t("Hangi hesaba eklensin?") }
    private static var passkeySection: String { Loc.t("Geçiş anahtarları") }
    private var vault: VaultReader.Vault?
    /// Kasa ile gelen kutusunun birleşimi (VaultReader.Vault.merged): kilit açılınca ve mektup gelince bir kez, ana iş
    /// parçacığı dışında hesaplanır (inceleme bulgusu O5). Yalnız liste bilgisi ve mektuptan gelen kayıtların mühürlü zarfları.
    private var merged = VaultReader.Merged.empty
    private var entries: [VaultEntry] {
        merged.entries
    }
    /// Mektup çekimi sürüyor (aynı anda bir kez); aynı ağdaki arama hesap seçilince kesilir.
    private var fetching = false
    private var fetcher: PostaFetcher?
    private let syncIndicator = UIActivityIndicatorView(style: .medium)
    /// Listenin verisi: bütün hesaplar, siteye uyanlar, diğerleri, sitenin geçiş anahtarları (ayrı bölüm; seçilen
    /// anahtarla imzalanır) ve arama sonuçları.
    private struct Listing {
        var all: [VaultEntry] = []
        var matched: [VaultEntry] = []
        var others: [VaultEntry] = []
        var passkeyItems: [VaultEntry] = []
        var results: [VaultEntry]?
    }

    /// Ekrandaki liste.
    private var listing = Listing()
    /// Görünen satırların mektupla en son değiştiği an ve son dokunuşun başladığı an: değişiklikten önce ya da hemen sonra
    /// başlayan dokunuş eski düzene nişan almıştır, yok sayılır (inceleme bulgusu O10).
    private var listChangedAt: Date?
    private var touchBeganAt: Date?

    override func viewDidLoad() {
        super.viewDidLoad()
        // Uygulamanın Ayarlar › Dil seçimi (ortak depodaki ayar dosyası), "Sistem dili"yse sistemin dili (AGENTS.md 16)
        Loc.locale = Loc.resolve(setting: Loc.languageSetting(json: try? VaultStore.read("codeyzer.ayarlar")), system: Locale.preferredLanguages.first ?? "en")
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = Palette.ground
        buildInterface()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        appeared = true
        if unlockOnAppear {
            unlockOnAppear = false
            unlock(retryIfEarly: true)
        }
    }

    /// Ekranda kasa durumu: açılırken, kilitliyken (doğrulama iptal edildi), bilgi ve gerçek hata.
    private enum Screen {
        case unlocking
        case locked
        case info(symbol: String, title: String, detail: String)
        case failed(String)
    }

    // MARK: - Sistem istekleri

    /// Kullanıcı klavyedeki anahtar simgesine ya da Parolalar'a dokundu: siteye uyanlar üstte, arama bütün kasada.
    override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        setPage(serviceIdentifiers.compactMap(Self.domain(of:)))
        requestUnlock()
    }

    /// iOS 18: doğrulama kodu alanı (Safari'de one-time-code). Siteye uyan, kodu olan hesaplar üstte.
    @available(iOS 18.0, *)
    override func prepareOneTimeCodeCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
        providingCode = true
        setPage(serviceIdentifiers.compactMap(Self.domain(of:)))
        requestUnlock()
    }

    /// Öneri seçildi; anahtar doğrulamaya bağlı olduğu için arayüzsüz verilemez, sistem arayüzlü yola geçer.
    override func provideCredentialWithoutUserInteraction(for credentialIdentity: ASPasswordCredentialIdentity) {
        requireInteraction()
    }

    override func provideCredentialWithoutUserInteraction(for credentialRequest: ASCredentialRequest) {
        requireInteraction()
    }

    override func prepareInterfaceToProvideCredential(for credentialIdentity: ASPasswordCredentialIdentity) {
        pending(credentialIdentity.recordIdentifier, credentialIdentity.serviceIdentifier)
        requestUnlock()
    }

    override func prepareInterfaceToProvideCredential(for credentialRequest: ASCredentialRequest) {
        if credentialRequest.type == .passkeyAssertion {
            passkeyMode = .assert
            passkeyRequest = credentialRequest as AnyObject
        }
        if #available(iOS 18.0, *), credentialRequest.type == .oneTimeCode { providingCode = true }
        pending(credentialRequest.credentialIdentity.recordIdentifier, credentialRequest.credentialIdentity.serviceIdentifier)
        requestUnlock()
    }

    /// Öneri seçildi. Kaydı önerinin sitesinde değilse liste açılır; listenin üstünde önerinin sitesinin hesapları olur
    /// (iOS öneriyi bu alan adında ve alt alanlarında gösterir).
    private func pending(_ recordId: String?, _ service: ASCredentialServiceIdentifier) {
        pendingRecordId = recordId
        pendingDomain = Self.domain(of: service)
        setPage([pendingDomain].compactMap { $0 })
    }

    /// iOS 18: metin kutusunun menüsünden Otomatik Doldur › Parolalar. Site bilinmez, bütün kasa listelenir.
    @available(iOS 18.0, *)
    override func prepareInterfaceForUserChoosingTextToInsert() {
        insertingText = true
        requestUnlock()
    }

    /// Geçiş anahtarı oluşturma: kasa açılınca anahtar üretilir ve bekleme deposuna yazılır; uygulama kayda işler.
    override func prepareInterface(forPasskeyRegistration registrationRequest: ASCredentialRequest) {
        passkeyMode = .register
        passkeyRequest = registrationRequest as AnyObject
        requestUnlock()
    }

    /// Sitenin geçiş anahtarı isteği: uyan anahtarlar üstte, parolalar altta; tek anahtar varsa kilit açılınca hemen o.
    override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier], requestParameters: ASPasskeyCredentialRequestParameters) {
        passkeyMode = .list
        passkeyRequest = requestParameters
        setPage(serviceIdentifiers.compactMap(Self.domain(of:)) + [requestParameters.relyingPartyIdentifier])
        requestUnlock()
    }

    private func requireInteraction() {
        extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userInteractionRequired.rawValue))
    }

    // MARK: - Kasa

    /// Ekran göründüyse hemen, görünmediyse göründüğünde Face ID sorulur.
    private func requestUnlock() {
        show(.unlocking)
        if appeared { unlock(retryIfEarly: true) } else { unlockOnAppear = true }
    }

    private func unlock(retryIfEarly: Bool) {
        show(.unlocking)
        let reason: String
        switch passkeyMode {
        case .register: reason = Loc.t("Geçiş anahtarını kaydetmek için kasanın kilidini aç")
        case .list, .assert: reason = Loc.t("Geçiş anahtarıyla giriş için kasanın kilidini aç")
        case nil: reason = Loc.t("Parolayı doldurmak için kasanın kilidini aç")
        }
        queue.async {
            let outcome: Result<Opened, Error> = Result {
                let vault = try VaultReader.load(reason: reason)
                return Opened(vault: vault, merged: vault.merged())
            }
            DispatchQueue.main.async {
                // Ekran yeni geldiyse iOS doğrulama penceresini henüz açamamış olabilir: bir kez daha denenir
                if retryIfEarly, case let .failure(VaultStore.Failure.keychain(status)) = outcome, status == errSecInteractionNotAllowed {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.unlock(retryIfEarly: false) }
                } else {
                    self.handle(outcome)
                }
            }
        }
    }

    private struct Opened {
        let vault: VaultReader.Vault
        let merged: VaultReader.Merged
    }

    private func handle(_ outcome: Result<Opened, Error>) {
        switch outcome {
        case let .success(opened):
            vault = opened.vault
            merged = opened.merged
            if let mode = passkeyMode, handlePasskey(mode, in: opened.vault) { return }
            if completePending(in: entries) { return }
            apply(entries)
            fetchLetters()
        case .failure(VaultStore.Failure.denied):
            show(.locked)
        case let .failure(VaultStore.Failure.keychain(status)) where status == errSecInteractionNotAllowed:
            show(.locked)
        case .failure(VaultReader.Failure.noVault):
            show(.info(symbol: "iphone", title: Loc.t("Bu iPhone'da kasa yok"), detail: Loc.t("Codeyzer Pass'i aç; yeni kasa oluştur ya da diğer cihazına bağlan.")))
        case let .failure(error):
            show(.failed(error.localizedDescription))
        }
    }

    /// Kayıtlardan listeyi kurar ve gösterir: kilit açılınca ve mektup gelince.
    private func apply(_ entries: [VaultEntry]) {
        listing = makeListing(entries)
        if listing.all.isEmpty, providingCode {
            show(.info(symbol: "timer", title: Loc.t("Doğrulama kodu olan hesap yok"), detail: Loc.t("Codeyzer Pass'te kaydı düzenleyip İki adımlı doğrulama bölümünden kod ekle.")))
        } else if listing.all.isEmpty, !entries.isEmpty, !insertingText {
            show(.info(symbol: "key", title: Loc.t("Parolası olan hesap yok"), detail: Loc.t("Codeyzer Pass'te kayda parola ekle ya da diğer cihazınla eşitle.")))
        } else if listing.all.isEmpty {
            show(.info(symbol: "tray", title: Loc.t("Kasan boş"), detail: Loc.t("Codeyzer Pass'te kayıt ekle ya da diğer cihazınla eşitle.")))
        } else {
            showList()
        }
    }

    /// Kayıtlardan liste: isteğe uyanlar (parola, kod ya da geçiş anahtarı) başlığa göre sıralı, siteye uyanlar ayrı, arama
    /// kutusu doluysa sonuçlar. Ekrandakine dokunmaz.
    private func makeListing(_ entries: [VaultEntry]) -> Listing {
        var listing = Listing()
        if let parameters = passkeyRequest as? ASPasskeyCredentialRequestParameters {
            listing.passkeyItems = entries.filter { $0.passkey.map { Self.matches($0, parameters) } ?? false }
        }
        // Parola isteğinde parolası olanlar: parolasız kayıt seçilince boş parola dolardı (inceleme bulgusu O13)
        let usable = AutofillListContent.usable(entries, for: providingCode ? .code : insertingText ? .text : .password)
        listing.all = usable.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
        listing.matched = AutofillSite.matching(listing.all, pages: pageHosts)
        let matchedIds = Set(listing.matched.map(\.id))
        listing.others = listing.all.filter { !matchedIds.contains($0.id) }
        listing.results = Self.search(listing.all, for: searchBar.text ?? "")
        return listing
    }

    /// Mektupla gelen kayıtlar: eşitleme bitince liste güncellenir (inceleme bulgusu O10). Görünen satırlar aynı kalıyorsa
    /// (yalnız parola ya da kod değişti) yeni veri listeye dokunmadan alınır. Değişiyorsa liste yeniden kurulur ve o andan
    /// önce ya da hemen sonra başlayan dokunuş yok sayılır: parmak eski düzendeki satıra nişan almıştı, yeni düzende başka
    /// hesaba denk gelirdi.
    private func receive(_ entries: [VaultEntry]) {
        guard !table.isHidden else { return apply(entries) }
        let latest = makeListing(entries)
        guard AutofillListChange.changesRows(shown: sections(of: listing), latest: sections(of: latest)) else {
            listing = latest
            return
        }
        listChangedAt = Date()
        apply(entries)
        UIAccessibility.post(notification: .layoutChanged, argument: nil)
    }

    /// Hızlı yazma önerisi seçildiyse o hesapla hemen doldurur. Öneri bulunamazsa (silinmiş kayıt) ya da kaydı önerinin
    /// sitesinde değilse (önceki sürümün yaklaşık alan adı, sonradan değişen adres; inceleme bulgusu O2) liste gösterilir;
    /// mektuplar gelince bir daha bakılır.
    private func completePending(in entries: [VaultEntry]) -> Bool {
        guard let id = pendingRecordId, let entry = AutofillSite.suggested(id, domain: pendingDomain, in: entries) else { return false }
        pendingRecordId = nil
        complete(entry)
        return true
    }

    /// Diğer cihazların bu iPhone'a bıraktığı mektupları çeker: aynı ağdakilerden (en çok 4 sn), iCloud kutusundan ve
    /// bağlıysa Google Drive kutusundan (internet olan her yerde; Android ya da Windows cihazından gelenler). Son dakikada
    /// bakılmış kutuya yeniden bakılmaz (LetterFetchLog; uygulamanın arka plan yenilemesi ve iCloud bildirimi de yazar):
    /// liste art arda açılınca ağa her seferinde çıkılmaz, gelen kutusu yine okunur. Gelenler listeye eklenir ve hızlı
    /// yazma önerilerine yazılır; mektuplar gelen kutusunda kalır, uygulama açılınca kasaya işlenir.
    private func fetchLetters() {
        guard !fetching, let vault, let secrets = vault.secrets, !secrets.peers.isEmpty else { return }
        let log = LetterFetchLog.shared
        let due = log.due()
        guard !due.isEmpty else { return }
        fetching = true
        syncIndicator.startAnimating()
        let group = DispatchGroup()
        let count = NSLock()
        var added = 0
        let finished = { (source: LetterFetchLog.Source) in
            { (new: Int, complete: Bool) in
                if complete { log.succeeded(source) }
                count.withLock { added += new }
                group.leave()
            }
        }
        for source in due {
            group.enter()
            switch source {
            case .network:
                let fetcher = PostaFetcher(secrets: secrets, records: vault.index)
                self.fetcher = fetcher
                fetcher.fetch(timeout: 4, completion: finished(.network))
            case .icloud:
                IcloudInbox.pull(selfId: secrets.selfId, completion: finished(.icloud))
            case .drive:
                DriveInbox.pull(selfId: secrets.selfId, completion: finished(.drive))
            }
        }
        group.notify(queue: queue) { [weak self] in
            // Gelen kutusu değiştiyse birleşik liste bir kez, ana iş parçacığı dışında
            let latest = count.withLock { added } > 0 ? vault.merged() : nil
            DispatchQueue.main.async {
                guard let self else { return }
                self.fetching = false
                self.fetcher = nil
                self.syncIndicator.stopAnimating()
                guard let latest else { return }
                self.merged = latest
                self.suggest(latest.entries, known: vault.local)
                if self.completePending(in: latest.entries) { return }
                self.receive(latest.entries)
            }
        }
    }

    /// Mektupla gelen değişiklik hızlı yazma önerilerine yazılır (site ve kullanıcı adı; parola değil): yeni kaydın önerisi
    /// eklenir, değişen kaydın eski önerisi silinip yenisi yazılır, mektupla silinen kaydın önerisi kalkar (SuggestionUpdate,
    /// inceleme bulgusu O13). Geçiş anahtarı olan hesaplar anahtar önerisi, iOS 18'de kodu olanlar doğrulama kodu önerisi
    /// de alır (uygulamadaki src/app/autofill.ts ile aynı kural).
    private func suggest(_ entries: [VaultEntry], known: [VaultEntry]) {
        let update = SuggestionUpdate.between(local: known, merged: entries)
        let store = ASCredentialIdentityStore.shared
        let (removed, added) = (Self.identities(for: update.remove), Self.identities(for: update.add))
        let save = { if !added.isEmpty { store.saveCredentialIdentities(added) { _, _ in } } }
        if removed.isEmpty { return save() }
        store.removeCredentialIdentities(removed) { _, _ in save() }
    }

    /// Kayıtların önerileri: parola, geçiş anahtarı ve (iOS 18) doğrulama kodu.
    private static func identities(for credentials: [VaultEntry]) -> [ASCredentialIdentity] {
        var entries: [ASCredentialIdentity] = passwordIdentities(for: credentials)
        for credential in credentials {
            if let passkey = credential.passkey, let credentialId = passkey.credentialIdData, let userHandle = passkey.userHandleData {
                entries.append(ASPasskeyCredentialIdentity(
                    relyingPartyIdentifier: passkey.rpId, userName: passkey.userName,
                    credentialID: credentialId, userHandle: userHandle, recordIdentifier: credential.id
                ))
            }
            if #available(iOS 18.0, *), credential.hasOtp, let site = AutofillSite.suggestion(for: credential) {
                let label = credential.username.isEmpty ? credential.title : credential.username
                // Bağlı siteler (CHROME_EKLENTISI.md 6.15): kod önerisi o sitelerde de, kaydın sitesiyle
                let code = PasswordSuggestion(site: site, user: label)
                for suggestion in [code] + AutofillSite.linked(code, host: credential.host) {
                    let service = ASCredentialServiceIdentifier(identifier: suggestion.site, type: .domain)
                    entries.append(ASOneTimeCodeCredentialIdentity(serviceIdentifier: service, label: suggestion.user, recordIdentifier: credential.id))
                }
            }
        }
        return entries
    }

    /// Kayıt edilebilir alan adıyla parola önerileri (uygulamadaki src/app/autofill.ts gibi: us04web.zoom.us → zoom.us; ortak
    /// alanlarda her alt alan ayrı site, deniz.github.io'nun önerisi kotu.github.io'da çıkmaz). Kullanıcı adı olmayan kayıt
    /// kaydın adıyla önerilir (AutofillSite.password); parola öneriye girmez. Bağlı sitelerde de önerilir, görünen adın yanında
    /// kaydın sitesiyle (AutofillSite.linked; CHROME_EKLENTISI.md 6.15, uygulamanın yazdığı önerilerle aynı).
    private static func passwordIdentities(for credentials: [VaultEntry]) -> [ASPasswordCredentialIdentity] {
        credentials.flatMap { credential -> [ASPasswordCredentialIdentity] in
            guard let suggestion = AutofillSite.password(for: credential) else { return [] }
            return ([suggestion] + AutofillSite.linked(suggestion, host: credential.host)).map { item in
                let service = ASCredentialServiceIdentifier(identifier: item.site, type: .domain)
                return ASPasswordCredentialIdentity(serviceIdentifier: service, user: item.user, recordIdentifier: credential.id)
            }
        }
    }

    // MARK: - Geçiş anahtarları

    /// Kasa açıldı. Kayıtta anahtar oluşturulur; öneriden gelen girişte o anahtarla, sitenin isteğinde tek anahtar varsa
    /// onunla imzalanır. Liste gösterilecekse false.
    private func handlePasskey(_ mode: PasskeyMode, in vault: VaultReader.Vault) -> Bool {
        switch mode {
        case .register:
            guard let request = passkeyRequest as? ASPasskeyCredentialRequest else { fail(); return true }
            register(request, in: vault)
            return true
        case .assert:
            guard let request = passkeyRequest as? ASPasskeyCredentialRequest,
                  let identity = request.credentialIdentity as? ASPasskeyCredentialIdentity else { fail(); return true }
            guard let entry = entries.first(where: { $0.passkey?.credentialIdData == identity.credentialID }) else {
                // Kayıt silinmiş ya da başka cihazda değişmiş: sistem diğer yollara geçer
                extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.credentialIdentityNotFound.rawValue))
                return true
            }
            completePasskey(entry, clientDataHash: request.clientDataHash)
            return true
        case .list:
            guard let parameters = passkeyRequest as? ASPasskeyCredentialRequestParameters else { return false }
            let usable = entries.filter { $0.passkey.map { Self.matches($0, parameters) } ?? false }
            guard usable.count == 1 else { return false }
            completePasskey(usable[0], clientDataHash: parameters.clientDataHash)
            return true
        }
    }

    /// Yeni anahtar: sadece ES256. Site bu kasadaki bir anahtarı hariç tuttuysa (iOS 18) yeniden oluşturulmaz. Kasada sitenin
    /// anahtarsız kayıtları varsa hangisine ekleneceği sorulur (önerilen önde: aynı kullanıcı adı ya da e-postanın @ öncesi);
    /// yoksa ya da site aynı kullanıcının anahtarını yeniliyorsa sorulmadan oluşturulur.
    private func register(_ request: ASPasskeyCredentialRequest, in vault: VaultReader.Vault) {
        guard let identity = request.credentialIdentity as? ASPasskeyCredentialIdentity else { return fail() }
        let algorithms = request.supportedAlgorithms
        guard algorithms.isEmpty || algorithms.contains(.ES256) else {
            return show(.info(symbol: "key.slash", title: Loc.t("Bu anahtar türü desteklenmiyor"), detail: Loc.t("Site, Codeyzer Pass'in oluşturmadığı bir geçiş anahtarı türü istiyor.")))
        }
        if #available(iOS 18.0, *), let excluded = request.excludedCredentials {
            let mine = Set(entries.compactMap { $0.passkey?.credentialIdData })
            if excluded.contains(where: { mine.contains($0.credentialID) }) {
                return extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.matchedExcludedCredential.rawValue))
            }
        }
        guard let choice = PasskeyChoice.make(
            rpId: identity.relyingPartyIdentifier, userName: identity.userName, userHandle: identity.userHandle, credentials: entries
        ) else { return create(request, target: nil, in: vault) }
        registrationChoice = choice
        newRecordRow = VaultCrypto.entry(
            id: PendingPasskeys.newRecord, hlc: "", username: identity.userName, hasPassword: false, serviceName: Loc.t("Yeni kayıt"),
            url: "https://\(identity.relyingPartyIdentifier)", android: nil
        )
        listing = Listing(all: choice.searchable)
        searchBar.text = nil
        showList()
    }

    /// Anahtar üretilir ve seçilen kayıtla bekleme deposuna yazılır; uygulama kilit açılınca kayda işler.
    private func create(_ request: ASPasskeyCredentialRequest, target: String?, in vault: VaultReader.Vault) {
        guard let identity = request.credentialIdentity as? ASPasskeyCredentialIdentity else { return fail() }
        let registration = Passkey.register(rpId: identity.relyingPartyIdentifier, userHandle: identity.userHandle, userName: identity.userName)
        do {
            try VaultReader.addPending(registration.passkey, target: target, keysJson: vault.keysJson)
        } catch {
            return show(.failed(Loc.t("Geçiş anahtarı kaydedilemedi: {detail}", ["detail": error.localizedDescription])))
        }
        // Uygulama açılmadan da önerilsin; uygulama kayda yazınca kayıt kimliğiyle yeniden yazar
        let suggestion = ASPasskeyCredentialIdentity(
            relyingPartyIdentifier: identity.relyingPartyIdentifier, userName: identity.userName,
            credentialID: registration.credentialId, userHandle: identity.userHandle, recordIdentifier: nil
        )
        ASCredentialIdentityStore.shared.saveCredentialIdentities([suggestion]) { _, _ in }
        extensionContext.completeRegistrationRequest(using: ASPasskeyRegistrationCredential(
            relyingParty: identity.relyingPartyIdentifier, clientDataHash: request.clientDataHash,
            credentialID: registration.credentialId, attestationObject: registration.attestationObject
        ))
    }

    /// Seçilen hesabın geçiş anahtarıyla imzalar: özel anahtar yalnız bu kayıt için o an çözülür (kayıttan, mektubundan ya da
    /// bekleme deposundan).
    private func completePasskey(_ entry: VaultEntry, clientDataHash: Data) {
        fetcher?.cancel()
        guard let info = entry.passkey, let vault, let passkey = try? vault.credential(for: entry, in: merged).passkey,
              passkey.credentialId == info.credentialId,
              let credentialId = passkey.credentialIdData, let userHandle = passkey.userHandleData,
              let assertion = try? Passkey.assert(passkey, clientDataHash: clientDataHash) else {
            return show(.failed(Loc.t("Bu geçiş anahtarı okunamadı.")))
        }
        extensionContext.completeAssertionRequest(using: ASPasskeyAssertionCredential(
            userHandle: userHandle, relyingParty: passkey.rpId, signature: assertion.signature, clientDataHash: clientDataHash,
            authenticatorData: assertion.authenticatorData, credentialID: credentialId
        ))
    }

    /// Anahtar sitenin mi; site izin verilen anahtarları saydıysa onlardan biri mi.
    private static func matches(_ passkey: PasskeyInfo, _ parameters: ASPasskeyCredentialRequestParameters) -> Bool {
        guard passkey.rpId.caseInsensitiveCompare(parameters.relyingPartyIdentifier) == .orderedSame else { return false }
        return parameters.allowedCredentials.isEmpty || passkey.credentialIdData.map(parameters.allowedCredentials.contains) == true
    }

    private func fail() {
        extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.failed.rawValue))
    }

    /// Seçilen hesapla doldurur: parola ya da kod yalnız bu kayıt için o an çözülür.
    private func complete(_ entry: VaultEntry) {
        fetcher?.cancel()
        guard let credential = secret(of: entry) else { return }
        if #available(iOS 18.0, *), providingCode {
            guard let totp = Self.totp(of: credential) else { return show(.failed(Loc.t("Bu hesabın doğrulama kodu okunamadı."))) }
            extensionContext.completeOneTimeCodeRequest(using: ASOneTimeCodeCredential(code: totp.code(at: Date()).code), completionHandler: nil)
            return
        }
        extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: credential.username, password: credential.password))
    }

    /// Seçilen hesabın gizli alanları: yalnız o kayıt çözülür (kayıt deposundan, mektuptan gelen kayıtta o zarf yeniden
    /// açılarak); okunamazsa (tam içeriği bozuk) hata ekranı ve nil. Tek kayıt ana iş parçacığında çözülür (bir AES-GCM ya
    /// da bir zarf).
    private func secret(of entry: VaultEntry) -> VaultCredential? {
        guard let vault, let credential = try? vault.credential(for: entry, in: merged) else {
            show(.failed(Loc.t("Bu hesap okunamadı.")))
            return nil
        }
        return credential
    }

    /// Kaydın doğrulama kodu anahtarı; yoksa ya da okunamıyorsa nil. Kod her seferinde o anki zamanla hesaplanır.
    private static func totp(of credential: VaultCredential) -> Totp? {
        credential.otp.flatMap(Totp.init(uri:))
    }

    /// Düğmeler liste bilgisinden (kullanıcı adı, parola ve kod var mı); parola ya da kod düğmeye dokununca çözülür.
    @available(iOS 18.0, *)
    private func chooseText(from entry: VaultEntry, at indexPath: IndexPath) {
        // Ortada açılır: alttan açılan pencerenin düğmeleri klavyenin altında kalabiliyor
        let sheet = UIAlertController(title: entry.title, message: entry.username.isEmpty ? nil : entry.username, preferredStyle: .alert)
        if !entry.username.isEmpty {
            sheet.addAction(UIAlertAction(title: Loc.t("Kullanıcı adını yaz"), style: .default) { _ in
                self.fetcher?.cancel()
                self.extensionContext.completeRequest(withTextToInsert: entry.username, completionHandler: nil)
            })
        }
        if entry.hasPassword {
            sheet.addAction(UIAlertAction(title: Loc.t("Parolayı yaz"), style: .default) { _ in
                self.fetcher?.cancel()
                guard let credential = self.secret(of: entry) else { return }
                self.extensionContext.completeRequest(withTextToInsert: credential.password, completionHandler: nil)
            })
        }
        if entry.hasOtp {
            sheet.addAction(UIAlertAction(title: Loc.t("Doğrulama kodunu yaz"), style: .default) { _ in
                self.fetcher?.cancel()
                guard let credential = self.secret(of: entry) else { return }
                guard let totp = Self.totp(of: credential) else { return self.show(.failed(Loc.t("Bu hesabın doğrulama kodu okunamadı."))) }
                self.extensionContext.completeRequest(withTextToInsert: totp.code(at: Date()).code, completionHandler: nil)
            })
        }
        sheet.addAction(UIAlertAction(title: Loc.t("Vazgeç"), style: .cancel) { _ in
            self.table.deselectRow(at: indexPath, animated: true)
        })
        present(sheet, animated: true)
    }

    @objc private func cancel() {
        fetcher?.cancel()
        extensionContext.cancelRequest(withError: NSError(domain: ASExtensionErrorDomain, code: ASExtensionError.userCanceled.rawValue))
    }

    @objc private func unlockTapped() {
        unlock(retryIfEarly: false)
    }

    private static func domain(of identifier: ASCredentialServiceIdentifier) -> String? {
        switch identifier.type {
        case .URL: return VaultCrypto.hostOf(identifier.identifier)
        case .domain: return identifier.identifier.lowercased()
        @unknown default: return nil
        }
    }

    // MARK: - Liste

    private var sections: [(title: String, items: [VaultEntry])] {
        sections(of: listing)
    }

    /// Sayfanın alan adlarından siteleri (başlık ve kendi hesapları) ve bağlı siteler için alan adlarını tutar.
    private func setPage(_ hosts: [String]) {
        siteDomains = AutofillSite.sites(hosts)
        pageHosts = AutofillSite.pages(hosts)
    }

    private func sections(of listing: Listing) -> [(title: String, items: [VaultEntry])] {
        if let results = listing.results { return [(Loc.t("Sonuçlar"), results)] }
        if let registrationChoice, let newRecordRow { return [(Self.choiceSection, registrationChoice.records), ("Ya da", [newRecordRow])] }
        let keys: [(title: String, items: [VaultEntry])] = listing.passkeyItems.isEmpty ? [] : [(Self.passkeySection, listing.passkeyItems)]
        if listing.matched.isEmpty { return keys + [(Loc.t("Tüm hesaplar"), listing.all)] }
        let site = siteDomains.count == 1 ? Loc.t("{site} için", ["site": siteDomains.first!]) : Loc.t("Bu site için")
        return keys + (listing.others.isEmpty ? [(site, listing.matched)] : [(site, listing.matched), (Loc.t("Diğer hesaplar"), listing.others)])
    }

    func numberOfSections(in tableView: UITableView) -> Int {
        sections.count
    }

    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        sections[section].items.count
    }

    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        sections[section].title
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let credential = sections[indexPath.section].items[indexPath.row]
        let cell = tableView.dequeueReusableCell(withIdentifier: "hesap") ?? UITableViewCell(style: .subtitle, reuseIdentifier: "hesap")
        var content = UIListContentConfiguration.subtitleCell()
        content.text = credential.title
        content.textProperties.font = .systemFont(ofSize: 16, weight: .semibold)
        content.textProperties.color = Palette.text
        let passkeyRow = sections[indexPath.section].title == Self.passkeySection
        let user = credential.username.isEmpty ? (credential.host ?? Loc.t("Kullanıcı adı yok")) : credential.username
        if let registrationChoice {
            // Yeni anahtarın hangi kayda ekleneceği: önerilen ve yeni kayıt satırı ayrıca belirtilir
            let newRow = credential.id == PendingPasskeys.newRecord
            content.secondaryText = newRow ? Loc.t("Ayrı kayıt · {user}", ["user": user]) : credential.id == registrationChoice.suggested ? Loc.t("Önerilen · {user}", ["user": user]) : [user, credential.host].compactMap { $0 }.joined(separator: " · ")
        } else if passkeyRow {
            content.secondaryText = Loc.t("Geçiş anahtarı · {user}", ["user": user])
        } else {
            // Bağlı sitenin hesabı (CHROME_EKLENTISI.md 6.15): yanında kaydın kendi alan adı
            let linked = listing.results == nil && !credential.username.isEmpty && credential.host != nil && AutofillSite.isLinked(credential, pages: pageHosts)
            content.secondaryText = linked ? "\(user) · \(credential.host ?? "")" : user
        }
        content.secondaryTextProperties.color = Palette.muted
        content.image = Self.avatar(for: credential.id == PendingPasskeys.newRecord && registrationChoice != nil ? "+" : credential.title)
        content.imageProperties.cornerRadius = 10
        cell.contentConfiguration = content
        cell.backgroundColor = Palette.surface
        cell.accessibilityHint = registrationChoice != nil
            ? Loc.t("Geçiş anahtarını bu kayda ekler")
            : insertingText ? Loc.t("Kullanıcı adını, parolayı ya da doğrulama kodunu yazar") : providingCode ? Loc.t("Bu hesabın doğrulama kodunu yazar") : Loc.t("Bu hesapla doldurur")
        return cell
    }

    func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool {
        touchBeganAt = Date()
        return true
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        // VoiceOver'ın etkinleştirmesinde satır vurgulanmaz: o an başlamış sayılır
        let began = touchBeganAt ?? Date()
        touchBeganAt = nil
        guard AutofillListChange.acceptsTap(beganAt: began, listChangedAt: listChangedAt) else {
            return tableView.deselectRow(at: indexPath, animated: true)
        }
        let credential = sections[indexPath.section].items[indexPath.row]
        // Aramada açılan klavye seçim penceresinin düğmelerini örtmesin
        view.endEditing(true)
        if registrationChoice != nil,
           let request = passkeyRequest as? ASPasskeyCredentialRequest, let vault {
            // İkinci dokunuş ikinci bir anahtar üretmesin
            registrationChoice = nil
            return create(request, target: credential.id, in: vault)
        }
        if #available(iOS 18.0, *), insertingText { return chooseText(from: credential, at: indexPath) }
        if sections[indexPath.section].title == Self.passkeySection,
           credential.passkey != nil, let parameters = passkeyRequest as? ASPasskeyCredentialRequestParameters {
            return completePasskey(credential, clientDataHash: parameters.clientDataHash)
        }
        if AutofillSite.needsConfirm(credential, matched: listing.matched, sites: siteDomains) {
            return confirmOtherSite(credential, at: indexPath)
        }
        complete(credential)
    }

    /// Sayfanın sitesine uymayan hesap (inceleme bulgusu H5): sayfa o sitenin taklidi olabilir. Chrome eklentisinin metni
    /// (src/ui/fillNotice.ts); ortada açılır, güvenli seçenek (Vazgeç) öndedir.
    private func confirmOtherSite(_ credential: VaultEntry, at indexPath: IndexPath) {
        let site = siteDomains.sorted().joined(separator: ", ")
        let message = providingCode
            ? Loc.t("{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: doğrulama kodunu yalnız adresinden emin olduğun sayfaya yaz.", ["name": credential.title])
            : Loc.t("{name} başka bir sitenin hesabı. Bu sayfa o sitenin taklidi olabilir: parolayı yalnız adresinden emin olduğun sayfaya yaz.", ["name": credential.title])
        let alert = UIAlertController(title: Loc.t("Bu hesap {site} için kayıtlı değil", ["site": site]), message: message, preferredStyle: .alert)
        let cancel = UIAlertAction(title: Loc.t("Vazgeç"), style: .cancel) { _ in
            self.table.deselectRow(at: indexPath, animated: true)
        }
        alert.addAction(cancel)
        alert.addAction(UIAlertAction(title: Loc.t("Yine de doldur"), style: .destructive) { _ in self.complete(credential) })
        alert.preferredAction = cancel
        present(alert, animated: true)
    }

    func tableView(_ tableView: UITableView, willDisplayHeaderView view: UIView, forSection section: Int) {
        (view as? UITableViewHeaderFooterView)?.textLabel?.textColor = Palette.muted
    }

    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
        listing.results = Self.search(listing.all, for: searchText)
        table.reloadData()
    }

    /// Arama bütün kasada: başlıkta, adreste ve kullanıcı adında; arama boşsa nil.
    private static func search(_ credentials: [VaultEntry], for text: String) -> [VaultEntry]? {
        let query = text.trimmingCharacters(in: .whitespaces)
        return query.isEmpty ? nil : credentials.filter { credential in
            [credential.title, credential.host ?? "", credential.username].contains { $0.range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
        }
    }

    func searchBarSearchButtonClicked(_ searchBar: UISearchBar) {
        searchBar.resignFirstResponder()
    }

    // MARK: - Arayüz

    private func buildInterface() {
        let title = UILabel()
        title.attributedText = {
            let text = NSMutableAttributedString(string: "Codeyzer ", attributes: [.foregroundColor: Palette.text])
            text.append(NSAttributedString(string: "Pass", attributes: [.foregroundColor: Palette.accent]))
            return text
        }()
        title.font = .systemFont(ofSize: 20, weight: .bold)

        var cancelConfiguration = UIButton.Configuration.plain()
        cancelConfiguration.title = Loc.t("Vazgeç")
        cancelConfiguration.baseForegroundColor = Palette.accent
        let cancelButton = UIButton(configuration: cancelConfiguration)
        cancelButton.addTarget(self, action: #selector(cancel), for: .touchUpInside)

        syncIndicator.color = Palette.accent
        syncIndicator.hidesWhenStopped = true
        syncIndicator.accessibilityLabel = Loc.t("Diğer cihazlardan yeni parolalar alınıyor")

        let header = UIStackView(arrangedSubviews: [title, syncIndicator, UIView(), cancelButton])
        header.alignment = .center
        header.spacing = 8
        header.translatesAutoresizingMaskIntoConstraints = false

        searchBar.placeholder = Loc.t("Tüm kasada ara")
        searchBar.searchBarStyle = .minimal
        searchBar.autocapitalizationType = .none
        searchBar.autocorrectionType = .no
        searchBar.delegate = self
        searchBar.translatesAutoresizingMaskIntoConstraints = false

        table.dataSource = self
        table.delegate = self
        table.backgroundColor = .clear
        table.keyboardDismissMode = .onDrag
        table.translatesAutoresizingMaskIntoConstraints = false

        stateIcon.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 44, weight: .regular)
        stateIcon.contentMode = .scaleAspectFit
        stateTitle.font = .systemFont(ofSize: 20, weight: .semibold)
        stateTitle.textColor = Palette.text
        stateTitle.textAlignment = .center
        stateTitle.numberOfLines = 0
        stateDetail.font = .systemFont(ofSize: 15)
        stateDetail.textColor = Palette.muted
        stateDetail.textAlignment = .center
        stateDetail.numberOfLines = 0
        var buttonConfiguration = UIButton.Configuration.filled()
        buttonConfiguration.baseBackgroundColor = UIColor(hex: 0x0B7A75)
        buttonConfiguration.cornerStyle = .large
        buttonConfiguration.buttonSize = .large
        stateButton.configuration = buttonConfiguration
        stateButton.addTarget(self, action: #selector(unlockTapped), for: .touchUpInside)
        let message = UIStackView(arrangedSubviews: [stateIcon, stateTitle, stateDetail, stateButton])
        message.axis = .vertical
        message.spacing = 8
        message.setCustomSpacing(16, after: stateIcon)
        message.setCustomSpacing(24, after: stateDetail)
        message.alignment = .center
        message.translatesAutoresizingMaskIntoConstraints = false
        message.tag = 1

        [header, searchBar, table, message].forEach(view.addSubview)
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: guide.topAnchor, constant: 12),
            header.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 20),
            header.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -8),
            searchBar.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 8),
            searchBar.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 8),
            searchBar.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -8),
            table.topAnchor.constraint(equalTo: searchBar.bottomAnchor),
            table.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            table.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            table.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            message.centerYAnchor.constraint(equalTo: guide.centerYAnchor),
            message.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 32),
            message.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -32),
        ])
    }

    private func show(_ screen: Screen) {
        let unlock = Self.unlockStyle()
        var button: String?
        switch screen {
        case .unlocking:
            stateIcon.image = UIImage(systemName: unlock.symbol)
            stateIcon.tintColor = Palette.accent
            stateTitle.text = Loc.t("Kasa açılıyor…")
            stateDetail.text = nil
        case .locked:
            stateIcon.image = UIImage(systemName: "lock.fill")
            stateIcon.tintColor = Palette.muted
            stateTitle.text = Loc.t("Kasa kilitli")
            stateDetail.text = passkeyMode == .register ? Loc.t("Geçiş anahtarını kaydetmek için kilidi aç.") : Loc.t("Hesaplarını görmek için kilidi aç.")
            button = unlock.label
        case let .info(symbol, title, detail):
            stateIcon.image = UIImage(systemName: symbol)
            stateIcon.tintColor = Palette.muted
            stateTitle.text = title
            stateDetail.text = detail
        case let .failed(detail):
            stateIcon.image = UIImage(systemName: "exclamationmark.triangle.fill")
            stateIcon.tintColor = Palette.warning
            stateTitle.text = Loc.t("Kasa okunamadı")
            stateDetail.text = detail
            button = Loc.t("Tekrar dene")
        }
        stateDetail.isHidden = stateDetail.text == nil
        stateButton.configuration?.title = button
        stateButton.isHidden = button == nil
        view.viewWithTag(1)?.isHidden = false
        table.isHidden = true
        searchBar.isHidden = true
    }

    private func showList() {
        view.viewWithTag(1)?.isHidden = true
        table.isHidden = false
        searchBar.isHidden = false
        table.reloadData()
    }

    /// Kilidi açma düğmesi ve simgesi cihaza göre: Face ID, Touch ID ya da cihaz parolası.
    private static func unlockStyle() -> (label: String, symbol: String) {
        switch VaultStore.unlockMethod() {
        case "face": return (Loc.t("{method} ile aç", ["method": "Face ID"]), "faceid")
        case "fingerprint": return (Loc.t("{method} ile aç", ["method": "Touch ID"]), "touchid")
        default: return (Loc.t("Kilidi aç"), "lock.open.fill")
        }
    }

    /// Uygulamadaki RecordAvatar'ın aynısı: başlığa göre sabit renk tonu ve baş harf.
    private static func avatar(for title: String) -> UIImage {
        var hash: UInt32 = 0
        for scalar in title.lowercased(with: Locale(identifier: "tr")).unicodeScalars {
            hash = hash &* 31 &+ scalar.value
        }
        let tone = Palette.avatars[Int(hash % UInt32(Palette.avatars.count))]
        let initial = String(title.trimmingCharacters(in: .whitespaces).first ?? "?").uppercased(with: Locale(identifier: "tr"))
        let size = CGSize(width: 38, height: 38)
        return UIGraphicsImageRenderer(size: size).image { _ in
            UIBezierPath(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 10).addClip()
            tone.bg.setFill()
            UIRectFill(CGRect(origin: .zero, size: size))
            let attributes: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 17, weight: .bold), .foregroundColor: tone.fg]
            let text = initial as NSString
            let textSize = text.size(withAttributes: attributes)
            text.draw(at: CGPoint(x: (size.width - textSize.width) / 2, y: (size.height - textSize.height) / 2), withAttributes: attributes)
        }
    }
}

private extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
