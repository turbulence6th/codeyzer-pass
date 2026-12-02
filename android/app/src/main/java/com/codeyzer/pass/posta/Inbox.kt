package com.codeyzer.pass.posta

import com.codeyzer.pass.vault.KeyFiles
import org.json.JSONArray
import org.json.JSONObject

/**
 * Gelen kutusu: uygulamanın kullandığı dosyanın aynısı (src/app/postOffice.ts), { v: 1, letters: [{ envelope, from,
 * receivedAt }] }. Mektuplar mühürlüdür; kasa açılınca uygulama birleştirir. Uygulama kapalıyken arka plan işi
 * (PostaWorker) aynı ağdan ve Drive'dan gelenleri buraya yazar. Uygulamada: Inbox(VaultFiles.of(context)).
 */
class Inbox(private val files: KeyFiles) {
    /** Eklenen mektup sayısı ve verilenlerden yazmadan sonra kutuda duranlar (eklenen ya da zaten olan). */
    data class Appended(val added: Int, val stored: Set<String>)

    /**
     * Gönderene göre mektuplar eklenir; aynı mektup ikinci kez eklenmez. Kutu doluysa (500 mektup ya da 16 MB) mektup
     * eklenmez, eskisi de atılmaz (inceleme bulgusu H7; uygulamada postOffice.ts › receive): sahte zarflarla doldurulan
     * kutu gerçek mektupları düşürmesin. Mektuplar sırayla alınır, sığmayanla birlikte gerisi bulutta ya da gönderende
     * kalır, kasa açılıp kutu boşalınca gelir. Okuma ve yazma tek işte (KeyFiles.update); uygulama kutuyu karşılaştırarak
     * yazar (KeyFiles.replace): biri ötekinin yazdığını ezmez. Buluttan yalnız kutuda duranlar silinir.
     */
    fun append(envelopes: Map<String, List<JSONObject>>, now: Long = System.currentTimeMillis()): Appended {
        val given = envelopes.values.flatten().mapNotNull { envelope -> envelope.optString("epk").takeIf { it.isNotEmpty() } }.toSet()
        if (given.isEmpty()) return Appended(0, emptySet())
        var result = Appended(0, emptySet())
        files.update(KEY) { raw ->
            val letters = entries(raw)
            val known = ids(letters).toHashSet()
            var bytes = (0 until letters.length()).sumOf { size(letters.optJSONObject(it)?.optJSONObject("envelope")) }
            var added = 0
            fill@ for ((from, group) in envelopes) {
                for (envelope in group) {
                    val epk = envelope.optString("epk")
                    if (epk.isEmpty() || epk in known) continue
                    val size = size(envelope)
                    if (letters.length() >= LIMIT || bytes + size > MAX_BYTES) break@fill
                    known.add(epk)
                    letters.put(JSONObject().put("envelope", envelope).put("from", from).put("receivedAt", now))
                    bytes += size
                    added++
                }
            }
            result = Appended(added, given intersect ids(letters))
            if (added == 0) null else JSONObject().put("v", 1).put("letters", letters).toString()
        }
        return result
    }

    /** Gelen kutusundaki mektupların kimlikleri (zarfın geçici anahtarı, epk). */
    fun ids(): Set<String> = ids(entries(files.read(KEY)))

    /** Zarfın JSON halinin boyutu (uygulamada JSON.stringify(envelope).length). */
    private fun size(envelope: JSONObject?): Int = envelope?.toString()?.length ?: 0

    private fun ids(letters: JSONArray): Set<String> =
        (0 until letters.length()).mapNotNull { letters.optJSONObject(it)?.optJSONObject("envelope")?.optString("epk") }.toSet()

    private fun entries(raw: String?): JSONArray {
        if (raw == null) return JSONArray()
        val inbox = runCatching { JSONObject(raw) }.getOrNull() ?: return JSONArray()
        return if (inbox.optInt("v") == 1) inbox.optJSONArray("letters") ?: JSONArray() else JSONArray()
    }

    companion object {
        const val KEY = "codeyzer.gelen"
        /** Kutunun sınırı (uygulamadaki gibi): 500 mektup ya da zarfların toplamı 16 MB. */
        const val LIMIT = 500
        const val MAX_BYTES = 16 * 1024 * 1024
    }
}
