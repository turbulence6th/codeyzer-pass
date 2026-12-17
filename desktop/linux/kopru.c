/*
 * Codeyzer Pass: Chrome'un başlattığı köprü programı (native messaging), Linux (dokumanlar/CHROME_EKLENTISI.md 6.3, 6.8;
 * MASAUSTU_LINUX.md 7.10 › Chrome köprüsü). macOS'taki Codeyzer Pass Bridge'in (apple/Sources/codeyzer-pass-host) ve
 * Windows yardımcısının köprü kipinin (desktop/windows/yardimci.cpp) karşılığı. Pencere açmaz, kasaya erişmez; mesaj taşır.
 * - Chrome yönü: 4 bayt (little-endian) uzunluk + UTF-8 JSON; çıktıya başka hiçbir şey yazılmaz.
 * - Uygulama yönü: yerel soket, 4 bayt (big-endian) uzunluk + JSON (desktop/src/framing.ts); her istek ayrı bağlantıdır.
 * Argümanlar: <soket yolu> <eklenti kökeni (Chrome ekler)>
 *
 * Kod imzasının yerine (inceleme bulgusu H23) iki uç:
 * - Uygulama, sokete bağlananın bu program olduğunu çekirdekten öğrenir: paket programı root'un ve kendi grubunun
 *   (codeyzer-pass) setgid programı olarak kurar (/usr/libexec/codeyzer-pass/kopru, 2755). Bağlantının kimlik bilgisinde
 *   (SO_PEERCRED) o grup yalnız bu programdan gelir; aynı kullanıcının başka bir programı o grupla çalışamaz. Setgid
 *   program çekirdekte dökülemez açılır (ptrace ve /proc/<pid>/mem kapalı) ve LD_PRELOAD'u yok sayar.
 * - Program kendisini başlatanın bilinen bir tarayıcı olduğunu ve Chrome'la konuştuğu kanalların (standart giriş ve
 *   çıkış) o tarayıcının elindeki borular olduğunu denetler. Başlatıcı betik ve tarayıcı kaydı kullanıcının dosyalarıdır:
 *   betiği değiştiren bir program köprüyü tarayıcının çocuğu olarak açıp girişini ve çıkışını kendi borularına
 *   yönlendirebilirdi (exec ... < boru > boru); boru tarayıcının elinde değilse program açılmaz.
 */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <limits.h>
#include <pthread.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/fsuid.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/types.h>
#include <sys/un.h>
#include <unistd.h>

/* Eklentiden gelen istekler küçüktür; bundan büyüğü bozuk veya kötü niyetli sayılır. */
#define MAX_REQUEST_BYTES (64 * 1024)
/* Uygulamanın cevap sınırı (desktop/src/framing.ts › MAX_FRAME_BYTES). */
#define MAX_REPLY_BYTES (17 * 1024 * 1024)
/* Eşleştirme onayı ve polkit'in sorusu kullanıcıyı bekler. */
#define REQUEST_TIMEOUT_SECONDS 180

static const char NOT_RUNNING[] = "{\"error\":\"Masaüstü uygulaması çalışmıyor.\"}";

/*
 * Köprüyü başlatabilen tarayıcılar: dağıtımın ya da üreticinin paketinin kurduğu programlar (kararlı, beta, geliştirici).
 * Bu klasörlere yalnız root yazar; dosyanın sahibi ayrıca denetlenir. Snap ve Flatpak tarayıcılar bilgisayarın köprüsünü
 * başlatamaz (korumalı alan), listede yoktur. Kayıt klasörleri desktop/src/nativeHost.ts › browserDirs.
 */
static const char *const BROWSERS[] = {
    "/opt/google/chrome/chrome",
    "/opt/google/chrome-beta/chrome",
    "/opt/google/chrome-unstable/chrome",
    "/opt/google/chrome-canary/chrome",
    "/opt/microsoft/msedge/msedge",
    "/opt/microsoft/msedge-beta/msedge",
    "/opt/microsoft/msedge-dev/msedge",
    "/opt/brave.com/brave/brave",
    "/opt/brave.com/brave-beta/brave",
    "/opt/brave.com/brave-nightly/brave",
    "/usr/lib/chromium/chromium",
    "/usr/lib/chromium-browser/chromium-browser",
    "/usr/lib64/chromium-browser/chromium-browser",
    "/usr/lib/x86_64-linux-gnu/opera/opera",
    "/usr/lib64/opera/opera",
#ifdef DENEME_TARAYICI
    /* Testin sahte tarayıcısı (src/__tests__/desktop/linuxKopru.test.ts); paket ve geliştirme derlemesi bunu tanımlamaz */
    DENEME_TARAYICI,
#endif
};

static pid_t browser;
static const char *socket_path;
static const char *origin;
static pthread_mutex_t output_lock = PTHREAD_MUTEX_INITIALIZER;

/* Bu programın kendi grubu (setgid) dosya erişiminde kullanılmaz: tarayıcının /proc kaydını okumak gerçek grubu ister. */
static void as_user(void) { setfsgid(getgid()); }
static void as_bridge(void) { setfsgid(getegid()); }

/* Çekirdeğin /proc/<pid>/exe'ye eklediği " (deleted)": tarayıcı açıkken güncellendiyse eski program silinmiştir. */
static void strip_deleted(char *path) {
  static const char suffix[] = " (deleted)";
  const size_t length = strlen(path), suffix_length = sizeof suffix - 1;
  if (length > suffix_length && strcmp(path + length - suffix_length, suffix) == 0) path[length - suffix_length] = '\0';
}

static bool known_browser(const char *exe) {
  for (size_t i = 0; i < sizeof BROWSERS / sizeof BROWSERS[0]; i++) {
    if (strcmp(exe, BROWSERS[i]) != 0) continue;
    struct stat info;
    /* Listede olmayan bir yere kopyalanan ya da kullanıcının yazabildiği bir program tarayıcı sayılmaz */
    if (stat(exe, &info) != 0 || !S_ISREG(info.st_mode)) return false;
#ifndef DENEME_TARAYICI
    if (info.st_uid != 0 || (info.st_mode & (S_IWGRP | S_IWOTH))) return false;
#endif
    return true;
  }
#ifdef GELISTIRME
  /* Geliştirme derlemesi uçtan uca testin Chrome for Testing'ini de kabul eder (kullanıcının önbelleğinde durur) */
  static const char testing[] = "/chrome-linux64/chrome";
  const size_t length = strlen(exe);
  if (length > sizeof testing - 1 && strcmp(exe + length - (sizeof testing - 1), testing) == 0) return true;
#endif
  return false;
}

/* Kanal bir boru ise "pipe:[<inode>]"; değilse (dosya, adlı boru, soket) boş. */
static bool pipe_name(const char *link, char *name, size_t size) {
  const ssize_t length = readlink(link, name, size - 1);
  if (length <= 0) return false;
  name[length] = '\0';
  return strncmp(name, "pipe:[", 6) == 0;
}

/* Tarayıcının açık dosyalarında bu boru var mı: Chrome köprüyle konuştuğu boruların öbür ucunu elinde tutar. */
static bool held_by_browser(pid_t parent, const char *name) {
  char dir_path[64];
  snprintf(dir_path, sizeof dir_path, "/proc/%d/fd", (int)parent);
  DIR *dir = opendir(dir_path);
  if (!dir) return false;
  bool found = false;
  const struct dirent *entry;
  while (!found && (entry = readdir(dir)) != NULL) {
    if (entry->d_name[0] == '.') continue;
    char link[sizeof dir_path + sizeof entry->d_name], target[64];
    snprintf(link, sizeof link, "%s/%s", dir_path, entry->d_name);
    found = pipe_name(link, target, sizeof target) && strcmp(target, name) == 0;
  }
  closedir(dir);
  return found;
}

/*
 * Başlatan süreç bilinen bir tarayıcı mı ve Chrome'la konuşulan kanallar onun boruları mı (inceleme bulgusu H23). Chrome
 * köprüyü başlatıcı betikle (/bin/sh, exec) açar: üst süreç tarayıcının kendisidir. Açılışta denetlenir; üst süreç değişirse
 * (tarayıcı kapandı) istek taşınmaz (forward).
 */
static bool started_by_browser(pid_t parent) {
  as_user();
  bool trusted = false;
  char link[64], exe[PATH_MAX];
  snprintf(link, sizeof link, "/proc/%d/exe", (int)parent);
  const ssize_t length = readlink(link, exe, sizeof exe - 1);
  if (parent > 1 && length > 0) {
    exe[length] = '\0';
    strip_deleted(exe);
    char input[64], output[64];
    trusted = known_browser(exe) && pipe_name("/proc/self/fd/0", input, sizeof input) && pipe_name("/proc/self/fd/1", output, sizeof output) &&
              held_by_browser(parent, input) && held_by_browser(parent, output);
  }
  as_bridge();
  return trusted;
}

static bool write_all(int fd, const void *data, size_t size) {
  const char *bytes = data;
  while (size > 0) {
    const ssize_t written = write(fd, bytes, size);
    if (written < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    bytes += written;
    size -= (size_t)written;
  }
  return true;
}

static bool read_exact(int fd, void *data, size_t size) {
  char *bytes = data;
  while (size > 0) {
    const ssize_t received = read(fd, bytes, size);
    if (received < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (received == 0) return false;
    bytes += received;
    size -= (size_t)received;
  }
  return true;
}

/* Uygulamaya tek istek: bağlan, gönder, cevabı oku, kapat. Cevap ya da hatanın JSON'u döner (malloc). */
static char *ask_app(const char *body, size_t size) {
  struct sockaddr_un address = {.sun_family = AF_UNIX};
  if (strlen(socket_path) >= sizeof address.sun_path) return strdup(NOT_RUNNING);
  strcpy(address.sun_path, socket_path);
  const int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
  if (fd < 0) return strdup(NOT_RUNNING);
  const struct timeval timeout = {.tv_sec = REQUEST_TIMEOUT_SECONDS};
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof timeout);
  setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof timeout);
  char *reply = NULL;
  const uint32_t length = (uint32_t)size;
  const unsigned char header[4] = {length >> 24 & 0xFF, length >> 16 & 0xFF, length >> 8 & 0xFF, length & 0xFF};
  unsigned char reply_header[4];
  if (connect(fd, (const struct sockaddr *)&address, sizeof address) == 0 && write_all(fd, header, 4) && write_all(fd, body, size) &&
      read_exact(fd, reply_header, 4)) {
    const uint32_t reply_length = (uint32_t)reply_header[0] << 24 | (uint32_t)reply_header[1] << 16 | (uint32_t)reply_header[2] << 8 | reply_header[3];
    /* Uzunluk bellek ayrılmadan denetlenir: bozuk cevap programı düşürmesin */
    if (reply_length <= MAX_REPLY_BYTES && (reply = malloc(reply_length + 1)) != NULL) {
      if (read_exact(fd, reply, reply_length)) {
        reply[reply_length] = '\0';
      } else {
        free(reply);
        reply = NULL;
      }
    }
  }
  close(fd);
  return reply ? reply : strdup(NOT_RUNNING);
}

static size_t skip_space(const char *json, size_t size, size_t at) {
  while (at < size && (json[at] == ' ' || json[at] == '\t' || json[at] == '\n' || json[at] == '\r')) at++;
  return at;
}

/* Konumdaki JSON değerinin sonu (dize, nesne, dizi ya da sabit); bozuksa SIZE_MAX. */
static size_t end_of_value(const char *json, size_t size, size_t at) {
  if (at >= size) return SIZE_MAX;
  if (json[at] == '"') {
    for (at++; at < size; at++) {
      if (json[at] == '\\') at++;
      else if (json[at] == '"') return at + 1;
    }
    return SIZE_MAX;
  }
  if (json[at] == '{' || json[at] == '[') {
    int depth = 0;
    while (at < size) {
      const char character = json[at];
      if (character == '"') {
        at = end_of_value(json, size, at);
        if (at == SIZE_MAX) return at;
        continue;
      }
      if (character == '{' || character == '[') depth++;
      if ((character == '}' || character == ']') && --depth == 0) return at + 1;
      at++;
    }
    return SIZE_MAX;
  }
  while (at < size && json[at] != ',' && json[at] != '}' && json[at] != ']' && json[at] != ' ' && json[at] != '\n') at++;
  return at;
}

/* Üst düzey nesnedeki üyenin ham değeri (isteğin kimliği; malloc); yoksa NULL. */
static char *member(const char *json, size_t size, const char *key) {
  size_t at = skip_space(json, size, 0);
  if (at >= size || json[at] != '{') return NULL;
  at = skip_space(json, size, at + 1);
  const size_t key_length = strlen(key);
  while (at < size && json[at] == '"') {
    const size_t key_end = end_of_value(json, size, at);
    if (key_end == SIZE_MAX) return NULL;
    const bool match = key_end - at - 2 == key_length && memcmp(json + at + 1, key, key_length) == 0;
    at = skip_space(json, size, key_end);
    if (at >= size || json[at] != ':') return NULL;
    at = skip_space(json, size, at + 1);
    const size_t value_end = end_of_value(json, size, at);
    if (value_end == SIZE_MAX) return NULL;
    if (match) return strndup(json + at, value_end - at);
    at = skip_space(json, size, value_end);
    if (at < size && json[at] == ',') at = skip_space(json, size, at + 1);
  }
  return NULL;
}

/* Nesnenin sonuna üye ekler (malloc): aynı adlı üye varsa JSON.parse sonuncuyu alır. Nesne değilse NULL. */
static char *with_member(const char *json, size_t size, const char *key, const char *raw) {
  const size_t start = skip_space(json, size, 0);
  size_t end = size;
  while (end > start && json[end - 1] != '}') end--;
  if (start >= size || json[start] != '{' || end <= start) return NULL;
  end--;
  const bool empty = skip_space(json, size, start + 1) == end;
  char *result;
  if (asprintf(&result, "%.*s%s\"%s\":%s%s", (int)end, json, empty ? "" : ",", key, raw, json + end) < 0) return NULL;
  return result;
}

/* Kökeni JSON dizesi yapar (malloc); denetim karakterleri atılır. */
static char *json_string(const char *text) {
  char *result = malloc(strlen(text) * 2 + 3);
  if (!result) return NULL;
  char *at = result;
  *at++ = '"';
  for (const char *character = text; *character; character++) {
    if (*character == '"' || *character == '\\') *at++ = '\\';
    if ((unsigned char)*character >= 0x20) *at++ = *character;
  }
  *at++ = '"';
  *at = '\0';
  return result;
}

/* Chrome'a tek mesaj: uzunluk (little-endian) + JSON. */
static void send_to_chrome(const char *json) {
  const uint32_t length = (uint32_t)strlen(json);
  const unsigned char header[4] = {length & 0xFF, length >> 8 & 0xFF, length >> 16 & 0xFF, length >> 24 & 0xFF};
  pthread_mutex_lock(&output_lock);
  if (!write_all(STDOUT_FILENO, header, 4) || !write_all(STDOUT_FILENO, json, length)) _exit(0);
  pthread_mutex_unlock(&output_lock);
}

struct request {
  char *body;
  size_t size;
};

/* Eklentinin mesajı taşınır; köken Chrome'un verdiği değerdir, kimlik cevaba geri konur. */
static void *forward(void *argument) {
  struct request *request = argument;
  /* Tarayıcı kapandıysa (program başka bir sürecin çocuğu oldu) istek taşınmaz */
  if (getppid() != browser) _exit(0);
  char *quoted = json_string(origin);
  char *message = quoted ? with_member(request->body, request->size, "origin", quoted) : NULL;
  if (message) {
    char *reply = ask_app(message, strlen(message));
    char *id = member(request->body, request->size, "id");
    char *with_id = reply && id ? with_member(reply, strlen(reply), "id", id) : NULL;
    if (with_id || reply) send_to_chrome(with_id ? with_id : reply);
    free(with_id);
    free(id);
    free(reply);
  }
  free(message);
  free(quoted);
  free(request->body);
  free(request);
  return NULL;
}

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  socket_path = argv[1];
  origin = argv[2];
  browser = getppid();
  /* Başka bir program başlattıysa ya da kanalları tarayıcının boruları değilse açılmaz (inceleme bulgusu H23) */
  if (!started_by_browser(browser)) {
    static const char message[] = "Codeyzer Pass köprüsü yalnız bir tarayıcı tarafından başlatılabilir.\n";
    write_all(STDERR_FILENO, message, sizeof message - 1);
    return 78;
  }
  /* Chrome çıktıyı kapatınca yazma hatası döner; sinyal programı yarıda kesmesin */
  signal(SIGPIPE, SIG_IGN);
  pthread_attr_t detached;
  pthread_attr_init(&detached);
  pthread_attr_setdetachstate(&detached, PTHREAD_CREATE_DETACHED);
  for (;;) {
    unsigned char header[4];
    /* Chrome bağlantıyı kapattı (açılır pencere kapandı): program biter */
    if (!read_exact(STDIN_FILENO, header, 4)) return 0;
    const uint32_t length = header[0] | (uint32_t)header[1] << 8 | (uint32_t)header[2] << 16 | (uint32_t)header[3] << 24;
    if (length > MAX_REQUEST_BYTES) return 1;
    struct request *request = malloc(sizeof *request);
    char *body = malloc(length + 1);
    if (!request || !body) return 1;
    if (!read_exact(STDIN_FILENO, body, length)) return 0;
    body[length] = '\0';
    request->body = body;
    request->size = length;
    /* Eşleştirme onayı ve kilit açma kullanıcıyı bekler: istekler birbirini beklemez */
    pthread_t thread;
    if (pthread_create(&thread, &detached, forward, request) != 0) {
      free(body);
      free(request);
    }
  }
}
