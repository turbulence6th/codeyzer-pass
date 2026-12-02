package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.KeyFiles
import org.json.JSONArray
import org.json.JSONObject

/** İkinci kat tarayıcıya verilen izin: paket adı ve listede tutan imza özeti (TrustedBrowsers.fingerprint biçimi). */
data class BrowserApproval(val packageName: String, val fingerprint: String)

/**
 * Kullanıcının ikinci kat tarayıcılar için kararları (TrustedBrowsers; inceleme bulgusu H22). trusted: "Bu tarayıcıya güven"
 * dedikleri; asked: ilk karşılaşmanın bilgisi gösterilenler (bilgi bir kez gösterilir, sonra güvenmek doğrulanmamış tarayıcı
 * onayında seçilebilir). İzin paket adına ve imza özetine bağlıdır: aynı adla başka bir imzayla yüklenen uygulamaya geçmez.
 * Cihaza özeldir, eşitlenmez. Düz JSON, kasa klasöründe (codeyzer.guvenilen-tarayicilar; yedeklenmez): hangi tarayıcıya
 * güvenildiği gizli değil, kasa kilitliyken de okunur (öneriler kilit açılmadan çıkar). Ayarlar › İzinler'de görülür ve
 * geri alınır (AutofillPlugin › approvedBrowsers, revokeBrowser). Geri almak bilgiyi de siler: tarayıcıyla bir dahaki
 * karşılaşmada yeniden gösterilir.
 */
class BrowserApprovals(val trusted: Set<BrowserApproval> = emptySet(), val asked: Set<BrowserApproval> = emptySet()) {
    fun trusts(approval: BrowserApproval): Boolean = approval in trusted

    /** İlk karşılaşmanın bilgisi gösterildi mi; güvenilen de gösterilmiş sayılır. */
    fun asked(approval: BrowserApproval): Boolean = approval in asked || approval in trusted

    fun trust(approval: BrowserApproval): BrowserApprovals = BrowserApprovals(trusted + approval, asked + approval)

    fun ask(approval: BrowserApproval): BrowserApprovals = BrowserApprovals(trusted, asked + approval)

    /** Paketin bütün izinleri ve bilgisi kalkar (her imza özetiyle). */
    fun revoke(packageName: String): BrowserApprovals =
        BrowserApprovals(trusted.filterTo(HashSet()) { it.packageName != packageName }, asked.filterTo(HashSet()) { it.packageName != packageName })

    /** Güvenilen paketler, sıralı ve tekrarsız (Ayarlar › İzinler). */
    val packages: List<String> get() = trusted.map { it.packageName }.distinct().sorted()

    fun encode(): String = JSONObject().put("v", 1).put("trusted", encode(trusted)).put("asked", encode(asked)).toString()

    private fun encode(approvals: Set<BrowserApproval>): JSONArray =
        JSONArray(approvals.sortedWith(compareBy({ it.packageName }, { it.fingerprint })).map { JSONObject().put("package", it.packageName).put("cert", it.fingerprint) })

    companion object {
        /** Depo anahtarı (kasa klasöründe, VaultFiles; arayüzün deposuyla aynı klasör ama arayüz okumaz). */
        const val STORE_KEY = "codeyzer.guvenilen-tarayicilar"

        /** Bozuk dosya ya da geçersiz öğe (paket adı, özet) yok sayılır: izin verilmemiş sayılır. */
        fun decode(json: String?): BrowserApprovals {
            val root = json?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return BrowserApprovals()
            return BrowserApprovals(entries(root.optJSONArray("trusted")), entries(root.optJSONArray("asked")))
        }

        private fun entries(list: JSONArray?): Set<BrowserApproval> = (0 until (list?.length() ?: 0)).mapNotNullTo(HashSet()) { index ->
            val item = list?.optJSONObject(index) ?: return@mapNotNullTo null
            val name = item.optString("package").takeIf(AppLinks::isPackageName) ?: return@mapNotNullTo null
            val cert = item.optString("cert").takeIf(AppLinks::isFingerprint) ?: return@mapNotNullTo null
            BrowserApproval(name, cert)
        }

        fun read(files: KeyFiles): BrowserApprovals = decode(files.read(STORE_KEY))

        /** Okuma ve yazma tek işte (KeyFiles.update): doldurma ekranı ve arayüz aynı anda değiştirse de biri ötekini ezmez. */
        fun change(files: KeyFiles, change: (BrowserApprovals) -> BrowserApprovals) {
            files.update(STORE_KEY) { stored -> change(decode(stored)).encode() }
        }
    }
}
