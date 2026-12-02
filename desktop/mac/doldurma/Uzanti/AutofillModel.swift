import AppKit
import AuthenticationServices
import CodeyzerKopru
import Foundation

/// Uzantının akışı: Mac uygulamasına bağlanır, kasa kilitliyse kilidi açtırır, hesapları listeler ve seçileni verir.
/// iPhone uzantısıyla aynı davranış (ios/App/AutoFillExtension); fark, kasanın uzantıda değil Mac uygulamasında açılması.
/// Açılışın hangi istekleri yapacağı ortak pakettedir (CodeyzerKopru › AutofillLoad, inceleme bulgusu O6). Durum ana iş
/// parçacığında değişir; uygulamaya istekler arka planda yapılır.
final class AutofillModel: ObservableObject {
    /// İstenen: parola (giriş alanı) ya da doğrulama kodu (macOS 15, kod alanı). Metin ekleme (iPhone'daki Otomatik
    /// Doldur › Parolalar) macOS'ta sağlayıcılara açık değil.
    enum Mode {
        case password, code
    }

    enum Screen: Equatable {
        case connecting
        case notRunning
        case locked(device: String)
        case unlocking
        case list
        case info(symbol: String, title: String, detail: String)
        case failed(String)
    }

    /// Seçilen hesap verilince (parola ya da kod) ya da vazgeçilince.
    struct Outcome {
        let password: (_ user: String, _ password: String) -> Void
        let code: (String) -> Void
        let cancel: () -> Void
    }

    @Published private(set) var screen: Screen = .connecting
    @Published private(set) var busy = false
    /// Kilit açılamadıysa ya da seçilen hesap verilemediyse kısa açıklama.
    @Published private(set) var hint: String?
    @Published var query = ""
    /// Sayfanın sitesine uymayan, aranıp seçilen hesap: doldurmadan önce onay soruluyor (inceleme bulgusu H5).
    @Published var confirming: AutofillAccount?

    private(set) var mode: Mode = .password
    private(set) var siteName: String?
    private var accounts: [AutofillAccount] = []
    private var siteURLs: [String] = []
    private var device = ""
    /// Öneriden gelen istek: liste alınmadan o hesap verilir (kilit açılınca da); hesap yoksa liste açılır.
    private var pending: String?
    private let desktop = Desktop()
    /// Sistem Ayarları'nda açılınca gösterilen ekranın kapanışı (configure).
    private var finishConfiguration: (() -> Void)?
    private let outcome: Outcome

    init(outcome: Outcome) {
        self.outcome = outcome
    }

    func start(mode: Mode, services: [ASCredentialServiceIdentifier], pending: String? = nil) {
        self.mode = mode
        self.pending = pending
        siteURLs = services.map(Self.url(of:))
        siteName = services.first.flatMap(Self.host(of:))
        load()
    }

    func load() {
        screen = .connecting
        let (desktop, code, sites, pending) = (self.desktop, mode == .code, siteURLs, self.pending)
        work({ try AutofillLoad.run(desktop, code: code, sites: sites, pending: pending) }) { [weak self] result in
            guard let self else { return }
            switch result {
            case let .success(.locked(device)):
                self.device = device
                self.screen = .locked(device: device)
            case let .success(.password(user, password)):
                self.pending = nil
                self.outcome.password(user, password)
            case let .success(.code(code)):
                self.pending = nil
                self.outcome.code(code)
            case let .success(.list(accounts)):
                self.pending = nil
                self.show(accounts)
            case let .failure(error):
                self.fail(error)
            }
        }
    }

    /// Mac'te kilidi açtırır: Touch ID, Apple Watch ya da parola orada sorulur.
    func unlock() {
        hint = nil
        screen = .unlocking
        let desktop = self.desktop
        work({ try desktop.unlock() }) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success:
                self.load()
            case let .failure(error):
                if case .notRunning? = error as? DesktopFailure {
                    self.screen = .notRunning
                } else {
                    self.hint = Loc.t("Kilit açılamadı.")
                    self.screen = .locked(device: self.device)
                }
            }
        }
    }

    /// Uygulama kapalıysa açtırır ve cevap verene kadar (en çok 15 sn) bekler.
    func openApp() {
        NSWorkspace.shared.open(Desktop.openURL)
        screen = .connecting
        waitForApp(attempts: 30)
    }

    private func waitForApp(attempts: Int) {
        let desktop = self.desktop
        work({ try desktop.status() }) { [weak self] result in
            guard let self else { return }
            if case let .failure(error) = result, case .notRunning? = error as? DesktopFailure, attempts > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.waitForApp(attempts: attempts - 1) }
            } else {
                self.load()
            }
        }
    }

    func cancel() {
        if let finish = finishConfiguration {
            finishConfiguration = nil
            return finish()
        }
        outcome.cancel()
    }

    /// Sağlayıcı Sistem Ayarları'nda yeni açıldı: önerileri uygulama yazar (kasa kilitliyse kilit açılınca), sonra kapanır.
    /// Sağlayıcı kapatılıp açılınca sistem önerileri siler, uygulama bunu göremez: burada her zaman yeniden yazılır.
    func configure(done: @escaping () -> Void) {
        finishConfiguration = done
        screen = .info(symbol: "checkmark.circle", title: Loc.t("Codeyzer Pass açık"), detail: Loc.t("Parolalar ve öneriler Mac'teki Codeyzer Pass uygulamasından gelir."))
        let desktop = self.desktop
        work({ try desktop.refreshSuggestions() }) { [weak self] _ in
            guard let self, let finish = self.finishConfiguration else { return }
            self.finishConfiguration = nil
            finish()
        }
    }

    // MARK: - Liste

    /// Parola isteğinde parolası olanlar, kod isteğinde kodu olanlar.
    private var usable: [AutofillAccount] {
        mode == .code ? accounts.filter(\.hasCode) : accounts.filter(\.hasPassword)
    }

    /// Siteye uyanlar üstte, diğerleri altta; arama bütün kasada (CodeyzerKopru › AutofillList).
    var sections: [AutofillList.Section] {
        AutofillList.sections(usable, query: query, siteName: siteName)
    }

    /// Arama kutusunda Enter: arama yazılmışsa ilk sonuç, yazılmamışsa siteye uyan ilk hesap; siteye uyan hesap yoksa
    /// hiçbiri (inceleme bulgusu O9: alfabedeki ilk hesap kaydı olmayan siteye gidiyordu).
    var enterChoice: AutofillAccount? {
        AutofillList.enterChoice(usable, query: query)
    }

    private func show(_ accounts: [AutofillAccount]) {
        self.accounts = accounts.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
        if usable.isEmpty {
            screen = mode == .code
                ? .info(symbol: "timer", title: Loc.t("Doğrulama kodu olan hesap yok"), detail: Loc.t("Codeyzer Pass'te kaydı düzenleyip İki adımlı doğrulama bölümünden kod ekle."))
                : .info(symbol: "tray", title: Loc.t("Kasan boş"), detail: Loc.t("Codeyzer Pass'te kayıt ekle ya da diğer cihazınla eşitle."))
        } else {
            screen = .list
        }
    }

    // MARK: - Seçim

    /// Listeden seçilen hesap. Site biliniyorsa ve hesap ona uymuyorsa (uygulamanın Chrome eklentisiyle aynı eşleştirmesi)
    /// sayfa o sitenin taklidi olabilir: önce onay (inceleme bulgusu H5; src/ui/fillNotice.ts). Oltalama sayfasında öneri
    /// çıkmaz; arama bu korumayı sessizce aşmasın.
    func choose(_ account: AutofillAccount) {
        if !siteURLs.isEmpty && !account.matched {
            confirming = account
            return
        }
        provide(account)
    }

    /// Onayda "Yine de doldur".
    func chooseAnyway(_ account: AutofillAccount) {
        confirming = nil
        provide(account)
    }

    private func provide(_ account: AutofillAccount) {
        let (desktop, id) = (self.desktop, account.id)
        switch mode {
        case .password:
            deliver({ try desktop.credential(id) }) { self.outcome.password($0.user, $0.password) }
        case .code:
            deliver({ try desktop.code(id) }) { self.outcome.code($0) }
        }
    }

    private func deliver<T>(_ job: @escaping () throws -> T, _ done: @escaping (T) -> Void) {
        busy = true
        hint = nil
        work(job) { [weak self] result in
            guard let self else { return }
            self.busy = false
            switch result {
            case let .success(value): done(value)
            case let .failure(error): self.fail(error)
            }
        }
    }

    private func fail(_ error: Error) {
        switch error as? DesktopFailure {
        case .notRunning?: screen = .notRunning
        // Liste açıkken kasa kilitlendiyse (otomatik kilit, ekran kilidi)
        case .locked?: screen = .locked(device: device)
        default: screen = .failed(error.localizedDescription)
        }
    }

    private func work<T>(_ job: @escaping () throws -> T, then: @escaping (Result<T, Error>) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Result { try job() }
            DispatchQueue.main.async { then(result) }
        }
    }

    // MARK: - Site

    /// Sitenin hesapları için adres: Safari tam adres verir, uygulamalar alan adı.
    /// Uygulamaya yalnız sayfanın kökeni gider: tam adres 2 KB'ı geçince istek geçersiz sayılıyordu (inceleme bulgusu C3).
    private static func url(of service: ASCredentialServiceIdentifier) -> String {
        SiteOrigin.of(service.identifier, isURL: service.type == .URL)
    }

    private static func host(of service: ASCredentialServiceIdentifier) -> String? {
        let host = (service.type == .URL ? URL(string: service.identifier)?.host : service.identifier)?.lowercased()
        return host.map { $0.hasPrefix("www.") ? String($0.dropFirst(4)) : $0 }
    }
}

