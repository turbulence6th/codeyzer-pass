/**
 * Linux güncellemesinin imza anahtarları (Ed25519; SPKI DER'in base64'ü; MASAUSTU_UYGULAMASI.md 7.11). Sürümün
 * latest-linux.yml'si yayında bu anahtarların özel eşiyle imzalanır (scripts/yayin/linux-imza.mjs), uygulama imzası
 * doğrulanmayan paketi kurmaz (updateSignature.ts). Özel anahtar depoda değil, geliştiricinin Mac'inde
 * (~/Projeler/codeyzer-pass-sertifika/guncelleme-ed25519.pem, izinleri 600).
 *
 * Anahtar değişecekse yenisi önce buraya eklenir ve bir sürümle dağıtılır; sonraki sürümler yeni anahtarla imzalanır, eski
 * anahtar ancak kullanıcılar yeni sürüme geçtikten sonra çıkarılır. İmza betiği bu dosyadaki anahtarları okur.
 */
export const LINUX_UPDATE_KEYS: readonly string[] = ['MCowBQYDK2VwAyEAWzWN2rn0+7AMidLysD/C4iMCYfppnECLom27REjOkvU='];
