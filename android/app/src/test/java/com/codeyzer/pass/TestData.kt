package com.codeyzer.pass

import org.json.JSONArray
import org.json.JSONObject

/**
 * Diller arası ortak test verisi (depo kökünde test-verileri/, Gradle test kaynağı; TEST_STRATEJISI.md 9.5): aynı biçimi
 * yazan ve okuyan TypeScript, Kotlin ve Swift testleri aynı dosyayı okur.
 */
object TestData {
    fun text(path: String): String = TestData::class.java.getResource("/$path")?.readText() ?: error("Test verisi yok: $path")

    fun json(path: String): JSONObject = JSONObject(text(path))

    /**
     * JSON'u düz Kotlin değerlerine çevirir (nesne → Map, dizi → List): anahtar sırası fark etmeden karşılaştırılsın. Derleme
     * Android'in org.json taslağına bakar, onda similar ve toMap yok.
     */
    fun plain(value: Any?): Any? = when (value) {
        is JSONObject -> value.keys().asSequence().associateWith { plain(value.opt(it)) }
        is JSONArray -> (0 until value.length()).map { plain(value.opt(it)) }
        JSONObject.NULL -> null
        is Int -> value.toLong()
        else -> value
    }
}
