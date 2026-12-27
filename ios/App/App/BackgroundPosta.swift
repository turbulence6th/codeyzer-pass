import BackgroundTasks
import CodeyzerKasa
import Foundation

/// Arka plan yenilemesi (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): iOS'un verdiği zamanda diğer cihazların bu
/// iPhone'a bıraktığı mektuplar (aynı ağdan, iCloud'dan ve bağlıysa Google Drive'dan) ağ sırlarıyla çekilir ve açılmadan
/// gelen kutusuna konur; kasa açılınca (uygulama ya da otomatik doldurma) birleşir. Ne zaman çalışacağına iOS karar
/// verir: gün içinde birkaç kez, gece şarjdayken daha uzun.
enum BackgroundPosta {
    static let refreshId = "com.codeyzer.pass.posta"
    static let nightlyId = "com.codeyzer.pass.posta.gece"
    private static let timeout: TimeInterval = 20
    private static let state = NSLock()
    private static var active = false

    /// Uygulama önde mi (SceneDelegate yazar; arka plan işi ayrılıyorumdan hemen önce okur: PostRequests.farewell).
    static var foreground: Bool {
        get { state.withLock { active } }
        set { state.withLock { active = newValue } }
    }

    /// Uygulama açılışında (didFinishLaunching) kaydedilmeli.
    static func register() {
        for id in [refreshId, nightlyId] {
            BGTaskScheduler.shared.register(forTaskWithIdentifier: id, using: nil) { task in run(task) }
        }
    }

    /// Arka plana geçerken bir sonraki çalışma istenir; eşleşmiş cihaz yoksa istenmez.
    static func schedule() {
        guard PostaFetcher.hasPeers else { return }
        let refresh = BGAppRefreshTaskRequest(identifier: refreshId)
        refresh.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(refresh)
        let nightly = BGProcessingTaskRequest(identifier: nightlyId)
        nightly.requiresNetworkConnectivity = true
        nightly.requiresExternalPower = true
        try? BGTaskScheduler.shared.submit(nightly)
    }

    /// Aynı ağdaki cihazlar, iCloud ve Drive kutusu birlikte; hepsi bitince görev tamamlanır. Tamamlanan bakışlar
    /// kaydedilir: otomatik doldurma son dakikada bakılmış kutuya yeniden bakmaz (LetterFetchLog).
    private static func run(_ task: BGTask) {
        schedule()
        let secrets = PostaFetcher.loadSecrets()
        let fetcher = PostaFetcher(secrets: secrets) { foreground }
        let log = LetterFetchLog.shared
        let group = DispatchGroup()
        let finished = { (source: LetterFetchLog.Source) in
            { (_: Int, complete: Bool) in
                if complete { log.succeeded(source) }
                group.leave()
            }
        }
        task.expirationHandler = { fetcher.cancel() }
        group.enter()
        fetcher.fetch(timeout: timeout, completion: finished(.network))
        if let selfId = secrets?.selfId {
            group.enter()
            IcloudInbox.pull(selfId: selfId, completion: finished(.icloud))
            group.enter()
            DriveInbox.pull(selfId: selfId, completion: finished(.drive))
        }
        group.notify(queue: .main) { task.setTaskCompleted(success: true) }
    }
}
