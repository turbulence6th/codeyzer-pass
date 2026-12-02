package com.codeyzer.pass.qr

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.Size
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.codeyzer.pass.ScreenGuard
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import zxingcpp.BarcodeReader

/**
 * Tam ekran QR tarayıcı (QrScannerPlugin açar): CameraX görüntüsü, kodu zxing-cpp cihazda okur (açık kaynak, Apache-2.0;
 * ağ kodu yok, Google Play hizmetleri gerekmez). ML Kit 2 Aralık 2026'da çıktı: kullanım ölçümünü Google'a gönderiyordu ve
 * kapatılamıyordu (DUYURU_BILDIRIMLERI.md 17.9). İlk okunan değerle kapanır; vazgeçilirse değer dönmez.
 * Eşleştirme QR'ı yoğundur: görüntü 1080p çözümlenir. Odak kameranın sürekli odağındadır, dokunulan yere ayrıca
 * odaklanır; yakınlaştırma sadece kullanıcının elinde (iki parmak). Otomatik yakınlaştırma ve aralıklı odak tetikleme
 * denendi: görüntüyü kendiliğinden büyütmesi rahatsız ediyordu, aralıklı odak da netliği oynatıyordu.
 */
class QrScannerActivity : AppCompatActivity() {
    companion object {
        const val RESULT_VALUE = "value"
        /** Ekranın metinleri (ipucu: ne okutulacağı; tip: odaklama notu; vazgeç düğmesi), JS'ten. */
        const val TEXT_HINT = "hint"
        const val TEXT_TIP = "tip"
        const val TEXT_CANCEL = "cancel"
        val TEXTS = listOf(TEXT_HINT, TEXT_TIP, TEXT_CANCEL)
        /** Dokunulan yere odak bu kadar sürer, sonra sürekli odağa dönülür. */
        private const val FOCUS_HOLD_MS = 3_000L

        /** Açık tarayıcı: arayüz taramayı iptal edebilsin (QrScannerPlugin.cancel). */
        @Volatile
        var current: QrScannerActivity? = null

        /**
         * Yalnız QR. Eşleştirme QR'ı yoğundur: daha çok deneme (tryHarder), döndürülmüş ve eğik kod da okunur. Metin olduğu
         * gibi (PLAIN): okuyucu karakter dönüştürmez, ML Kit'in rawValue'su gibi.
         */
        fun reader(): BarcodeReader = BarcodeReader().apply {
            options.formats = setOf(BarcodeReader.Format.QR_CODE)
            options.tryHarder = true
            options.tryRotate = true
            options.textMode = BarcodeReader.TextMode.PLAIN
        }

        /** Okunan kodlardan ilk boş olmayan metin. */
        fun firstText(results: List<BarcodeReader.Result>): String? = results.firstNotNullOfOrNull { it.text?.takeIf(String::isNotEmpty) }
    }

    private lateinit var preview: PreviewView
    private lateinit var analysis: ExecutorService
    /** Yalnız analiz iş parçacığında kullanılır. */
    private val reader = reader()
    private var camera: Camera? = null
    private var finished = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Kamerada kurulum anahtarı ve eşleştirme kodu görünür: ana ekranın ekran koruması (inceleme bulgusu H21)
        ScreenGuard.follow(this)
        current = this
        analysis = Executors.newSingleThreadExecutor()
        setContentView(layout())
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            val provider = runCatching { providerFuture.get() }.getOrNull() ?: return@addListener finishWith(null)
            val selector = when {
                provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA) -> CameraSelector.DEFAULT_BACK_CAMERA
                provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA) -> CameraSelector.DEFAULT_FRONT_CAMERA
                else -> return@addListener finishWith(null)
            }
            val resolution = ResolutionSelector.Builder()
                .setResolutionStrategy(ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                .build()
            val cameraPreview = Preview.Builder().setResolutionSelector(resolution).build().also { it.setSurfaceProvider(preview.surfaceProvider) }
            val imageAnalysis = ImageAnalysis.Builder()
                .setResolutionSelector(resolution)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
            provider.unbindAll()
            val bound = provider.bindToLifecycle(this, selector, cameraPreview, imageAnalysis)
            camera = bound
            imageAnalysis.setAnalyzer(analysis, ::analyze)
        }, ContextCompat.getMainExecutor(this))
    }

    private fun focus(x: Float, y: Float) {
        val camera = camera ?: return
        if (preview.width == 0) return
        val action = FocusMeteringAction.Builder(preview.meteringPointFactory.createPoint(x, y), FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
            .setAutoCancelDuration(FOCUS_HOLD_MS, TimeUnit.MILLISECONDS)
            .build()
        if (camera.cameraInfo.isFocusMeteringSupported(action)) camera.cameraControl.startFocusAndMetering(action)
    }

    private fun zoom(ratio: Float) {
        val camera = camera ?: return
        val state = camera.cameraInfo.zoomState.value ?: return
        camera.cameraControl.setZoomRatio(ratio.coerceIn(state.minZoomRatio, state.maxZoomRatio))
    }

    private fun analyze(proxy: ImageProxy) {
        val value = try {
            firstText(reader.read(proxy))
        } catch (error: Exception) {
            null
        } finally {
            proxy.close()
        }
        value?.let(::finishWith)
    }

    fun finishWith(value: String?) {
        runOnUiThread {
            if (finished) return@runOnUiThread
            finished = true
            setResult(if (value != null) Activity.RESULT_OK else Activity.RESULT_CANCELED, Intent().putExtra(RESULT_VALUE, value))
            finish()
        }
    }

    override fun onDestroy() {
        if (current === this) current = null
        analysis.shutdown()
        super.onDestroy()
    }

    /** Kamera görüntüsü, ortada çerçeve, üstte yönerge, altta vazgeç. */
    private fun layout(): View {
        val dp = { value: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt() }
        // Kodu hizalamak sürebilir: tarama açıkken ekran kararmasın
        preview = PreviewView(this).apply { keepScreenOn = true }
        val pinch = ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                val ratio = camera?.cameraInfo?.zoomState?.value?.zoomRatio ?: return false
                zoom(ratio * detector.scaleFactor)
                return true
            }
        })
        // İki parmak yakınlaştırır, tek dokunuş oraya odaklar
        preview.setOnTouchListener { view, event ->
            pinch.onTouchEvent(event)
            if (event.action == MotionEvent.ACTION_UP && !pinch.isInProgress) {
                focus(event.x, event.y)
                view.performClick()
            }
            true
        }
        val frame = View(this).apply {
            background = GradientDrawable().apply {
                cornerRadius = dp(20).toFloat()
                setStroke(dp(3), Color.parseColor("#5EEAD4"))
            }
        }
        val hint = TextView(this).apply {
            text = listOfNotNull(intent.getStringExtra(TEXT_HINT), intent.getStringExtra(TEXT_TIP)).filter { it.isNotBlank() }.joinToString("\n")
            setTextColor(Color.WHITE)
            textSize = 16f
            gravity = Gravity.CENTER
            setShadowLayer(8f, 0f, 0f, Color.BLACK)
        }
        val cancel = Button(this).apply {
            text = intent.getStringExtra(TEXT_CANCEL) ?: "Cancel"
            setOnClickListener { finishWith(null) }
        }
        return FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(preview, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
            addView(frame, FrameLayout.LayoutParams(dp(260), dp(260), Gravity.CENTER))
            addView(hint, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP).apply {
                topMargin = dp(72)
                leftMargin = dp(24)
                rightMargin = dp(24)
            })
            addView(cancel, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(48)
            })
        }
    }
}
