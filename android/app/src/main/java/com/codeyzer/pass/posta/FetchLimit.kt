package com.codeyzer.pass.posta

/**
 * Bir bakışta buluttan alınan en çok mektup ve zarfların toplam boyutu: gelen kutusunun sınırı (inceleme bulgusu H7;
 * uygulamada CLOUD_FETCH_LETTERS, src/services/cloudPost/CloudPostService.ts; iPhone'da CodeyzerKasa.CloudFetchLimit).
 * Google hesabına giren biri kutuyu binlerce büyük dosyayla doldurursa arka plan işi belleği aşmasın; gerisi kutuda
 * kalır, sonraki bakışta gelir. Tek mektup eşitleme motorunun zarf sınırını geçemez: daha büyüğü açılamaz, indirilmeden
 * silinir.
 */
object FetchLimit {
    const val LETTERS = 500
    const val BYTES = 16 * 1024 * 1024
    const val LETTER_BYTES = 16 * 1024 * 1024

    /**
     * Bir bakışta listelenen en çok dosya: bekleyenler ve "alındı" diye işaretlenip gelen kutusunda duranlar (en çok gelen kutusu
     * kadar; uygulamada CLOUD_LIST_FILES). İşaretliler indirilmez, mektup sınırına girmez.
     */
    const val LISTED = 1000

    /** Sırayla, bakışın sınırına kadar: en çok LETTERS mektup, toplamı en çok BYTES (ilk mektup her zaman alınır). */
    fun <T> select(items: List<T>, size: (T) -> Long): List<T> {
        var total = 0L
        val selected = mutableListOf<T>()
        for (item in items) {
            val next = size(item)
            if (selected.size >= LETTERS || (selected.isNotEmpty() && total + next > BYTES)) break
            selected.add(item)
            total += next
        }
        return selected
    }
}
