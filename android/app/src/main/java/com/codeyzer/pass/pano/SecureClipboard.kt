package com.codeyzer.pass.pano

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.os.SystemClock
import java.security.MessageDigest

/**
 * Gizli metnin panosu (SecureClipboardPlugin; inceleme bulgusu H6). Parola ve kod "gizli" işaretiyle yazılır (Android 13
 * ve sonrasında panonun önizlemesinde ve klavyenin pano geçmişinde görünmez; eski sürümler işareti yok sayar). Süre dolunca
 * silinir: süreç yaşarken zamanlayıcı, süreç dondurulmuş ya da durmuşsa sistem alarmı (ClipboardClearReceiver), uygulama öne
 * gelince de bakılır. Karar ClipboardRule'da. Açık metin tutulmaz, yalnız özeti (bellekte; diske silme zamanı yazılır).
 */
object SecureClipboard {
    private const val PREFS = "codeyzer.pano"
    private const val DEADLINE = "silme"
    /** Android 13'ün ClipDescription.EXTRA_IS_SENSITIVE'i; dize olarak: eski sürümde de yazılır, yok sayılır. */
    private const val SENSITIVE = "android.content.extra.IS_SENSITIVE"

    /** Uygulamanın penceresi odakta mı (MainActivity): pano yalnız o zaman okunabilir. */
    @Volatile
    var focused = false

    private val handler = Handler(Looper.getMainLooper())
    @Volatile
    private var written: String? = null
    private var timer: Runnable? = null

    fun write(context: Context, text: String, sensitive: Boolean, clearAfterSeconds: Double?) {
        val clip = ClipData.newPlainText("Codeyzer Pass", text)
        if (sensitive) clip.description.extras = PersistableBundle().apply { putBoolean(SENSITIVE, true) }
        manager(context).setPrimaryClip(clip)
        cancel(context)
        if (!sensitive || clearAfterSeconds == null || clearAfterSeconds <= 0) return
        val delay = (clearAfterSeconds * 1000).toLong()
        written = digest(text)
        prefs(context).edit().putLong(DEADLINE, System.currentTimeMillis() + delay).apply()
        val app = context.applicationContext
        timer = Runnable { clearIfDue(app) }.also { handler.postDelayed(it, delay) }
        // Süreç dondurulur ya da durursa zamanlayıcı çalışmaz: sistem alarmı uyandırır (kesin saat izni istemez, biraz gecikebilir)
        alarms(context).set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + delay, pending(context))
    }

    /** Silme zamanı geldiyse (zamanlayıcı, alarm, uygulama öne geldi) kurala göre siler. */
    fun clearIfDue(context: Context) {
        if (ClipboardRule.due(System.currentTimeMillis(), deadline(context))) clearNow(context)
    }

    /** Kilitte ve süre dolunca: bekleyen gizli metin varsa kurala göre siler. */
    fun clearNow(context: Context) {
        if (deadline(context) == null) return
        val mark = written
        cancel(context)
        val manager = manager(context)
        val current = if (focused) runCatching { manager.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString() }.getOrNull()?.let(::digest) else null
        if (!ClipboardRule.shouldClear(focused, current, mark)) return
        if (Build.VERSION.SDK_INT >= 28) manager.clearPrimaryClip() else manager.setPrimaryClip(ClipData.newPlainText("", ""))
    }

    private fun cancel(context: Context) {
        timer?.let(handler::removeCallbacks)
        timer = null
        written = null
        prefs(context).edit().remove(DEADLINE).apply()
        alarms(context).cancel(pending(context))
    }

    private fun deadline(context: Context): Long? = prefs(context).getLong(DEADLINE, -1).takeIf { it >= 0 }

    private fun manager(context: Context) = context.getSystemService(ClipboardManager::class.java)

    private fun alarms(context: Context) = context.getSystemService(AlarmManager::class.java)

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun pending(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context.applicationContext, 0, Intent(context.applicationContext, ClipboardClearReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun digest(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }
}
