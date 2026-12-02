package com.codeyzer.pass.drive

import android.content.Context
import com.codeyzer.pass.posta.FetchLimit
import com.codeyzer.pass.posta.Inbox
import com.codeyzer.pass.vault.VaultFiles
import com.google.android.gms.auth.GoogleAuthUtil
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Google Drive kutusundaki mektupları gelen kutusuna alır ve Drive'dan siler (iPhone'daki DriveInbox'ın karşılığı):
 * uygulama kapalıyken arka plan işi (PostaWorker) çağırır. Mektuplar açılmaz, kasa anahtarı gerekmez; kasa açılınca
 * uygulama birleştirir. Biçim uygulamanınkiyle aynı: Drive'da mektup başına dosya, alıcı, gönderen ve kimlik uygulamaya
 * özel özelliklerde (src/services/cloudPost/DriveCloudPostService.ts).
 */
object DriveInbox {
    private const val API = "https://www.googleapis.com/drive/v3"
    private const val PROFILE = "codeyzer.cihaz"
    private const val TIMEOUT_MS = 30_000

    /** Belirteci Drive reddetti (süresi doldu ya da geri alındı). */
    private class Unauthorized : IOException("Google Drive belirteci reddetti.")

    /** Dosya sınırdan büyük: okunamayan sayılır (Drive'ın listedeki boyutu tutmazsa diye, okurken de denetlenir). */
    private class TooLarge : IOException("Mektup çok büyük.")

    /** Gelen kutusuna eklenen mektup sayısı; Drive'a bağlı değilse ya da kasa kurulmamışsa 0. Ağ hatası yukarı çıkar. */
    fun pull(context: Context): Int {
        val selfId = selfId(context) ?: return 0
        val token = GoogleDriveAccess.silentToken(context) ?: return 0
        return try {
            pull(context, selfId, token)
        } catch (rejected: Unauthorized) {
            // Play hizmetlerinin önbelleğindeki belirteç reddedildi: silinir, bir kez yenisiyle denenir
            GoogleAuthUtil.clearToken(context, token)
            pull(context, selfId, GoogleDriveAccess.silentToken(context) ?: return 0)
        }
    }

    private fun pull(context: Context, selfId: String, token: String): Int {
        val envelopes = LinkedHashMap<String, MutableList<JSONObject>>()
        val files = HashMap<String, String>()
        // Eskiden yeniye, bir bakışın sınırına kadar (inceleme bulgusu H7): gerisi Drive'da kalır, sonraki bakışta gelir
        val listed = list(token, "${property("tur", "mektup")} and ${property("alici", selfId)}", FetchLimit.LETTERS)
        // Açılamayacak kadar büyük mektup indirilmez, okunamayan gibi silinir
        val (oversized, fitting) = listed.partition { it.optLong("size") > FetchLimit.LETTER_BYTES }
        for (file in oversized) runCatching { request(token, "$API/files/${file.optString("id")}", "DELETE") }
        for (file in FetchLimit.select(fitting) { it.optLong("size") }) {
            val properties = file.optJSONObject("appProperties") ?: continue
            val id = properties.optString("kimlik")
            val from = properties.optString("gonderen")
            val fileId = file.optString("id")
            if (id.isEmpty() || from.isEmpty() || fileId.isEmpty()) continue
            // Ağ hatası yukarı çıkar (mektup kutuda kalır); sadece okunamayan içerik silinir
            val envelope = runCatching { JSONObject(request(token, "$API/files/$fileId?alt=media", limit = FetchLimit.LETTER_BYTES)) }
                .onFailure { if (it is IOException && it !is TooLarge) throw it }
                .getOrNull()
            if (envelope == null) {
                // Okunamayan dosya kutuda kalmasın: her bakışta yeniden indirilirdi
                runCatching { request(token, "$API/files/$fileId", "DELETE") }
                continue
            }
            envelopes.getOrPut(from) { mutableListOf() }.add(envelope)
            files[id] = fileId
        }
        // Sadece gelen kutusunda duranlar Drive'dan silinir: gönderen ulaştığını böyle öğrenir. Kutu doluysa gerisi
        // Drive'da kalır (inceleme bulgusu H7). Arayüz (arka planda da çalışır) kutuyu karşılaştırarak yazar, eklenenleri
        // ezmez (inceleme bulgusu O3).
        val appended = Inbox(VaultFiles.of(context)).append(envelopes)
        for ((id, fileId) in files) if (id in appended.stored) runCatching { request(token, "$API/files/$fileId", "DELETE") }
        return appended.added
    }

    private fun selfId(context: Context): String? {
        val profile = VaultFiles.read(context, PROFILE) ?: return null
        return runCatching { JSONObject(profile).getJSONObject("self").getString("deviceId") }.getOrNull()?.takeIf { it.isNotEmpty() }
    }

    /** En çok `limit` dosya, oluşturulma sırasıyla; boyut Drive'ın listesinden (metin olarak gelir, optLong çevirir). */
    private fun list(token: String, query: String, limit: Int): List<JSONObject> {
        val files = mutableListOf<JSONObject>()
        var pageToken: String? = null
        do {
            val params = mapOf(
                "spaces" to "appDataFolder",
                "q" to query,
                "fields" to "nextPageToken,files(id,appProperties,size)",
                "orderBy" to "createdTime",
                "pageSize" to minOf(1000, limit - files.size).toString(),
            ) + (pageToken?.let { mapOf("pageToken" to it) } ?: emptyMap())
            val url = "$API/files?" + params.entries.joinToString("&") { "${it.key}=${URLEncoder.encode(it.value, "UTF-8")}" }
            val page = JSONObject(request(token, url))
            val items = page.optJSONArray("files") ?: JSONArray()
            for (i in 0 until items.length()) items.optJSONObject(i)?.let(files::add)
            pageToken = page.optString("nextPageToken").takeIf { it.isNotEmpty() }
        } while (pageToken != null && files.size < limit)
        return files.take(limit)
    }

    /** limit: gövdenin en büyük boyutu (bayt); aşarsa TooLarge, fazlası okunmaz. */
    private fun request(token: String, url: String, method: String = "GET", limit: Int = Int.MAX_VALUE): String {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.setRequestProperty("Authorization", "Bearer $token")
            val status = connection.responseCode
            if (status == 401) throw Unauthorized()
            // Zaten silinmiş dosya hata sayılmaz
            if (method == "DELETE" && status == 404) return ""
            if (status !in 200..299) throw IOException("Google Drive isteği reddetti ($status).")
            return connection.inputStream.use { input -> readAtMost(input, limit).toString(Charsets.UTF_8) }
        } finally {
            connection.disconnect()
        }
    }

    /** Gövde parça parça okunur, sınırı aşınca durur (InputStream.readNBytes Android 13'ten önce yok). */
    private fun readAtMost(input: InputStream, limit: Int): ByteArray {
        val body = ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val read = input.read(buffer)
            if (read < 0) return body.toByteArray()
            body.write(buffer, 0, read)
            if (body.size() > limit) throw TooLarge()
        }
    }

    private fun property(key: String, value: String): String {
        val quoted = value.replace("\\", "\\\\").replace("'", "\\'")
        return "appProperties has { key='$key' and value='$quoted' }"
    }
}
