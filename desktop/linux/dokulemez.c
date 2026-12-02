/*
 * Codeyzer Pass: Linux'ta uygulamanın bütün süreçlerini bellek dökümüne kapatır (dokumanlar/MASAUSTU_LINUX.md 7.10).
 *
 * Paket bu kütüphaneyi Electron programının bağımlılıklarına ekler (patchelf --add-needed; desktop/linux/linux-paket.mjs):
 * program nasıl açılırsa açılsın (menü, uçbirim, güncellemeden sonra yeniden açılış) ve Chromium kendi süreçlerini nasıl
 * çalıştırırsa çalıştırsın (zygote, GPU, yardımcılar), kurucu programın kodundan önce çalışır. exec işareti sıfırlar: yalnız
 * ana süreçte yapmak yetmezdi. Zygote'tan çatallanan arayüz süreçleri (kasanın açık durduğu süreç) işareti miras alır.
 *
 * Dökülemez süreçte (PR_SET_DUMPABLE 0) /proc/<pid>/mem, maps ve environ root'un olur; ptrace ve process_vm_readv aynı
 * kullanıcıya da kapanır (CAP_SYS_PTRACE ister), çekirdek döküm dosyası yazılmaz. Yama'nın ptrace_scope ayarı 0 olan
 * dağıtımlarda (Fedora) aynı kullanıcının programı açık kasanın belleğini böyle okuyamaz.
 *
 * Yalnız Chromium'un setuid korumalı alanı kullanılabiliyorsa yapılır. Dökülemez ana süreç kullanıcı ad alanı kuramaz
 * (/proc/self/uid_map root'un olur), Chromium bu yüzden setuid korumalı alana (chrome-sandbox) geçer; o kullanılamazsa
 * uygulama hiç açılmazdı. Ad alanındaki süreç zaten korunamazdı: ad alanını kuran kullanıcı orada CAP_SYS_PTRACE taşır,
 * aynı kullanıcının programı dökülemez süreci de okurdu.
 *
 * Kararı ana süreç verir, Chromium'un kendi süreçleri (--type=) ona uyar: ana süreç kararı ortam değişkenine yazar,
 * Chromium süreçlerini ortamıyla açar. Süreçler kendileri karar verseydi tutmazdı: Chromium GPU sürecini ve korumasız
 * zygote'u no_new_privs açık başlatır (Fedora'da ölçüldü), ad alanlı korumalı alana dönen uygulamanın zygote'u da
 * dökülemez olup bozulurdu.
 */
#define _GNU_SOURCE
#include <limits.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <unistd.h>

/* chrome-sandbox'ın sahibi; testler kendi kullanıcılarıyla derler (src/__tests__/desktop/dokulemez.test.ts) */
#ifndef KORUMALI_ALAN_SAHIBI
#define KORUMALI_ALAN_SAHIBI 0
#endif

#define KORUMALI_ALAN "chrome-sandbox"
/* Ana sürecin kararı; Chromium'un süreçleri ortamla alır */
#define KARAR "CODEYZER_PASS_DOKULEMEZ"

/** Programın yanındaki chrome-sandbox root'un setuid programı mı ve çalışınca root olabilir mi. */
static int setuid_korumali_alan(void) {
  char yol[PATH_MAX];
  ssize_t uzunluk = readlink("/proc/self/exe", yol, sizeof yol);
  if (uzunluk <= 0 || (size_t)uzunluk >= sizeof yol - sizeof KORUMALI_ALAN) return 0;
  yol[uzunluk] = '\0';
  /* Güncellemeden sonra çalışan eski sürümün yolu "<yol> (deleted)" olur: klasör aynıdır */
  char *ayrac = strrchr(yol, '/');
  if (!ayrac) return 0;
  strcpy(ayrac + 1, KORUMALI_ALAN);

  struct stat dosya;
  if (stat(yol, &dosya) != 0 || !S_ISREG(dosya.st_mode)) return 0;
  if (dosya.st_uid != KORUMALI_ALAN_SAHIBI || !(dosya.st_mode & S_ISUID) || !(dosya.st_mode & S_IXOTH)) return 0;
  /* nosuid bağlanmış diskte ve no_new_privs açıkken (bazı başlatıcılar ve hizmetler) setuid yetki vermez */
  struct statvfs disk;
  if (statvfs(yol, &disk) != 0 || (disk.f_flag & ST_NOSUID)) return 0;
  if (prctl(PR_GET_NO_NEW_PRIVS, 0, 0, 0, 0) != 0) return 0;
  return 1;
}

/** Chromium'un açtığı süreç mi (zygote, GPU, yardımcı): Chromium süreç türünü --type= ile verir, ana süreçte yoktur. */
static int chromium_sureci(int argc, char **argv) {
  for (int i = 1; argv && i < argc; i++) {
    if (strncmp(argv[i], "--type=", 7) == 0) return 1;
  }
  return 0;
}

/* glibc kuruculara programın argümanlarını verir */
__attribute__((constructor)) static void dokulemez(int argc, char **argv, char **ortam) {
  (void)ortam;
  int koru;
  if (chromium_sureci(argc, argv)) {
    const char *karar = getenv(KARAR);
    koru = karar && strcmp(karar, "1") == 0;
  } else {
    koru = setuid_korumali_alan();
    /* Dışarıdan gelen değer geçmez: karar her açılışta yeniden verilir */
    if (koru) {
      setenv(KARAR, "1", 1);
    } else {
      unsetenv(KARAR);
    }
  }
  if (koru) prctl(PR_SET_DUMPABLE, 0, 0, 0, 0);
}
