package com.codeyzer.pass.posta

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.codeyzer.pass.MainActivity
import com.codeyzer.pass.drive.DriveInbox
import com.codeyzer.pass.drive.GoogleDriveAccess
import java.util.concurrent.TimeUnit

/**
 * Uygulama kapalıyken bu cihaza bırakılmış mektupları alır: önce aynı ağdaki cihazlardan (PostaFetcher; Mac menü
 * çubuğunda hep açık olduğu için kasası kilitli olsa da bekleyenleri verir), sonra bağlıysa Google Drive kutusundan
 * (DriveInbox). Android'in izin verdiği aralıkla, en sık 15 dakikada bir ve ağ varken; zamanlamaya Android karar verir.
 * Uygulama açılınca kurulur; yapacak bir şey yoksa (eşleşmiş cihaz yok, Drive bağlı değil) hemen biter.
 */
class PostaWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    companion object {
        private const val NAME = "codeyzer-posta"
        /** Önceki sürümün yalnızca Drive'a bakan işi (sınıfı kaldırıldı). */
        private const val DRIVE_ONLY = "codeyzer-drive-posta"
        private const val INTERVAL_MINUTES = 15L
        private const val TAG = "CodeyzerPosta"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<PostaWorker>(INTERVAL_MINUTES, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            val manager = WorkManager.getInstance(context)
            manager.cancelUniqueWork(DRIVE_ONLY)
            manager.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }

    override fun doWork(): Result {
        // Uygulama öndeyken arayüz kendisi eşitler: gelen kutusuna iki yazıcı aynı anda yazmasın
        if (MainActivity.visible) return Result.success()
        // Hata bir sonraki dönemde yeniden denenir. Kayda mektup içeriği yazılmaz, sadece sayılar ve hata.
        runCatching { PostaFetcher.fetch(applicationContext) { MainActivity.visible } }
            .onSuccess { outcome ->
                if (outcome != null) {
                    Log.i(TAG, "Aynı ağda ${outcome.heard} ilan duyuldu, ${outcome.peers} cihazla konuşuldu: ${outcome.letters} mektup gelen kutusuna alındı.")
                }
            }
            .onFailure { Log.w(TAG, "Aynı ağdan alınamadı: ${it.javaClass.simpleName} ${it.message}") }
        if (GoogleDriveAccess.isConnected(applicationContext)) {
            runCatching { DriveInbox.pull(applicationContext) }
                .onSuccess { Log.i(TAG, "Drive kutusuna bakıldı: $it mektup gelen kutusuna alındı.") }
                .onFailure { Log.w(TAG, "Drive kutusuna bakılamadı: ${it.javaClass.simpleName} ${it.message}") }
        }
        return Result.success()
    }
}
