import CodeyzerKopru
import Foundation

/// Mac uygulamasına istekler (desktop/src/mac/autofillBridge.ts). Kasa uzantıda değil, uygulamadadır: hesaplar, parola ve kod
/// oradan istenir, kilidi de uygulama açar. Soket uygulamayla uzantının ortak grup klasöründedir; korumalı alandaki uzantı
/// diskte sadece oraya ulaşabilir. İstekler engelleyicidir, ana iş parçacığında çağrılmaz. Açılışın akışı ortak pakette
/// (CodeyzerKopru › AutofillLoad).
struct Desktop: AutofillDesktop {
    static let appGroup = "4JNG5348BY.com.codeyzer.pass"
    /// Uygulamanın açılış bağlantısı (Electron: app.setAsDefaultProtocolClient).
    static let openURL = URL(string: "codeyzer-pass://ac")!

    func status() throws -> (unlocked: Bool, deviceName: String) {
        let result = try Self.ask(["type": "durum"]) as? [String: Any] ?? [:]
        return (result["unlocked"] as? Bool ?? false, result["deviceName"] as? String ?? "")
    }

    /// Mac'te Touch ID, Apple Watch ya da parola sorulur; kullanıcıyı bekler.
    func unlock() throws {
        _ = try Self.ask(["type": "kilit-ac"], timeout: 180)
    }

    /// Bütün hesaplar: parola ve kod anahtarı gelmez, sadece olup olmadıkları. Siteye uyanları uygulama Chrome
    /// eklentisinin eşleştirmesiyle (kayıt edilebilir alan adı) işaretler: site başına ayrı istek yok.
    func accounts(sites: [String]) throws -> [AutofillAccount] {
        let items = try Self.ask(["type": "hesaplar", "urls": sites]) as? [[String: Any]] ?? []
        return items.compactMap { item in
            guard let id = item["id"] as? String, let title = item["title"] as? String else { return nil }
            return AutofillAccount(
                id: id,
                title: title,
                username: item["username"] as? String ?? "",
                host: item["host"] as? String,
                hasPassword: item["password"] as? Bool ?? false,
                hasCode: item["otp"] as? Bool ?? false,
                matched: item["matched"] as? Bool ?? false,
                linked: item["linked"] as? Bool ?? false
            )
        }
    }

    func credential(_ id: String) throws -> (user: String, password: String) {
        let result = try Self.ask(["type": "kimlik-bilgisi", "accountId": id]) as? [String: Any] ?? [:]
        guard let password = result["password"] as? String else { throw DesktopFailure.refused(Loc.t("Parola alınamadı.")) }
        return (result["username"] as? String ?? "", password)
    }

    /// Hesabın o anki doğrulama kodu; anahtar uygulamada kalır.
    func code(_ id: String) throws -> String {
        let result = try Self.ask(["type": "dogrulama-kodu", "accountId": id]) as? [String: Any] ?? [:]
        guard let code = result["code"] as? String else { throw DesktopFailure.refused(Loc.t("Doğrulama kodu alınamadı.")) }
        return code
    }

    /// Liste açılınca: uygulama önerileri ancak son yazma başarısızsa ya da eskiyse yeniden yazar. Cevabı beklenmez.
    func refreshStaleSuggestions() {
        DispatchQueue.global(qos: .utility).async { _ = try? Self.ask(["type": "oneriler-tazele", "ifStale": true], timeout: 5) }
    }

    /// Sağlayıcı Sistem Ayarları'nda açıldı: uygulama önerileri yeniden yazar (kasa kilitliyse kilit açılınca); sistem
    /// önerileri silmiş olabilir. Önerileri tek yazan uygulamadır.
    func refreshSuggestions() throws {
        _ = try Self.ask(["type": "oneriler-tazele"], timeout: 5)
    }

    private static func ask(_ request: [String: Any], timeout: Int = 20) throws -> Any? {
        guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else {
            throw DesktopFailure.notRunning
        }
        let reply: [String: Any]
        do {
            reply = try DesktopSocket.ask(["request": request], path: folder.appendingPathComponent("doldurma.sock").path, timeout: timeout)
        } catch DesktopSocket.Failure.unreachable {
            throw DesktopFailure.notRunning
        } catch {
            throw DesktopFailure.refused(Loc.t("Codeyzer Pass cevap vermedi."))
        }
        if let message = reply["error"] as? String {
            // Kilit kodla anlaşılır: ileti uygulamanın dilindedir (AGENTS.md 16); eski sürüm kod göndermezdi
            let locked = reply["code"] as? String == "kilitli" || message == "Kasa kilitli."
            throw locked ? DesktopFailure.locked : DesktopFailure.refused(message)
        }
        return reply["result"]
    }
}
