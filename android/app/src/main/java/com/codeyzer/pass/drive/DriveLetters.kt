package com.codeyzer.pass.drive

import org.json.JSONObject

/**
 * Drive kutusunun mektup dosyaları (uygulamada DriveCloudPostService.ts › planDriveFetch, iPhone'da CodeyzerKasa.DriveInboxPull.plan;
 * ortak örnek test-verileri/posta/alindi.json). Kasası kilitli cihaz gelen kutusuna aldığı mektubu silmez, "alındı" diye
 * işaretler (POSTA_VE_BULUT.md 3.12 › Alındı işareti; 27 Aralık 2026): dosyanın türü (`tur`) "mektup"tan "alindi"ye döner,
 * içerik ve öteki özellikler kalır. Kasa açılınca uygulama siler. Saf: girdisi Drive'ın listesi, sistemle konuşmaz.
 */
object DriveLetters {
    const val LETTER = "mektup"
    const val HELD = "alindi"

    /** İşaretleme: tek PATCH. HttpURLConnection PATCH göndermez: POST ve X-HTTP-Method-Override (Google'ın API'leri kabul eder). */
    const val HOLD_METHOD = "POST"
    val HOLD_HEADERS = mapOf("X-HTTP-Method-Override" to "PATCH", "Content-Type" to "application/json; charset=UTF-8")
    const val HOLD_BODY = """{"appProperties":{"tur":"alindi"}}"""

    /** İndirilecek ya da atlanan mektup dosyası; held: alındı işaretli. */
    data class File(val id: String, val letterId: String, val from: String, val size: Long, val held: Boolean)

    data class Plan(val download: List<File>, val skip: List<File>)

    /**
     * Kutunun dosyalarından (eskiden yeniye) indirilecekler ve atlananlar: türü mektup ya da alındı olmayan, kimliği ya da
     * göndereni olmayan dosyaya dokunulmaz; işaretli mektuptan gelen kutusunda duran atlanır, olmayan (kutu kayboldu, hesaba giren
     * biri işaretledi) yeniden indirilir; bekleyen her zaman indirilir.
     */
    fun plan(files: List<JSONObject>, inbox: Set<String>): Plan {
        val download = mutableListOf<File>()
        val skip = mutableListOf<File>()
        for (file in files) {
            val properties = file.optJSONObject("appProperties") ?: continue
            val kind = properties.optString("tur")
            val id = file.optString("id")
            val letterId = properties.optString("kimlik")
            val from = properties.optString("gonderen")
            if ((kind != LETTER && kind != HELD) || id.isEmpty() || letterId.isEmpty() || from.isEmpty()) continue
            val planned = File(id, letterId, from, file.optLong("size"), kind == HELD)
            if (planned.held && letterId in inbox) skip.add(planned) else download.add(planned)
        }
        return Plan(download, skip)
    }

    /**
     * İşaretleme kalıcı olarak reddedildi (istek ya da alan geçersiz): mektup silinir. Ağ hatası (durum yok), belirteç, izin ya da
     * hız sınırı (401, 403, 408, 429), zaten olmayan dosya (404) ve sunucu hatası geçicidir: mektup işaretsiz kalır, sonraki bakış
     * yeniden alır (uygulamada holdRefusedForGood; ortak örnek alindi.json › isaretlenemeyince).
     */
    fun holdRefusedForGood(status: Int?): Boolean =
        status != null && status in 400..499 && status !in listOf(401, 403, 404, 408, 429)

    /** Cihazın kutusu: yalnız alıcı sorulur, tür plan'da süzülür (önceki sürüm yalnız tur='mektup'u sorar: işaretliyi görmez). */
    fun boxQuery(deviceId: String): String = property("alici", deviceId)

    private fun property(key: String, value: String): String {
        val quoted = value.replace("\\", "\\\\").replace("'", "\\'")
        return "appProperties has { key='$key' and value='$quoted' }"
    }
}
