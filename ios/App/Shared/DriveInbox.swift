import CodeyzerKasa
import Foundation

/// Google Drive kutusundaki mektupları gelen kutusuna alır ve Drive'dan siler (iCloud'daki IcloudInbox'ın karşılığı):
/// otomatik doldurma (Face ID'den sonra) ve arka plan yenilemesi kullanır. Drive'ın bildirimi yoktur, bakmak bu
/// anlarla sınırlıdır. Cihaz kimliği ağ sırlarından, belirteçler Anahtar Zinciri'nden gelir (erişim belirteci uygulama ve
/// uzantıyla ortak, süresi dolmadıkça yenisi istenmez); kasa anahtarı gerekmez. Drive'a bağlı değilse hiçbir şey yapmaz.
/// Dosya biçimi uygulamanınkiyle aynı (src/services/cloudPost/DriveCloudPostService.ts): gizli uygulama klasöründe
/// mektup başına dosya, alıcı, gönderen ve kimlik uygulamaya özel özelliklerde. Mektuplar dörder dörder indirilir, her
/// grup kutuya eklenir (CodeyzerKasa.DriveInboxPull; inceleme bulgusu O5).
enum DriveInbox {
    private static let api = "https://www.googleapis.com/drive/v3"

    /// Eklenen mektup sayısı ve bakışın tamamlanıp tamamlanmadığı (kutu boşaltıldı; bağlı değilse, belirteç alınamadıysa ya
    /// da dosya kaldıysa false). Ana iş parçacığında değil.
    static func pull(selfId: String, completion: @escaping (_ added: Int, _ complete: Bool) -> Void) {
        Task {
            do {
                guard let token = try await GoogleDriveAuth.accessToken() else { return completion(0, false) }
                let outcome = try await DriveInboxPull.run(Box(selfId: selfId, token: TokenHolder(token.value)), append: Inbox.append)
                completion(outcome.added, outcome.complete)
            } catch {
                completion(0, false)
            }
        }
    }

    /// Bakış boyunca kullanılan erişim belirteci. Google reddederse (401) yenisi bir kez istenir; aynı anda reddedilen
    /// istekler aynı yenilemeyi bekler.
    private actor TokenHolder {
        private var current: String
        private var renewing: Task<String?, Error>?

        init(_ token: String) {
            current = token
        }

        func value() -> String {
            current
        }

        func renew(after rejected: String) async throws -> String? {
            if current != rejected { return current }
            if let renewing { return try await renewing.value }
            let task = Task { try await GoogleDriveAuth.accessToken(stale: rejected)?.value }
            renewing = task
            defer { renewing = nil }
            let fresh = try await task.value
            if let fresh { current = fresh }
            return fresh
        }
    }

    private struct Box: DriveLetterFiles {
        let selfId: String
        let token: TokenHolder

        /// Eskiden yeniye, en çok bir bakışın sınırı kadar dosya (inceleme bulgusu H7); boyut Drive'ın listesinden.
        func list() async throws -> [DriveLetterFile] {
            var result: [DriveLetterFile] = []
            var pageToken: String?
            repeat {
                var components = URLComponents(string: "\(api)/files")!
                components.queryItems = [
                    URLQueryItem(name: "spaces", value: "appDataFolder"),
                    URLQueryItem(name: "q", value: "\(property("tur", "mektup")) and \(property("alici", selfId))"),
                    URLQueryItem(name: "fields", value: "nextPageToken,files(id,appProperties,size)"),
                    URLQueryItem(name: "orderBy", value: "createdTime"),
                    URLQueryItem(name: "pageSize", value: String(min(1000, CloudFetchLimit.letters - result.count))),
                ] + (pageToken.map { [URLQueryItem(name: "pageToken", value: $0)] } ?? [])
                let page = (try JSONSerialization.jsonObject(with: try await request(components.url!))) as? [String: Any]
                for file in page?["files"] as? [[String: Any]] ?? [] {
                    guard let id = file["id"] as? String else { continue }
                    let properties = file["appProperties"] as? [String: String] ?? [:]
                    // Drive boyutu metin olarak verir
                    let size = (file["size"] as? String).flatMap { Int($0) }
                    result.append(DriveLetterFile(fileId: id, letterId: properties["kimlik"], from: properties["gonderen"], size: size))
                }
                pageToken = page?["nextPageToken"] as? String
            } while pageToken != nil && result.count < CloudFetchLimit.letters
            return Array(result.prefix(CloudFetchLimit.letters))
        }

        func download(_ fileId: String) async throws -> Data {
            try await request(file(fileId, media: true))
        }

        func delete(_ fileId: String) async throws {
            _ = try await request(file(fileId, media: false), method: "DELETE")
        }

        private func file(_ fileId: String, media: Bool) -> URL {
            var components = URLComponents(string: api)!
            components.path += "/files/\(fileId)"
            if media { components.queryItems = [URLQueryItem(name: "alt", value: "media")] }
            return components.url!
        }

        /// Belirteç reddedilirse bir kez yenisiyle (uygulamadaki DriveCloudPostService.call gibi).
        private func request(_ url: URL, method: String = "GET") async throws -> Data {
            let current = await token.value()
            var (data, status) = try await send(url, method, current)
            if status == 401, let fresh = try await token.renew(after: current) {
                (data, status) = try await send(url, method, fresh)
            }
            // Zaten silinmiş dosya hata sayılmaz
            guard (200..<300).contains(status) || (method == "DELETE" && status == 404) else {
                throw GoogleDriveAuth.OAuthError(code: "http-\(status)")
            }
            return data
        }

        private func send(_ url: URL, _ method: String, _ token: String) async throws -> (Data, Int) {
            var request = URLRequest(url: url, timeoutInterval: 30)
            request.httpMethod = method
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            let (data, response) = try await URLSession.shared.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        }

        private func property(_ key: String, _ value: String) -> String {
            let quoted = value.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "'", with: "\\'")
            return "appProperties has { key='\(key)' and value='\(quoted)' }"
        }
    }
}
