# R8 yayın derlemesinde açık (25 Aralık 2026; Play'in "DEX kodu optimizasyonu eşiğin altında" uyarısı, ANDROID_UYGULAMASI.md 14.4).
# Bu dosyaya yalnız kütüphanelerin kendi kurallarının ve AAPT'nin karşılamadığı ihtiyaç girer. Bugün böyle bir ihtiyaç yok;
# neyin neyle korunduğu (derlemenin birleştirdiği kurallar: app/build/outputs/mapping/release/configuration.txt):
#   - Capacitor eklentileri ve @PluginMethod yöntemleri: capacitor-android'in tüketici kuralı (`-keep public class * extends
#     com.getcapacitor.Plugin { *; }`, ek açıklamalar). Köprü yöntemleri adlarıyla arar; 47 yöntem ve izin geri çağrısı
#     DEX'te adıyla duruyor (ölçüldü). npm eklentileri capacitor.plugins.json'daki adlarıyla aynı kuralla korunur.
#   - Web görünümünün @JavascriptInterface yöntemleri (Capacitor'ın MessageHandler.postMessage): proguard-android-optimize.txt.
#   - Manifestteki bileşenler (MainActivity, CodeyzerApplication, otomatik doldurma hizmeti ve ekranı, QR ekranı, pano alıcısı)
#     ve yerleşimlerde adıyla anılan görünüm (SheetLayout): AAPT'nin ürettiği kurallar.
#   - PostaWorker: work-runtime'ın kuralı (`-keepnames class * extends androidx.work.ListenableWorker`). Ad kalıcıdır:
#     WorkManager sıradaki işi sınıf adıyla veritabanına yazar, ad değişseydi güncellemeden önce kurulan iş çalışmazdı.
#   - zxing-cpp'nin JNI sınıfları: kütüphanenin kuralı (`-keep class zxingcpp.** { *; }`); yerel yöntemler varsayılan kuralla.
#   - Kriptoda kütüphane yok (Android Keystore ve JCA'nın sistem sağlayıcıları, ML-KEM ve ML-DSA web görünümünde), JSON
#     org.json'la (yansıma yok), Drive girişi Google Play hizmetlerinin kendi kurallarıyla.
# Toptan -dontobfuscate, -dontoptimize, -dontshrink ve -ignorewarnings yazılmaz (ReleaseMinifyTest): ilk üçü Play'in oranlarını
# sıfırlar, sonuncusu yeni bir kütüphanenin gerçek eksik sınıfını gizler. Eksik sınıf için yalnız o sınıfa -dontwarn, gerekçesiyle.

# Yığın izleri satır numarasıyla; kaynak dosyanın adı "SourceFile" olur. Karartılmış izi o derlemenin eşlem dosyası çözer:
# AAB içinde taşır (Play kendisi çözer), her yayın derlemesi app/release/mapping/'e de arşivler (build.gradle).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
