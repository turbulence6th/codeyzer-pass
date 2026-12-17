// Codeyzer Pass'in Windows yardımcı programı (C++/WinRT). Kasaya erişmez, kendi penceresi yoktur.
// - hello-durum: Windows Hello kullanılabilir mi ("var" ya da "yok:<sebep>").
// - hello <pencere> <metin>: kasanın kilidini açmadan önce kullanıcıyı Windows Hello ile doğrular (PIN, yüz ya da parmak
//   izi; hangisinin sorulacağına Windows karar verir). Sistemin penceresi verilen pencereye bağlanır (HWND, ondalık;
//   uygulama öndeyken onun penceresi). 0 ise öndeki pencereye (kullanıcının baktığı, ör. eklentinin açılır penceresi)
//   bağlanır, o da yoksa bağımsız açılır. Çıktı tek satır: "dogrulandi", "iptal" (vazgeçildi), "basarisiz" (deneme hakkı bitti), "yok:<sebep>" ya da "hata:<ileti>".
//   Uygulama (desktop/src/windows/windowsHello.ts) çıktıyı okur; çıkış kodu sadece kullanım hatasında sıfırdan farklıdır.
// - kopru <pipe> <eklenti kökeni>: Chrome'un başlattığı köprü (native messaging; macOS'taki Codeyzer Pass Bridge'in
//   karşılığı). Mesaj taşır: Chrome yönü 4 bayt (little-endian) uzunluk + UTF-8 JSON, çıktıya başka hiçbir şey yazılmaz;
//   uygulama yönü named pipe, 4 bayt (big-endian) uzunluk + JSON (desktop/src/framing.ts), her istek ayrı bağlantı.
//   Chrome bunu uygulamanın yazdığı başlatıcıyla (desktop/src/nativeHost.ts) çalıştırır; köken Chrome'un verdiği değerdir.
//   Yalnız imzalı bir tarayıcı başlattıysa açılır (inceleme bulgusu H23). İstek ancak borunun sunucusu bu kullanıcının
//   süreci ve bizim imzalı yardımcımızsa gider; sunucu bağlananı taklit edemez (kimlik düzeyi).
// - kopru-sunucu <pipe>: köprünün borusunun sunucusu; uygulama başlatır, onunla standart giriş ve çıkıştan konuşur
//   (protokol "Köprünün sunucusu" bölümünde). Boru yalnız bu kullanıcıya açık, bağlananın imzası denetlenir (H23, H18).
// - anahtar-olustur <pencere> <metin>: kasanın anahtarını Windows Hello'ya bağlar (inceleme bulgusu G2). Microsoft Passport
//   anahtar sağlayıcısında (Windows Hello'nun TPM'deki kabı) her kullanımda doğrulama isteyen yeni bir RSA anahtarı
//   oluşturur (Windows oluştururken sorabilir), rastgele 32 baytlık anahtarı onun açık anahtarıyla sarar. Çıktı
//   "olusturuldu:<ad>:<anahtar>:<sarılı anahtar>" (ad 32 onaltılık karakter, ikisi base64) ya da "iptal", "yok:<sebep>",
//   "hata:<ileti>". Anahtar yalnızca çıktıdan uygulamaya gider, komut satırına hiç yazılmaz (aynı kullanıcının programları
//   komut satırlarını okuyabilir).
// - anahtar-ac <pencere> <ad> <sarılı anahtar> <metin>: sarılı anahtarı açar; Windows Hello'yu her seferinde sorar. Çıktı
//   "acildi:<anahtar>" ya da "iptal", "gecersiz" (anahtar silinmiş: PIN kaldırılınca Windows Hello'nun anahtarları da
//   gider), "yok:<sebep>", "hata:<ileti>".
// - anahtar-sil <ad>: anahtarı siler, sormadan. Çıktı "silindi", "yok" ya da "hata:<ileti>".
// - guvenlik-duvari <program>: Windows Defender güvenlik duvarında gelen bağlantıyı dinleyen programı (uygulamanın kendisi)
//   kapsayabilecek kurallar ve etkin profillerin durumu, tek satır JSON; yönetici istemez. Karar uygulamada
//   (desktop/src/windows/firewallDecision.ts).
// - guvenlik-duvari-izin <pencere> <program>: programa ve kural adına bağlı gelen kuralları siler (Windows'un izin penceresi
//   kapatılınca yazdığı engel dahil: engel izni ezer), bütün profillerde bütün protokollere izin kuralı ekler. Yönetici
//   değilse kendini Windows'un onay penceresiyle yükseltir (pencereye bağlı). Çıktı "izin-verildi", "iptal" ya da
//   "hata:<ileti>".
// - guvenlik-duvari-sil <pencere> <program>: aynı kuralları siler, izin eklemez. Çıktı "silindi", "iptal" ya da "hata:<ileti>".
// - bellek-bekcisi: uygulamanın (üst süreç) ve Chromium'un alt süreçlerinin belleğini aynı kullanıcının diğer
//   programlarına kapatır, iki saniyede bir yeniden tarar; "tara" satırına "tarandi ..." ile cevap verir ("Bellek koruması"
//   bölümünde). Her kip de açılışta kendini korur.
// Derleme: desktop/derleme/build.mjs (Windows'ta, MSVC). C# NativeAOT denendi: Windows Hello'nun sonucu (IAsyncOperation<...>)
// pencereye bağlayan çağrıda AOT'ta okunamıyordu.
#include <winsock2.h>
#include <ws2ipdef.h>
#include <unknwn.h>
#include <windows.h>
#include <iphlpapi.h>
#include <netfw.h>
#include <netlistmgr.h>
#include <oleauto.h>
#include <shellapi.h>
#include <wrl/client.h>
#include <aclapi.h>
#include <bcrypt.h>
#include <ncrypt.h>
#include <sddl.h>
#include <softpub.h>
#include <tlhelp32.h>
#include <wintrust.h>
#include <winternl.h>
#include <UserConsentVerifierInterop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Credentials.UI.h>
#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <future>
#include <iterator>
#include <map>
#include <mutex>
#include <optional>
#include <set>
#include <string>
#include <thread>
#include <vector>

using namespace winrt;
using namespace winrt::Windows::Security::Credentials::UI;
using winrt::Windows::Foundation::IAsyncOperation;

// Uygulama çıktıyı UTF-8 okur (hata iletileri Türkçe olabilir)
static void print(const std::string& line) {
  const std::string text = line + "\r\n";
  DWORD written = 0;
  WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), text.data(), static_cast<DWORD>(text.size()), &written, nullptr);
}

static std::string utf8(std::wstring_view text) {
  if (text.empty()) return {};
  const int size = WideCharToMultiByte(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), nullptr, 0, nullptr, nullptr);
  std::string result(size, '\0');
  WideCharToMultiByte(CP_UTF8, 0, text.data(), static_cast<int>(text.size()), result.data(), size, nullptr, nullptr);
  return result;
}

// Available dışındakiler: DeviceNotPresent (Windows Hello yok), NotConfiguredForUser (PIN kurulmamış), DisabledByPolicy,
// DeviceBusy
static std::string describe(UserConsentVerifierAvailability availability) {
  switch (availability) {
    case UserConsentVerifierAvailability::Available: return "var";
    case UserConsentVerifierAvailability::DeviceNotPresent: return "yok:DeviceNotPresent";
    case UserConsentVerifierAvailability::NotConfiguredForUser: return "yok:NotConfiguredForUser";
    case UserConsentVerifierAvailability::DisabledByPolicy: return "yok:DisabledByPolicy";
    case UserConsentVerifierAvailability::DeviceBusy: return "yok:DeviceBusy";
  }
  return "yok:Unknown";
}

static std::string verify(HWND window, const hstring& message) {
  const auto availability = UserConsentVerifier::CheckAvailabilityAsync().get();
  if (availability != UserConsentVerifierAvailability::Available) return describe(availability);
  // Tarayıcı eklentisinden kilit açarken uygulamanın penceresi gizli ya da başka ekranda olabilir: sistemin penceresi
  // kullanıcının baktığı pencerenin ekranında açılsın. Öndeki pencerenin kendisine bağlanır: eklentinin açılır penceresi
  // yerine sahibi olan tarayıcı penceresine bağlanınca doğrulama kapanırken o öne geliyor, Chrome da açılır pencereyi
  // kapatıyordu
  if (!window) window = GetForegroundWindow();
  IAsyncOperation<UserConsentVerificationResult> operation{nullptr};
  if (window) {
    const auto interop = get_activation_factory<UserConsentVerifier, IUserConsentVerifierInterop>();
    check_hresult(interop->RequestVerificationForWindowAsync(window, static_cast<HSTRING>(get_abi(message)),
                                                             guid_of<IAsyncOperation<UserConsentVerificationResult>>(),
                                                             put_abi(operation)));
  } else {
    operation = UserConsentVerifier::RequestVerificationAsync(message);
  }
  switch (operation.get()) {
    case UserConsentVerificationResult::Verified: return "dogrulandi";
    // Vazgeçmek sessizdir, deneme hakkının bitmesi söylenir (desktop/src/systemAuth.ts)
    case UserConsentVerificationResult::Canceled: return "iptal";
    case UserConsentVerificationResult::RetriesExhausted: return "basarisiz";
    case UserConsentVerificationResult::DeviceNotPresent: return "yok:DeviceNotPresent";
    case UserConsentVerificationResult::NotConfiguredForUser: return "yok:NotConfiguredForUser";
    case UserConsentVerificationResult::DisabledByPolicy: return "yok:DisabledByPolicy";
    case UserConsentVerificationResult::DeviceBusy: return "yok:DeviceBusy";
  }
  return "yok:Unknown";
}

// ---- Chrome köprüsü ----

/** Yeni iş parçacığı kendini korur (bellek koruması, aşağıda): bağlantılar parolaları taşır. */
static void guard_current_thread();

/** Eklentiden gelen istekler küçüktür; bundan büyüğü bozuk ya da kötü niyetli sayılır. */
constexpr uint32_t kMaxRequestBytes = 64 * 1024;
/** Uygulamanın cevap sınırı (desktop/src/framing.ts › MAX_FRAME_BYTES). */
constexpr uint32_t kMaxReplyBytes = 17 * 1024 * 1024;
static std::mutex output_lock;

static bool read_exact(HANDLE handle, char* buffer, uint32_t size) {
  while (size > 0) {
    DWORD received = 0;
    if (!ReadFile(handle, buffer, size, &received, nullptr) || received == 0) return false;
    buffer += received;
    size -= received;
  }
  return true;
}

static bool write_all(HANDLE handle, const char* buffer, uint32_t size) {
  while (size > 0) {
    DWORD written = 0;
    if (!WriteFile(handle, buffer, size, &written, nullptr) || written == 0) return false;
    buffer += written;
    size -= written;
  }
  return true;
}

static void send_to_chrome(const std::string& body) {
  const auto length = static_cast<uint32_t>(body.size());
  const char header[4] = {static_cast<char>(length & 0xFF), static_cast<char>(length >> 8 & 0xFF), static_cast<char>(length >> 16 & 0xFF),
                          static_cast<char>(length >> 24 & 0xFF)};
  std::lock_guard lock(output_lock);
  const HANDLE output = GetStdHandle(STD_OUTPUT_HANDLE);
  if (write_all(output, header, 4)) write_all(output, body.data(), length);
}

constexpr char kNotRunning[] = R"({"error":"Masaüstü uygulaması çalışmıyor."})";
constexpr char kUntrusted[] = R"({"error":"Masaüstü uygulamasının bağlantısı doğrulanamadı."})";

/** Sürecin kullanıcısı (TOKEN_USER); okunamazsa boş. */
static std::optional<std::vector<BYTE>> token_user(HANDLE process) {
  HANDLE token = nullptr;
  if (!OpenProcessToken(process, TOKEN_QUERY, &token)) return std::nullopt;
  std::optional<std::vector<BYTE>> user;
  DWORD size = 0;
  GetTokenInformation(token, TokenUser, nullptr, 0, &size);
  if (size > 0) {
    std::vector<BYTE> buffer(size);
    if (GetTokenInformation(token, TokenUser, buffer.data(), size, &size)) user = std::move(buffer);
  }
  CloseHandle(token);
  return user;
}

/**
 * Borunun sunucusu bu kullanıcının süreci mi. Boru adları makinede tek ad alanındadır ve ad tahmin edilebilir: uygulama
 * çalışmıyorken başka bir hesap ya da ele geçirilmiş bir hizmet aynı adla boruyu önceden açabilir. Ona istemcinin
 * anahtarı, sitelerin adresleri ve kaydedilen parolalar gitmemeli (inceleme bulgusu G1). Sunucunun süreci ya da
 * kullanıcısı okunamıyorsa (başka hesabın süreci) güvenilmez.
 */
static bool served_by_this_user(HANDLE pipe) {
  static auto self = token_user(GetCurrentProcess());
  ULONG pid = 0;
  if (!self || !GetNamedPipeServerProcessId(pipe, &pid)) return false;
  const HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  if (!process) return false;
  auto server = token_user(process);
  CloseHandle(process);
  return server && EqualSid(reinterpret_cast<TOKEN_USER*>(server->data())->User.Sid, reinterpret_cast<TOKEN_USER*>(self->data())->User.Sid);
}

// ---- İmzalar (inceleme bulgusu H23) ----
//
// Chrome köprüsü iki uçta denetlenir (desktop/src/codeSignatures.ts'in Windows karşılığı): köprü kipindeki yardımcı
// kendisini başlatanın imzalı bir tarayıcı olduğunu ve bağlandığı borunun sunucusunun bizim imzalı yardımcımız olduğunu,
// sunucu kipindeki yardımcı da bağlananın bizim imzalı yardımcımız olduğunu denetler. Yalnız sunucunun denetimi yetmezdi:
// aynı kullanıcının programı imzalı yardımcıyı kendisi başlatıp Chrome'muş gibi konuşabilirdi. Bizim imzamız: dağıtılan
// pakette yalnız IV sertifikası. Geliştirme sertifikası (Codeyzer Test) da kabul edilir: geliştirme derlemesinde
// (build.mjs --gelistirme, /DGELISTIRME) ve geliştiricinin kendi kurulumu için IV imzası olmadan derlenen pakette
// (CZ_GELISTIRME_EKLENTISI=1, /DKENDI_KURULUMU; köprü YubiKey'siz çalışsın). Bu sertifikanın kökü yalnız geliştiricinin
// makinelerinde güvenilir: başka bir makinede bu imza zaten doğrulanmaz (signer_of).

constexpr std::wstring_view kOwnSigners[] = {
    L"Abdullah Oğuz Tanrıkulu",
#if defined(GELISTIRME) || defined(KENDI_KURULUMU)
    L"Codeyzer Test",
#endif
};
/** Köprüyü başlatabilen tarayıcıların imzacıları: Chrome, Edge, Brave, Opera. */
constexpr std::wstring_view kBrowserSigners[] = {L"Google LLC", L"Microsoft Corporation", L"Brave Software, Inc.", L"Opera Norway AS"};

static void print_error(const std::string& line) {
  const std::string text = line + "\r\n";
  DWORD written = 0;
  WriteFile(GetStdHandle(STD_ERROR_HANDLE), text.data(), static_cast<DWORD>(text.size()), &written, nullptr);
}

static bool same_path(std::wstring_view left, std::wstring_view right) {
  return CompareStringOrdinal(left.data(), static_cast<int>(left.size()), right.data(), static_cast<int>(right.size()), TRUE) == CSTR_EQUAL;
}

/**
 * Dosyanın Authenticode imzacısı (yaprak sertifikanın ortak adı); imza yoksa ya da zincir güvenilir bir köke varmıyorsa
 * boş. İptal listesine bakılmaz: ağa çıkılmaz, önbellekteki bilgi yeter.
 */
static std::optional<std::wstring> signer_of(const std::wstring& path) {
  WINTRUST_FILE_INFO file{};
  file.cbStruct = sizeof(file);
  file.pcwszFilePath = path.c_str();
  WINTRUST_DATA data{};
  data.cbStruct = sizeof(data);
  data.dwUIChoice = WTD_UI_NONE;
  data.fdwRevocationChecks = WTD_REVOKE_NONE;
  data.dwUnionChoice = WTD_CHOICE_FILE;
  data.pFile = &file;
  data.dwStateAction = WTD_STATEACTION_VERIFY;
  data.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;
  GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  std::optional<std::wstring> name;
  if (WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &action, &data) == ERROR_SUCCESS) {
    if (const auto provider = WTHelperProvDataFromStateData(data.hWVTStateData)) {
      if (const auto signer = WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0)) {
        if (const auto certificate = WTHelperGetProvCertFromChain(signer, 0); certificate && certificate->pCert) {
          wchar_t buffer[256];
          const DWORD length = CertGetNameStringW(certificate->pCert, CERT_NAME_ATTR_TYPE, 0, const_cast<char*>(szOID_COMMON_NAME), buffer, 256);
          if (length > 1) name = std::wstring(buffer);
        }
      }
    }
  }
  data.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &action, &data);
  return name;
}

static std::optional<std::wstring> image_of(HANDLE process) {
  wchar_t buffer[32768];
  DWORD size = static_cast<DWORD>(std::size(buffer));
  if (!QueryFullProcessImageNameW(process, 0, buffer, &size)) return std::nullopt;
  return std::wstring(buffer, size);
}

static std::optional<ULONGLONG> started_at(HANDLE process) {
  FILETIME created, exited, kernel, user;
  if (!GetProcessTimes(process, &created, &exited, &kernel, &user)) return std::nullopt;
  return static_cast<ULONGLONG>(created.dwHighDateTime) << 32 | created.dwLowDateTime;
}

/**
 * Sürecin üst süreci, açık tutamağıyla (kapatmak çağıranın işi); bulunamazsa nullptr. Üst süreç çocuktan önce başlamış
 * olmalı: kapanmış bir üst sürecin numarası başka bir sürece verilmiş olabilir.
 */
static HANDLE open_parent(HANDLE child, DWORD childId) {
  const HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (snapshot == INVALID_HANDLE_VALUE) return nullptr;
  std::optional<DWORD> parentId;
  PROCESSENTRY32W entry{};
  entry.dwSize = sizeof(entry);
  for (BOOL more = Process32FirstW(snapshot, &entry); more; more = Process32NextW(snapshot, &entry)) {
    if (entry.th32ProcessID == childId) {
      parentId = entry.th32ParentProcessID;
      break;
    }
  }
  CloseHandle(snapshot);
  if (!parentId) return nullptr;
  const HANDLE parent = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, *parentId);
  if (!parent) return nullptr;
  const auto childStart = started_at(child);
  const auto parentStart = started_at(parent);
  if (!childStart || !parentStart || *parentStart > *childStart) {
    CloseHandle(parent);
    return nullptr;
  }
  return parent;
}

#ifdef GELISTIRME
/** Dosyanın sürüm bilgisindeki ürün adı (Chrome for Testing'i tanımak için; geliştirme derlemesinde). */
static std::wstring product_name(const std::wstring& path) {
  DWORD ignored = 0;
  const DWORD size = GetFileVersionInfoSizeW(path.c_str(), &ignored);
  if (size == 0) return {};
  std::vector<BYTE> data(size);
  if (!GetFileVersionInfoW(path.c_str(), 0, size, data.data())) return {};
  struct Translation {
    WORD language;
    WORD codepage;
  }* translations = nullptr;
  UINT length = 0;
  if (!VerQueryValueW(data.data(), L"\\VarFileInfo\\Translation", reinterpret_cast<void**>(&translations), &length) || length < sizeof(Translation)) return {};
  wchar_t key[64];
  std::swprintf(key, std::size(key), L"\\StringFileInfo\\%04x%04x\\ProductName", translations[0].language, translations[0].codepage);
  wchar_t* value = nullptr;
  UINT valueLength = 0;
  if (!VerQueryValueW(data.data(), key, reinterpret_cast<void**>(&value), &valueLength) || !value) return {};
  return std::wstring(value);
}
#endif

static const std::wstring& own_path() {
  static const std::wstring path = [] {
    std::wstring buffer(32768, L'\0');
    buffer.resize(GetModuleFileNameW(nullptr, buffer.data(), static_cast<DWORD>(buffer.size())));
    return buffer;
  }();
  return path;
}

/** Bu programın dosyası bizim imzamızı taşıyor mu (bir kez bakılır). İmzasız yardımcı köprünün iki ucunda da güvenilmez. */
static bool self_signed_by_us() {
  static const bool trusted = [] {
    const auto signer = signer_of(own_path());
    return signer && std::ranges::any_of(kOwnSigners, [&](std::wstring_view name) { return *signer == name; });
  }();
  return trusted;
}

/** Süreç bizim imzalı yardımcımız mı: bu programla aynı dosya ve o dosya bizim imzamızla. */
static bool is_our_helper(DWORD processId) {
  if (!self_signed_by_us()) return false;
  const HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, processId);
  if (!process) return false;
  const auto image = image_of(process);
  CloseHandle(process);
  return image && same_path(*image, own_path());
}

/**
 * Köprüyü imzalı bir tarayıcı mı başlattı. Chrome köprüyü uygulamanın yazdığı başlatıcıyla (desktop/src/nativeHost.ts ›
 * writeWindowsLauncher) cmd.exe üzerinden açar: üst süreç sistemin cmd.exe'si (katalogla imzalı, korunan klasörde: yoluna
 * bakılır), onun üstü tarayıcı. Tarayıcının dosyası Authenticode'la imzalı ve imzacısı bilinen bir tarayıcı üreticisi
 * olmalı. Geliştirme derlemesi uçtan uca testin imzasız Chrome for Testing'ini de kabul eder (sürüm bilgisindeki adıyla).
 * Tarayıcının süreç numarasını döner (kanalların denetimi için: held_by_browser).
 */
static std::optional<DWORD> started_by_browser() {
  const HANDLE shell = open_parent(GetCurrentProcess(), GetCurrentProcessId());
  if (!shell) return std::nullopt;
  bool trusted = false;
  DWORD browserId = 0;
  wchar_t system[MAX_PATH];
  const UINT systemLength = GetSystemDirectoryW(system, MAX_PATH);
  const auto shellImage = image_of(shell);
  if (systemLength > 0 && shellImage && same_path(*shellImage, std::wstring(system, systemLength) + L"\\cmd.exe")) {
    if (const HANDLE browser = open_parent(shell, GetProcessId(shell))) {
      if (const auto browserImage = image_of(browser)) {
        const auto signer = signer_of(*browserImage);
        trusted = signer && std::ranges::any_of(kBrowserSigners, [&](std::wstring_view name) { return *signer == name; });
#ifdef GELISTIRME
        if (!trusted) trusted = product_name(*browserImage) == L"Google Chrome for Testing";
#endif
      }
      browserId = GetProcessId(browser);
      CloseHandle(browser);
    }
  }
  CloseHandle(shell);
  if (!trusted || browserId == 0) return std::nullopt;
  return browserId;
}

/**
 * Chrome'la konuşulan kanallar (standart giriş ve çıkış) tarayıcının boruları mı (CHROME_EKLENTISI.md 6.8). Başlatıcı
 * kullanıcının dosyasıdır: onu değiştiren program köprüyü yine tarayıcının cmd.exe'si üzerinden açıp girişini ve çıkışını
 * kendi borusuna ya da dosyasına yönlendirebilir; imza ve üst süreç denetimleri geçer. Chrome iki adlı boru açar (sunucusu
 * kendisidir) ve cmd.exe'ye köprünün girişini ve çıkışını onlara yönlendirtir: iki kanal da boru olmalı, sunucusu tarayıcı.
 */
static bool held_by_browser(DWORD browserId) {
  for (const DWORD channel : {STD_INPUT_HANDLE, STD_OUTPUT_HANDLE}) {
    const HANDLE handle = GetStdHandle(channel);
    ULONG serverId = 0;
    if (handle == nullptr || handle == INVALID_HANDLE_VALUE || GetFileType(handle) != FILE_TYPE_PIPE) return false;
    if (!GetNamedPipeServerProcessId(handle, &serverId) || serverId != browserId) return false;
  }
  return true;
}

/** Borunun sunucusu bizim imzalı yardımcımız mı (uygulamanın başlattığı sunucu kipi; inceleme bulgusu H23). */
static bool served_by_our_helper(HANDLE pipe) {
  ULONG processId = 0;
  return GetNamedPipeServerProcessId(pipe, &processId) && is_our_helper(processId);
}

/** Uygulamaya tek istek: bağlan, sunucuyu denetle, gönder, cevabı oku, kapat. Cevap ya da hatanın JSON'u döner. */
static std::string ask_app(const std::wstring& pipe, const std::string& body) {
  HANDLE handle = INVALID_HANDLE_VALUE;
  for (int attempt = 0; attempt < 5 && handle == INVALID_HANDLE_VALUE; attempt++) {
    // Kimlik düzeyi: sunucu bağlananın kim olduğunu görebilir ama onun yerine geçemez (taklit edip DPAPI'yi açamaz)
    handle = CreateFileW(pipe.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr);
    // Bütün örnekler meşgulse kısa bekleyip yeniden denenir; boru yoksa uygulama çalışmıyordur
    if (handle == INVALID_HANDLE_VALUE && (GetLastError() != ERROR_PIPE_BUSY || !WaitNamedPipeW(pipe.c_str(), 2000))) return kNotRunning;
  }
  if (handle == INVALID_HANDLE_VALUE) return kNotRunning;
  if (!served_by_this_user(handle) || !served_by_our_helper(handle)) {
    CloseHandle(handle);
    return kUntrusted;
  }
  std::optional<std::string> reply;
  const auto length = static_cast<uint32_t>(body.size());
  const char header[4] = {static_cast<char>(length >> 24 & 0xFF), static_cast<char>(length >> 16 & 0xFF), static_cast<char>(length >> 8 & 0xFF),
                          static_cast<char>(length & 0xFF)};
  char replyHeader[4];
  if (write_all(handle, header, 4) && write_all(handle, body.data(), length) && read_exact(handle, replyHeader, 4)) {
    const uint32_t replyLength = static_cast<uint8_t>(replyHeader[0]) << 24 | static_cast<uint8_t>(replyHeader[1]) << 16 |
                                 static_cast<uint8_t>(replyHeader[2]) << 8 | static_cast<uint8_t>(replyHeader[3]);
    // Uzunluk bellek ayrılmadan denetlenir: bozuk ya da kötü niyetli cevap yardımcıyı düşürmesin
    if (replyLength <= kMaxReplyBytes) {
      std::string text(replyLength, '\0');
      if (read_exact(handle, text.data(), replyLength)) reply = std::move(text);
    }
  }
  CloseHandle(handle);
  return reply.value_or(kNotRunning);
}

static size_t skip_space(const std::string& json, size_t at) {
  while (at < json.size() && (json[at] == ' ' || json[at] == '\t' || json[at] == '\n' || json[at] == '\r')) at++;
  return at;
}

/** Konumdaki JSON değerinin sonu (dize, nesne, dizi ya da sabit); bozuksa npos. */
static size_t end_of_value(const std::string& json, size_t at) {
  if (at >= json.size()) return std::string::npos;
  if (json[at] == '"') {
    for (at++; at < json.size(); at++) {
      if (json[at] == '\\') at++;
      else if (json[at] == '"') return at + 1;
    }
    return std::string::npos;
  }
  if (json[at] == '{' || json[at] == '[') {
    int depth = 0;
    while (at < json.size()) {
      const char character = json[at];
      if (character == '"') {
        at = end_of_value(json, at);
        if (at == std::string::npos) return at;
        continue;
      }
      if (character == '{' || character == '[') depth++;
      if ((character == '}' || character == ']') && --depth == 0) return at + 1;
      at++;
    }
    return std::string::npos;
  }
  while (at < json.size() && json[at] != ',' && json[at] != '}' && json[at] != ']' && json[at] != ' ' && json[at] != '\n') at++;
  return at;
}

/** Üst düzey nesnedeki üyenin ham değeri (isteğin kimliği); yoksa boş. */
static std::string member(const std::string& json, std::string_view key) {
  size_t at = skip_space(json, 0);
  if (at >= json.size() || json[at] != '{') return {};
  at = skip_space(json, at + 1);
  while (at < json.size() && json[at] == '"') {
    const size_t keyEnd = end_of_value(json, at);
    if (keyEnd == std::string::npos) return {};
    const std::string_view name(json.data() + at + 1, keyEnd - at - 2);
    at = skip_space(json, keyEnd);
    if (at >= json.size() || json[at] != ':') return {};
    at = skip_space(json, at + 1);
    const size_t valueEnd = end_of_value(json, at);
    if (valueEnd == std::string::npos) return {};
    if (name == key) return json.substr(at, valueEnd - at);
    at = skip_space(json, valueEnd);
    if (at < json.size() && json[at] == ',') at = skip_space(json, at + 1);
  }
  return {};
}

/** Nesnenin sonuna üye ekler: aynı adlı üye varsa JSON.parse sonuncuyu alır. */
static std::optional<std::string> with_member(const std::string& json, std::string_view key, const std::string& raw) {
  const size_t start = skip_space(json, 0);
  const size_t end = json.find_last_of('}');
  if (start >= json.size() || json[start] != '{' || end == std::string::npos || end < start) return std::nullopt;
  const bool empty = skip_space(json, start + 1) == end;
  return json.substr(0, end) + (empty ? "" : ",") + "\"" + std::string(key) + "\":" + raw + json.substr(end);
}

static std::string json_string(std::string_view text) {
  std::string result = "\"";
  for (const char character : text) {
    if (character == '"' || character == '\\') result += '\\';
    if (static_cast<unsigned char>(character) >= 0x20) result += character;
  }
  return result + "\"";
}

/** Eklentinin mesajı taşınır; köken Chrome'un verdiği değerdir, kimlik cevaba geri konur. */
static void forward(const std::wstring& pipe, const std::string& origin, const std::string& message) {
  guard_current_thread();
  const auto request = with_member(message, "origin", json_string(origin));
  if (!request) return;
  auto reply = ask_app(pipe, *request);
  if (const auto id = member(message, "id"); !id.empty()) {
    if (auto withId = with_member(reply, "id", id)) reply = std::move(*withId);
  }
  send_to_chrome(reply);
}

static int bridge(const std::wstring& pipe, const std::string& origin) {
  // Başka bir program başlattıysa açılmaz (inceleme bulgusu H23)
  const auto browserId = started_by_browser();
  if (!browserId || !held_by_browser(*browserId)) {
    print_error("Codeyzer Pass köprüsü yalnız bir tarayıcı tarafından başlatılabilir.");
    return 78;
  }
  const HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
  for (;;) {
    char header[4];
    // Chrome bağlantıyı kapattı (açılır pencere kapandı): program biter
    if (!read_exact(input, header, 4)) return 0;
    const uint32_t length = static_cast<uint8_t>(header[0]) | static_cast<uint8_t>(header[1]) << 8 | static_cast<uint8_t>(header[2]) << 16 |
                            static_cast<uint8_t>(header[3]) << 24;
    if (length > kMaxRequestBytes) return 1;
    std::string body(length, '\0');
    if (!read_exact(input, body.data(), length)) return 0;
    // Eşleştirme onayı ve Windows Hello kullanıcıyı bekler: istekler birbirini beklemez
    std::thread(forward, pipe, origin, std::move(body)).detach();
  }
}

// ---- Köprünün sunucusu (inceleme bulguları H23, H18) ----
//
// Uygulama (desktop/src/windows/bridgeServer.ts) bu kipi başlatır ve onunla standart giriş ve çıkıştan konuşur. Borunun
// sunucusu burasıdır: Node, boruya bağlanan sürecin numarasını vermez. Boru yalnız bu kullanıcıya ve SYSTEM'e açıktır,
// uzak istemciyi reddeder; adın ilk örneği açılamazsa (ad başka bir sürecin elinde) program açılmaz. Bağlananın bizim
// imzalı yardımcımız (köprü kipinde) olduğu bağlanınca, istek okununca ve cevaptan önce denetlenir; köprü de kendisini
// imzalı bir tarayıcının başlattığını denetler (started_by_browser).
// Uygulamayla protokol, büyük endian sayılar:
// - yardımcıdan uygulamaya: [bağlantı u32][uzunluk u32][isteğin JSON'u]; açılınca bir kez [0][0] (hazır).
// - uygulamadan yardımcıya: [bağlantı u32][uzunluk u32][cevabın çerçevesi: 4 bayt uzunluk + JSON]; uzunluk 0xFFFFFFFF
//   cevapsız kapatır. Uygulama standart girişi kapatınca (uygulama kapandı) program biter.

constexpr uint32_t kNoReply = 0xFFFFFFFF;
static std::mutex app_output_lock;
static std::mutex waiters_lock;
static std::map<uint32_t, std::promise<std::optional<std::string>>> waiters;

static void put_u32(char* at, uint32_t value) {
  at[0] = static_cast<char>(value >> 24 & 0xFF);
  at[1] = static_cast<char>(value >> 16 & 0xFF);
  at[2] = static_cast<char>(value >> 8 & 0xFF);
  at[3] = static_cast<char>(value & 0xFF);
}

static uint32_t get_u32(const char* at) {
  return static_cast<uint32_t>(static_cast<uint8_t>(at[0])) << 24 | static_cast<uint32_t>(static_cast<uint8_t>(at[1])) << 16 |
         static_cast<uint32_t>(static_cast<uint8_t>(at[2])) << 8 | static_cast<uint8_t>(at[3]);
}

static bool send_to_app(uint32_t connection, const std::string& body) {
  char header[8];
  put_u32(header, connection);
  put_u32(header + 4, static_cast<uint32_t>(body.size()));
  std::lock_guard lock(app_output_lock);
  const HANDLE output = GetStdHandle(STD_OUTPUT_HANDLE);
  return write_all(output, header, 8) && (body.empty() || write_all(output, body.data(), static_cast<uint32_t>(body.size())));
}

/** Uygulamanın cevaplarını bekleyen bağlantılara verir. Uygulama kapanınca program biter: bekleyen bağlantılar da kapanır. */
static void read_app_replies() {
  guard_current_thread();
  const HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
  for (;;) {
    char header[8];
    if (!read_exact(input, header, 8)) break;
    const uint32_t connection = get_u32(header);
    const uint32_t length = get_u32(header + 4);
    std::optional<std::string> reply;
    if (length != kNoReply) {
      // Bellek ayrılmadan: bozuk akış yardımcıyı düşürmesin
      if (length > kMaxReplyBytes + 4) break;
      std::string body(length, '\0');
      if (!read_exact(input, body.data(), length)) break;
      reply = std::move(body);
    }
    std::lock_guard lock(waiters_lock);
    if (const auto found = waiters.find(connection); found != waiters.end()) {
      found->second.set_value(std::move(reply));
      waiters.erase(found);
    }
  }
  ExitProcess(0);
}

/** Bağlantının istemcisi hâlâ aynı süreç ve bizim imzalı yardımcımız mı. */
static bool client_still_trusted(HANDLE pipe, ULONG expected) {
  ULONG processId = 0;
  return GetNamedPipeClientProcessId(pipe, &processId) && processId == expected && is_our_helper(processId);
}

static void serve_connection(HANDLE pipe, uint32_t connection) {
  guard_current_thread();
  ULONG client = 0;
  std::optional<std::string> reply;
  if (GetNamedPipeClientProcessId(pipe, &client) && is_our_helper(client)) {
    char header[4];
    if (read_exact(pipe, header, 4)) {
      const uint32_t length = get_u32(header);
      std::string body(length <= kMaxRequestBytes ? length : 0, '\0');
      // İstek okununca yeniden: bağlanan süreç bağlantıyı başka bir sürece devretmiş olabilir
      if (length <= kMaxRequestBytes && read_exact(pipe, body.data(), length) && client_still_trusted(pipe, client)) {
        std::future<std::optional<std::string>> answer;
        {
          std::lock_guard lock(waiters_lock);
          answer = waiters[connection].get_future();
        }
        if (send_to_app(connection, body)) {
          reply = answer.get();
        } else {
          std::lock_guard lock(waiters_lock);
          waiters.erase(connection);
        }
      }
    }
  }
  // Eşleştirme onayı ve Windows Hello dakikalarca bekleyebilir: cevap bağlanan yardımcıya gitmeli (G5'teki gibi)
  if (reply && client_still_trusted(pipe, client) && write_all(pipe, reply->data(), static_cast<uint32_t>(reply->size()))) FlushFileBuffers(pipe);
  DisconnectNamedPipe(pipe);
  CloseHandle(pipe);
}

/** Yalnız bu kullanıcıya ve SYSTEM'e açık güvenlik tanımlayıcısı (program boyunca yaşar). */
static PSECURITY_DESCRIPTOR user_only_descriptor() {
  const auto user = token_user(GetCurrentProcess());
  if (!user) return nullptr;
  LPWSTR sid = nullptr;
  if (!ConvertSidToStringSidW(reinterpret_cast<const TOKEN_USER*>(user->data())->User.Sid, &sid)) return nullptr;
  const std::wstring sddl = L"D:P(A;;GA;;;SY)(A;;GA;;;" + std::wstring(sid) + L")";
  LocalFree(sid);
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) return nullptr;
  return descriptor;
}

static HANDLE create_pipe(const std::wstring& name, PSECURITY_DESCRIPTOR descriptor, bool first) {
  SECURITY_ATTRIBUTES attributes{sizeof(attributes), descriptor, FALSE};
  return CreateNamedPipeW(name.c_str(), PIPE_ACCESS_DUPLEX | (first ? FILE_FLAG_FIRST_PIPE_INSTANCE : 0),
                          PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, PIPE_UNLIMITED_INSTANCES, 64 * 1024,
                          64 * 1024, 0, &attributes);
}

static int bridge_server(const std::wstring& name) {
  // İmzasız yardımcının sunucusu kimseye güvenmezdi: açılmaz, uygulama sebebi günlüğe yazar
  if (!self_signed_by_us()) {
    print_error("Codeyzer Pass yardımcısı imzalı değil: Chrome köprüsü açılmadı.");
    return 4;
  }
  const PSECURITY_DESCRIPTOR descriptor = user_only_descriptor();
  if (!descriptor) return 3;
  HANDLE pipe = create_pipe(name, descriptor, true);
  if (pipe == INVALID_HANDLE_VALUE) {
    print_error("Chrome köprüsünün borusu açılamadı (ad başka bir süreçte olabilir).");
    return 3;
  }
  if (!send_to_app(0, {})) return 3;
  std::thread(read_app_replies).detach();
  for (uint32_t next = 1;; next++) {
    const bool connected = ConnectNamedPipe(pipe, nullptr) || GetLastError() == ERROR_PIPE_CONNECTED;
    const HANDLE current = pipe;
    // Sıradaki istemci için yeni örnek: bağlantı işlenirken başka bağlantı da gelebilir
    pipe = create_pipe(name, descriptor, false);
    if (connected) {
      std::thread(serve_connection, current, next).detach();
    } else {
      CloseHandle(current);
    }
    if (pipe == INVALID_HANDLE_VALUE) return 3;
  }
}

// ---- Kasanın anahtarı: Windows Hello'nun TPM'deki anahtarı (inceleme bulgusu G2) ----
//
// DPAPI kullanıcıya bağlıdır, uygulamaya değil: aynı kullanıcının programı safeStorage'ın dosyasını sorusuz açar. Kasanın
// anahtarı bu yüzden Windows Hello'nun kabındaki bir anahtarla sarılır; sarılı anahtarı açmak kullanıcının doğrulamasını
// (PIN, yüz, parmak izi) her seferinde ister. KeePassWinHello'nun (KeePass) yolu: anahtarın her kullanımda sorması
// belgelenmemiş NgcCacheType özelliğiyledir (Windows 10 1703 ve sonrası; öncesinde NgcCacheTypeProperty). Anahtarın adı
// her kasada rastgeledir: başka bir program adı önceden alıp kendi bildiği bir anahtarı yerine koyamaz. Dolgu PKCS#1 v1.5:
// TPM'lerin hepsi destekler; her açma kullanıcının doğrulamasını istediği için dolgu kâhini saldırısı işe yaramaz.

constexpr wchar_t kNgcProvider[] = L"Microsoft Passport Key Storage Provider";
constexpr wchar_t kNgcCacheType[] = L"NgcCacheType";
constexpr wchar_t kNgcCacheTypeOld[] = L"NgcCacheTypeProperty";
constexpr wchar_t kGestureRequired[] = L"PinCacheIsGestureRequired";
/** NCRYPT_NGC_CACHE_TYPE_PROPERTY_AUTH_MANDATORY_FLAG: anahtar her kullanımda doğrulama ister. */
constexpr DWORD kAuthMandatory = 1;
constexpr DWORD kKeyBits = 2048;
constexpr DWORD kSecretBytes = 32;
constexpr size_t kNameBytes = 16;

/** NCrypt nesnesi; kapsamdan çıkınca bırakılır. NCryptDeleteKey başarılıysa tutamacı kendisi bırakır (release). */
class NcryptObject {
 public:
  NcryptObject() = default;
  NcryptObject(const NcryptObject&) = delete;
  NcryptObject& operator=(const NcryptObject&) = delete;
  ~NcryptObject() {
    if (handle_) NCryptFreeObject(handle_);
  }
  NCRYPT_HANDLE* put() {
    if (handle_) NCryptFreeObject(handle_);
    handle_ = 0;
    return &handle_;
  }
  NCRYPT_HANDLE get() const { return handle_; }
  void release() { handle_ = 0; }

 private:
  NCRYPT_HANDLE handle_ = 0;
};

static std::string base64(const BYTE* data, size_t size) {
  static constexpr char table[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string text;
  text.reserve((size + 2) / 3 * 4);
  for (size_t at = 0; at < size; at += 3) {
    const uint32_t chunk = static_cast<uint32_t>(data[at]) << 16 | (at + 1 < size ? static_cast<uint32_t>(data[at + 1]) << 8 : 0) |
                           (at + 2 < size ? static_cast<uint32_t>(data[at + 2]) : 0);
    text += table[chunk >> 18 & 63];
    text += table[chunk >> 12 & 63];
    text += at + 1 < size ? table[chunk >> 6 & 63] : '=';
    text += at + 2 < size ? table[chunk & 63] : '=';
  }
  return text;
}

/** Sıkı base64: dolgu yalnız sonda, başka karakter yok; bozuksa boş. */
static std::optional<std::vector<BYTE>> from_base64(std::string_view text) {
  if (text.empty() || text.size() % 4 != 0) return std::nullopt;
  const auto value = [](char character) -> int {
    if (character >= 'A' && character <= 'Z') return character - 'A';
    if (character >= 'a' && character <= 'z') return character - 'a' + 26;
    if (character >= '0' && character <= '9') return character - '0' + 52;
    if (character == '+') return 62;
    if (character == '/') return 63;
    return -1;
  };
  std::vector<BYTE> bytes;
  for (size_t at = 0; at < text.size(); at += 4) {
    int digits[4] = {};
    int padding = 0;
    for (int index = 0; index < 4; index++) {
      const char character = text[at + index];
      if (character == '=' && at + 4 == text.size() && index >= 2) {
        padding++;
        continue;
      }
      if (padding) return std::nullopt;
      digits[index] = value(character);
      if (digits[index] < 0) return std::nullopt;
    }
    const uint32_t chunk = static_cast<uint32_t>(digits[0]) << 18 | static_cast<uint32_t>(digits[1]) << 12 | static_cast<uint32_t>(digits[2]) << 6 |
                           static_cast<uint32_t>(digits[3]);
    bytes.push_back(static_cast<BYTE>(chunk >> 16 & 0xFF));
    if (padding < 2) bytes.push_back(static_cast<BYTE>(chunk >> 8 & 0xFF));
    if (padding < 1) bytes.push_back(static_cast<BYTE>(chunk & 0xFF));
  }
  return bytes;
}

static bool is_key_name(std::wstring_view name) {
  if (name.size() != kNameBytes * 2) return false;
  for (const wchar_t character : name) {
    if (!((character >= L'0' && character <= L'9') || (character >= L'a' && character <= L'f'))) return false;
  }
  return true;
}

/** Bu kullanıcının SID'i (S-1-5-21-…); Windows Hello'nun anahtar adları onunla başlar. */
static std::optional<std::wstring> user_sid() {
  const auto user = token_user(GetCurrentProcess());
  if (!user) return std::nullopt;
  LPWSTR text = nullptr;
  if (!ConvertSidToStringSidW(reinterpret_cast<const TOKEN_USER*>(user->data())->User.Sid, &text)) return std::nullopt;
  std::wstring sid(text);
  LocalFree(text);
  return sid;
}

/** Sağlayıcının istediği biçim: <SID>//<alan>/<alt alan>/<ad>. */
static std::wstring ngc_key_name(const std::wstring& sid, std::wstring_view name) {
  return sid + L"//CodeyzerPass/" + std::wstring(name) + L"/kasa";
}

static std::string system_message(DWORD code) {
  wchar_t* buffer = nullptr;
  const DWORD length = FormatMessageW(FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, nullptr, code, 0,
                                      reinterpret_cast<LPWSTR>(&buffer), 0, nullptr);
  std::wstring text = length ? std::wstring(buffer, length) : std::wstring();
  if (buffer) LocalFree(buffer);
  for (auto& character : text) {
    if (character == L'\r' || character == L'\n') character = L' ';
  }
  while (!text.empty() && (text.back() == L' ' || text.back() == L'.')) text.pop_back();
  return utf8(text);
}

static std::string ncrypt_failure(const char* step, SECURITY_STATUS status) {
  char code[16];
  std::snprintf(code, sizeof code, "0x%08X", static_cast<unsigned>(status));
  const auto text = system_message(static_cast<DWORD>(status));
  return std::string("hata:") + step + " " + code + (text.empty() ? "" : ": " + text);
}

static bool canceled(SECURITY_STATUS status) {
  return status == NTE_USER_CANCELLED || status == HRESULT_FROM_WIN32(ERROR_CANCELLED) || status == SCARD_W_CANCELLED_BY_USER;
}

/** Anahtar yok (silinmiş). NTE_BAD_KEYSET bu değildir: KeePassWinHello'da geçici olarak da geldi (#69). */
static bool missing(SECURITY_STATUS status) {
  return status == NTE_NO_KEY;
}

/*
 * KeePassWinHello'nun kullanıcılarında görülüp yeniden denemeyle geçen hatalar (sirAndros/KeePassWinHello #42, #63, #68,
 * #69, #72, #77, #93): uygulama bir süre arka planda kaldıktan sonra anahtar açılamadı, TPM ya da biyometri hizmeti
 * meşguldü. İki saniye arayla üç kez yeniden denenir.
 */
constexpr int kRetries = 3;
constexpr DWORD kRetryDelayMs = 2000;
constexpr SECURITY_STATUS kTpmHandle = static_cast<SECURITY_STATUS>(0x8028008BL);   // TPM_20_E_HANDLE
constexpr SECURITY_STATUS kTpmSize = static_cast<SECURITY_STATUS>(0x80280095L);     // TPM_20_E_SIZE
constexpr SECURITY_STATUS kTpm159 = static_cast<SECURITY_STATUS>(0x80280159L);
constexpr SECURITY_STATUS kBioProtection = static_cast<SECURITY_STATUS>(0x80098046L);  // WINBIO_E_DATA_PROTECTION_FAILURE

static bool transient_open(SECURITY_STATUS status) {
  return status == NTE_BAD_KEYSET || status == NTE_INVALID_HANDLE;
}

static bool transient_encrypt(SECURITY_STATUS status) {
  return transient_open(status) || status == HRESULT_FROM_WIN32(ERROR_CANCELLED);
}

static bool transient_decrypt(SECURITY_STATUS status) {
  return status == kTpmHandle || status == kTpmSize || status == kTpm159 || status == kBioProtection;
}

template <typename Step>
static SECURITY_STATUS with_retries(bool (*transient)(SECURITY_STATUS), Step step) {
  SECURITY_STATUS status = step();
  for (int attempt = 0; attempt < kRetries && transient(status); attempt++) {
    Sleep(kRetryDelayMs);
    status = step();
  }
  return status;
}

/** Sağlayıcıyı açıp anahtarı açar; geçici hatada yeniden dener. */
static SECURITY_STATUS open_ngc_key(NcryptObject& provider, NcryptObject& key, const std::wstring& name, DWORD flags) {
  SECURITY_STATUS status = NCryptOpenStorageProvider(provider.put(), kNgcProvider, 0);
  if (status != ERROR_SUCCESS) return status;
  return with_retries(transient_open, [&] { return NCryptOpenKey(provider.get(), key.put(), name.c_str(), 0, flags); });
}

static SECURITY_STATUS set_dword(NCRYPT_HANDLE object, LPCWSTR property, DWORD value) {
  return NCryptSetProperty(object, property, reinterpret_cast<PBYTE>(&value), sizeof(value), 0);
}

static std::optional<DWORD> get_dword(NCRYPT_HANDLE object, LPCWSTR property) {
  DWORD value = 0;
  DWORD size = 0;
  if (NCryptGetProperty(object, property, reinterpret_cast<PBYTE>(&value), sizeof(value), &size, 0) != ERROR_SUCCESS || size != sizeof(value)) {
    return std::nullopt;
  }
  return value;
}

/** Sistemin penceresi verilen pencereye (yoksa öndeki pencereye: kullanıcının baktığı) bağlanır ve metni gösterir. */
static void apply_ui(NCRYPT_HANDLE key, HWND window, const std::wstring& message) {
  if (!window) window = GetForegroundWindow();
  if (window) NCryptSetProperty(key, NCRYPT_WINDOW_HANDLE_PROPERTY, reinterpret_cast<PBYTE>(&window), sizeof(window), 0);
  if (!message.empty()) {
    NCryptSetProperty(key, NCRYPT_USE_CONTEXT_PROPERTY, reinterpret_cast<PBYTE>(const_cast<wchar_t*>(message.c_str())),
                      static_cast<DWORD>((message.size() + 1) * sizeof(wchar_t)), 0);
  }
}

static std::string create_key(HWND window, const std::wstring& message) {
  // PIN kurulmamışsa ne yapılacağı söylenir (sağlayıcının kendi hatası bunu anlatmaz)
  const auto availability = UserConsentVerifier::CheckAvailabilityAsync().get();
  if (availability != UserConsentVerifierAvailability::Available) return describe(availability);
  const auto sid = user_sid();
  if (!sid) return "hata:Kullanıcının kimliği okunamadı.";
  BYTE id[kNameBytes];
  if (BCryptGenRandom(nullptr, id, sizeof id, BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) return "hata:Rastgele sayı üretilemedi.";
  std::wstring name;
  for (const BYTE value : id) {
    static constexpr wchar_t digits[] = L"0123456789abcdef";
    name += digits[value >> 4];
    name += digits[value & 15];
  }

  NcryptObject provider;
  SECURITY_STATUS status = NCryptOpenStorageProvider(provider.put(), kNgcProvider, 0);
  if (status != ERROR_SUCCESS) return ncrypt_failure("NCryptOpenStorageProvider", status);
  NcryptObject key;
  status = NCryptCreatePersistedKey(provider.get(), key.put(), BCRYPT_RSA_ALGORITHM, ngc_key_name(*sid, name).c_str(), 0, 0);
  if (status != ERROR_SUCCESS) return ncrypt_failure("NCryptCreatePersistedKey", status);
  if ((status = set_dword(key.get(), NCRYPT_LENGTH_PROPERTY, kKeyBits)) != ERROR_SUCCESS) return ncrypt_failure("NCRYPT_LENGTH_PROPERTY", status);
  if ((status = set_dword(key.get(), NCRYPT_KEY_USAGE_PROPERTY, NCRYPT_ALLOW_DECRYPT_FLAG | NCRYPT_ALLOW_SIGNING_FLAG)) != ERROR_SUCCESS) {
    return ncrypt_failure("NCRYPT_KEY_USAGE_PROPERTY", status);
  }
  if (set_dword(key.get(), kNgcCacheType, kAuthMandatory) != ERROR_SUCCESS &&
      (status = set_dword(key.get(), kNgcCacheTypeOld, kAuthMandatory)) != ERROR_SUCCESS) {
    return ncrypt_failure("NgcCacheType", status);
  }
  apply_ui(key.get(), window, message);
  status = NCryptFinalizeKey(key.get(), 0);
  if (canceled(status)) return "iptal";
  if (status != ERROR_SUCCESS) return ncrypt_failure("NCryptFinalizeKey", status);

  // Anahtar oluştu: bundan sonraki her başarısızlıkta silinir (Windows Hello'da kullanılmayan anahtar kalmasın)
  const auto fail = [&key](std::string reason) {
    if (NCryptDeleteKey(key.get(), NCRYPT_SILENT_FLAG) == ERROR_SUCCESS) key.release();
    return reason;
  };
  // Her kullanımda sorduğu denetlenir: sistem özelliği tanımadıysa anahtar sorusuz açılabilirdi
  auto cache = get_dword(key.get(), kNgcCacheType);
  if (!cache) cache = get_dword(key.get(), kNgcCacheTypeOld);
  if (cache != kAuthMandatory) return fail("hata:Windows Hello anahtarı her kullanımda doğrulama istemiyor.");
  BYTE secret[kSecretBytes];
  if (BCryptGenRandom(nullptr, secret, sizeof secret, BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) return fail("hata:Rastgele sayı üretilemedi.");
  BYTE wrapped[1024];
  DWORD size = 0;
  status = with_retries(transient_encrypt,
                        [&] { return NCryptEncrypt(key.get(), secret, sizeof secret, nullptr, wrapped, sizeof wrapped, &size, NCRYPT_PAD_PKCS1_FLAG); });
  if (status != ERROR_SUCCESS) {
    SecureZeroMemory(secret, sizeof secret);
    return fail(ncrypt_failure("NCryptEncrypt", status));
  }
  std::string line = "olusturuldu:" + utf8(name) + ":" + base64(secret, sizeof secret) + ":" + base64(wrapped, size);
  SecureZeroMemory(secret, sizeof secret);
  return line;
}

static std::string open_key(HWND window, std::wstring_view name, std::string_view wrappedText, const std::wstring& message) {
  if (!is_key_name(name)) return "hata:Geçersiz anahtar adı.";
  auto wrapped = from_base64(wrappedText);
  if (!wrapped || wrapped->size() > 1024) return "hata:Geçersiz sarılı anahtar.";
  const auto sid = user_sid();
  if (!sid) return "hata:Kullanıcının kimliği okunamadı.";
  NcryptObject provider;
  NcryptObject key;
  SECURITY_STATUS status = open_ngc_key(provider, key, ngc_key_name(*sid, name), 0);
  if (status != ERROR_SUCCESS) {
    // PIN kaldırılınca Windows Hello'nun anahtarları da silinir. Ama Windows Hello şu an sorulamıyorsa (PIN henüz
    // kurulmadı, uzak masaüstü) anahtar kayıp sayılmaz: sebebi söylenir
    const auto availability = UserConsentVerifier::CheckAvailabilityAsync().get();
    if (availability != UserConsentVerifierAvailability::Available) return describe(availability);
    return missing(status) ? "gecersiz" : ncrypt_failure("NCryptOpenKey", status);
  }
  apply_ui(key.get(), window, message);
  // Anahtar zaten her kullanımda sorar; doğrulama önbellekte olsa da sorulsun
  if ((status = set_dword(key.get(), kGestureRequired, 1)) != ERROR_SUCCESS) return ncrypt_failure("PinCacheIsGestureRequired", status);
  BYTE plain[1024];
  DWORD size = 0;
  status = with_retries(transient_decrypt, [&] {
    return NCryptDecrypt(key.get(), wrapped->data(), static_cast<DWORD>(wrapped->size()), nullptr, plain, sizeof plain, &size, NCRYPT_PAD_PKCS1_FLAG);
  });
  if (canceled(status)) return "iptal";
  if (status != ERROR_SUCCESS) return ncrypt_failure("NCryptDecrypt", status);
  std::string line = size == kSecretBytes ? "acildi:" + base64(plain, size) : "hata:Açılan anahtar beklenen boyutta değil.";
  SecureZeroMemory(plain, sizeof plain);
  return line;
}

static std::string delete_key(std::wstring_view name) {
  if (!is_key_name(name)) return "hata:Geçersiz anahtar adı.";
  const auto sid = user_sid();
  if (!sid) return "hata:Kullanıcının kimliği okunamadı.";
  NcryptObject provider;
  NcryptObject key;
  SECURITY_STATUS status = open_ngc_key(provider, key, ngc_key_name(*sid, name), NCRYPT_SILENT_FLAG);
  if (status != ERROR_SUCCESS) return missing(status) ? "yok" : ncrypt_failure("NCryptOpenKey", status);
  status = NCryptDeleteKey(key.get(), NCRYPT_SILENT_FLAG);
  if (status != ERROR_SUCCESS) return ncrypt_failure("NCryptDeleteKey", status);
  key.release();
  return "silindi";
}

// --- Güvenlik duvarı ---------------------------------------------------------------------------------------------------
// Codeyzer Screen'in FirewallStatus.cpp'sinden (okuma) ve firewall.ps1 -Apply'ından (yazma). Burada karar yok: okuma ham
// olguları verir, karar desktop/src/windows/firewallDecision.ts'te.

using Microsoft::WRL::ComPtr;

// "İzin ver"in yazdığı kural: firewallDecision.ts › FIREWALL_RULE_NAME ile aynı. Windows'un listesinde bu adla görünür
static constexpr const wchar_t* kFirewallRuleName = L"Codeyzer Pass (inbound)";
static constexpr const wchar_t* kFirewallRuleDescription = L"Lets your other devices sync with this PC on the local network (Codeyzer Pass).";
static constexpr uint32_t kProfileDomain = 0x1;
static constexpr uint32_t kProfilePrivate = 0x2;
static constexpr uint32_t kProfilePublic = 0x4;

// Kuralın yolu ve adı ile bizimki aynı biçime: ortam değişkenleri açılır (%ProgramFiles%…), büyük harfe çevrilir (dosya
// adları büyük/küçük harf duyarsız; değişmez yerel ayar: Türkçe "i" sorunu olmasın)
static std::wstring normalize(std::wstring text) {
  if (text.empty()) return text;
  if (text.find(L'%') != std::wstring::npos) {
    wchar_t expanded[4096];
    const DWORD size = ExpandEnvironmentStringsW(text.c_str(), expanded, static_cast<DWORD>(std::size(expanded)));
    if (size > 0 && size <= std::size(expanded)) text.assign(expanded);
  }
  std::wstring upper(text.size(), L'\0');
  if (LCMapStringEx(LOCALE_NAME_INVARIANT, LCMAP_UPPERCASE, text.c_str(), static_cast<int>(text.size()), upper.data(),
                    static_cast<int>(upper.size()), nullptr, nullptr, 0) > 0) {
    text.swap(upper);
  }
  return text;
}

static std::wstring rule_text(INetFwRule* rule, HRESULT (STDMETHODCALLTYPE INetFwRule::*get)(BSTR*)) {
  BSTR value = nullptr;
  std::wstring text;
  if (SUCCEEDED((rule->*get)(&value)) && value) text.assign(value, SysStringLen(value));
  SysFreeString(value);
  return text;
}

// Cihazların gelebileceği gerçek yerel ağların profilleri: Wi-Fi (donanım ya da sanal: Windows'un mobil etkin noktası) ya
// da donanım Ethernet; Hyper-V'nin ve WSL'nin sanal anahtarı, VPN ve TAP değil (sanal anahtar "Genel" profili etkin tutar).
// Okunamazsa 0: uygulama her etkin profili sayar
static uint32_t lan_profiles() {
  ComPtr<INetworkListManager> manager;
  if (FAILED(CoCreateInstance(__uuidof(NetworkListManager), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&manager)))) return 0;
  ComPtr<IEnumNetworkConnections> connections;
  if (FAILED(manager->GetNetworkConnections(&connections)) || !connections) return 0;
  uint32_t mask = 0;
  for (;;) {
    ComPtr<INetworkConnection> connection;
    ULONG fetched = 0;
    if (connections->Next(1, connection.GetAddressOf(), &fetched) != S_OK || fetched == 0 || !connection) break;
    VARIANT_BOOL connected = VARIANT_FALSE;
    connection->get_IsConnected(&connected);
    ComPtr<INetwork> network;
    NLM_NETWORK_CATEGORY category = NLM_NETWORK_CATEGORY_PUBLIC;
    if (connected != VARIANT_TRUE || FAILED(connection->GetNetwork(&network)) || !network || FAILED(network->GetCategory(&category))) continue;
    GUID adapter{};
    NET_LUID luid{};
    if (FAILED(connection->GetAdapterId(&adapter)) || ConvertInterfaceGuidToLuid(&adapter, &luid) != NO_ERROR) continue;
    MIB_IF_ROW2 row{};
    row.InterfaceLuid = luid;
    if (GetIfEntry2(&row) != NO_ERROR) continue;
    const bool hardware = row.InterfaceAndOperStatusFlags.HardwareInterface != FALSE;
    if (row.Type != IF_TYPE_IEEE80211 && !(row.Type == IF_TYPE_ETHERNET_CSMACD && hardware)) continue;
    mask |= category == NLM_NETWORK_CATEGORY_PRIVATE                ? kProfilePrivate
            : category == NLM_NETWORK_CATEGORY_DOMAIN_AUTHENTICATED ? kProfileDomain
                                                                    : kProfilePublic;
  }
  return mask;
}

// Güvenlik duvarını üstlenen başka bir programın adı (Windows Güvenlik Merkezi'ne kayıtlı, güvenlik duvarı kategorisinde:
// Norton, ESET…); yoksa boş. Böyleyken Windows Defender'ın profilleri kapalı görünür ve kuralımız ona işlemez
static std::string third_party_firewall() {
  constexpr long kCategoryFirewall = 3;  // NET_FW_RULE_CATEGORY_FIREWALL
  ComPtr<INetFwProducts> products;
  if (FAILED(CoCreateInstance(__uuidof(NetFwProducts), nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&products)))) return {};
  long count = 0;
  if (FAILED(products->get_Count(&count))) return {};
  for (long i = 0; i < count; ++i) {
    ComPtr<INetFwProduct> product;
    if (FAILED(products->Item(i, &product)) || !product) continue;
    bool firewall = false;
    VARIANT categories;
    VariantInit(&categories);
    if (SUCCEEDED(product->get_RuleCategories(&categories)) && (categories.vt & VT_ARRAY) && categories.parray) {
      LONG lower = 0, upper = -1;
      SafeArrayGetLBound(categories.parray, 1, &lower);
      SafeArrayGetUBound(categories.parray, 1, &upper);
      for (LONG k = lower; k <= upper && !firewall; ++k) {
        if ((categories.vt & VT_TYPEMASK) == VT_VARIANT) {
          VARIANT value;
          VariantInit(&value);
          if (SUCCEEDED(SafeArrayGetElement(categories.parray, &k, &value)) && SUCCEEDED(VariantChangeType(&value, &value, 0, VT_I4))) {
            firewall = value.lVal == kCategoryFirewall;
          }
          VariantClear(&value);
        } else if ((categories.vt & VT_TYPEMASK) == VT_I4) {
          LONG category = 0;
          if (SUCCEEDED(SafeArrayGetElement(categories.parray, &k, &category))) firewall = category == kCategoryFirewall;
        }
      }
    }
    VariantClear(&categories);
    if (!firewall) continue;
    std::wstring name;
    BSTR text = nullptr;
    if (SUCCEEDED(product->get_DisplayName(&text)) && text) name.assign(text, SysStringLen(text));
    SysFreeString(text);
    // Adı yoksa imzalı programın dosya adı (ör. ekrn.exe): satır yine bir ad gösterebilsin
    if (name.empty() && SUCCEEDED(product->get_PathToSignedProductExe(&text)) && text) {
      const std::wstring path(text, SysStringLen(text));
      const size_t slash = path.find_last_of(L"\\/");
      name = slash == std::wstring::npos ? path : path.substr(slash + 1);
    }
    SysFreeString(text);
    return name.empty() ? std::string("?") : utf8(name);
  }
  return {};
}

static const char* profile_word(uint32_t profile) {
  switch (profile) {
    case kProfileDomain: return "domain";
    case kProfilePrivate: return "private";
    case kProfilePublic: return "public";
  }
  return "unknown";
}

static const char* policy_word(NET_FW_MODIFY_STATE state) {
  switch (state) {
    case NET_FW_MODIFY_STATE_GP_OVERRIDE: return "gpOverride";
    case NET_FW_MODIFY_STATE_INBOUND_BLOCKED: return "inboundBlocked";
    default: return "ok";
  }
}

static std::string firewall_failure(HRESULT hr) {
  char text[48];
  std::snprintf(text, sizeof text, "{\"ok\":false,\"hr\":\"0x%08lx\"}", static_cast<unsigned long>(hr));
  return text;
}

// HRESULT'un iletisi tek satır (sistemin iletileri satır sonuyla biter)
static std::string hresult_text(HRESULT hr) {
  std::wstring message(hresult_error(hr).message());
  for (auto& character : message) {
    if (character == L'\r' || character == L'\n') character = L' ';
  }
  while (!message.empty() && message.back() == L' ') message.pop_back();
  return utf8(message);
}

// Gelen kuralları tek tek verir. Sayarken silmek sayacı bozar: silinecekler önce toplanır
template <typename Visit>
static HRESULT each_inbound_rule(INetFwRules* rules, Visit visit) {
  ComPtr<IUnknown> unknown;
  HRESULT hr = rules->get__NewEnum(&unknown);
  if (FAILED(hr)) return hr;
  ComPtr<IEnumVARIANT> it;
  if (FAILED(hr = unknown.As(&it))) return hr;
  for (;;) {
    VARIANT item;
    VariantInit(&item);
    ULONG fetched = 0;
    if (it->Next(1, &item, &fetched) != S_OK || fetched == 0) break;
    ComPtr<INetFwRule> rule;
    if (item.vt == VT_DISPATCH && item.pdispVal) item.pdispVal->QueryInterface(IID_PPV_ARGS(&rule));
    VariantClear(&item);
    if (!rule) continue;
    NET_FW_RULE_DIRECTION direction = NET_FW_RULE_DIR_OUT;
    if (FAILED(rule->get_Direction(&direction)) || direction != NET_FW_RULE_DIR_IN) continue;
    visit(rule.Get());
  }
  return S_OK;
}

static std::string firewall_status(const std::wstring& programPath) {
  ComPtr<INetFwPolicy2> policy;
  HRESULT hr = CoCreateInstance(__uuidof(NetFwPolicy2), nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&policy));
  if (FAILED(hr)) return firewall_failure(hr);
  long current = 0;
  if (FAILED(hr = policy->get_CurrentProfileTypes(&current))) return firewall_failure(hr);
  const uint32_t lan = lan_profiles();
  std::string profiles;
  for (const uint32_t bit : {kProfileDomain, kProfilePrivate, kProfilePublic}) {
    if ((static_cast<uint32_t>(current) & bit) == 0) continue;
    const auto type = static_cast<NET_FW_PROFILE_TYPE2>(bit);
    VARIANT_BOOL enabled = VARIANT_FALSE, blockAll = VARIANT_FALSE;
    NET_FW_ACTION fallback = NET_FW_ACTION_BLOCK;
    if (FAILED(hr = policy->get_FirewallEnabled(type, &enabled)) || FAILED(hr = policy->get_BlockAllInboundTraffic(type, &blockAll)) ||
        FAILED(hr = policy->get_DefaultInboundAction(type, &fallback))) {
      return firewall_failure(hr);
    }
    if (!profiles.empty()) profiles += ',';
    profiles += std::string("{\"profile\":\"") + profile_word(bit) + "\",\"enabled\":" + (enabled == VARIANT_TRUE ? "true" : "false") +
                ",\"blockAll\":" + (blockAll == VARIANT_TRUE ? "true" : "false") +
                ",\"defaultAllow\":" + (fallback == NET_FW_ACTION_ALLOW ? "true" : "false") + ",\"lan\":" + ((lan & bit) ? "true" : "false") + "}";
  }
  NET_FW_MODIFY_STATE modify = NET_FW_MODIFY_STATE_OK;
  policy->get_LocalPolicyModifyState(&modify);
  const std::wstring program = normalize(programPath);
  const std::wstring ruleName = normalize(kFirewallRuleName);
  ComPtr<INetFwRules> rules;
  if (FAILED(hr = policy->get_Rules(&rules))) return firewall_failure(hr);
  std::string list;
  hr = each_inbound_rule(rules.Get(), [&](INetFwRule* rule) {
    const std::wstring name = normalize(rule_text(rule, &INetFwRule::get_Name));
    const std::wstring application = normalize(rule_text(rule, &INetFwRule::get_ApplicationName));
    // Yalnız karara girebilecekler: adımızı ya da programımızı taşıyanlar (yüzlerce kuralın gerisi okunmaz)
    if (name != ruleName && application != program) return;
    VARIANT_BOOL enabled = VARIANT_FALSE;
    rule->get_Enabled(&enabled);
    NET_FW_ACTION action = NET_FW_ACTION_BLOCK;
    rule->get_Action(&action);
    long ruleProfiles = 0;
    rule->get_Profiles(&ruleProfiles);
    long protocol = NET_FW_IP_PROTOCOL_ANY;
    rule->get_Protocol(&protocol);
    if (!list.empty()) list += ',';
    list += "{\"name\":" + json_string(utf8(name)) + ",\"program\":" + json_string(utf8(application)) +
            ",\"enabled\":" + (enabled == VARIANT_TRUE ? "true" : "false") + ",\"allow\":" + (action == NET_FW_ACTION_ALLOW ? "true" : "false") +
            ",\"profiles\":" + std::to_string(static_cast<uint32_t>(ruleProfiles)) + ",\"protocol\":" + std::to_string(protocol) +
            ",\"localPorts\":" + json_string(utf8(rule_text(rule, &INetFwRule::get_LocalPorts))) + "}";
  });
  if (FAILED(hr)) return firewall_failure(hr);
  return "{\"ok\":true,\"program\":" + json_string(utf8(program)) + ",\"ruleName\":" + json_string(utf8(ruleName)) +
         ",\"thirdParty\":" + json_string(third_party_firewall()) + ",\"policy\":\"" + policy_word(modify) + "\",\"profiles\":[" + profiles +
         "],\"rules\":[" + list + "]}";
}

static bool elevated() {
  HANDLE token = nullptr;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return false;
  TOKEN_ELEVATION elevation{};
  DWORD size = 0;
  const BOOL ok = GetTokenInformation(token, TokenElevation, &elevation, sizeof elevation, &size);
  CloseHandle(token);
  return ok && elevation.TokenIsElevated != 0;
}

struct ElevatedRun {
  bool cancelled = false;
  DWORD code = 1;
};

// Kendini yönetici olarak çalıştırır (Windows'un onay penceresi, verilen pencereye bağlı) ve bitmesini bekler. Yükseltilmiş
// sürecin çıktısı buraya dönmez: sonuç çıkış kodundan okunur. ShellExecuteEx tek iş parçacıklı daire ister (kabuk
// uzantıları ona göre yazılır); ana iş parçacığı WinRT için çok iş parçacıklı olduğundan çağrı kendi iş parçacığında yapılır
static ElevatedRun run_elevated(HWND window, const std::wstring& parameters) {
  ElevatedRun result;
  std::thread([&] {
    const HRESULT init = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    wchar_t self[4096];
    const DWORD length = GetModuleFileNameW(nullptr, self, static_cast<DWORD>(std::size(self)));
    SHELLEXECUTEINFOW info{};
    info.cbSize = sizeof info;
    info.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
    info.hwnd = window;
    info.lpVerb = L"runas";
    info.lpFile = self;
    info.lpParameters = parameters.c_str();
    info.nShow = SW_HIDE;
    if (length == 0 || length >= std::size(self)) {
      result.code = GetLastError();
    } else if (!ShellExecuteExW(&info)) {
      result.code = GetLastError();
      result.cancelled = result.code == ERROR_CANCELLED;
    } else if (info.hProcess) {
      WaitForSingleObject(info.hProcess, INFINITE);
      GetExitCodeProcess(info.hProcess, &result.code);
      CloseHandle(info.hProcess);
    }
    if (SUCCEEDED(init)) CoUninitialize();
  }).join();
  return result;
}

// Programa ya da adımıza bağlı gelen kuralları siler; allow ise bütün profillerde bütün protokollere izin kuralı ekler
// (Kasım 2026 kararı: Genel ağ da, Windows ev ağını da Genel sayabiliyor). Yönetici ister
static HRESULT change_firewall(bool allow, const std::wstring& programPath) {
  ComPtr<INetFwPolicy2> policy;
  HRESULT hr = CoCreateInstance(__uuidof(NetFwPolicy2), nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&policy));
  if (FAILED(hr)) return hr;
  ComPtr<INetFwRules> rules;
  if (FAILED(hr = policy->get_Rules(&rules))) return hr;
  const std::wstring program = normalize(programPath);
  const std::wstring ruleName = normalize(kFirewallRuleName);
  std::vector<ComPtr<INetFwRule>> stale;
  hr = each_inbound_rule(rules.Get(), [&](INetFwRule* rule) {
    if (normalize(rule_text(rule, &INetFwRule::get_Name)) == ruleName || normalize(rule_text(rule, &INetFwRule::get_ApplicationName)) == program) {
      stale.emplace_back(rule);
    }
  });
  if (FAILED(hr)) return hr;
  // Ad tekil değil (Windows'un izin penceresinin yazdığı kural uygulamanın adını taşır, aynı adda başka kurallar olabilir):
  // her kural önce kendine özgü bir ada çevrilip o adla silinir
  for (const auto& rule : stale) {
    GUID guid{};
    wchar_t id[64];
    if (FAILED(hr = CoCreateGuid(&guid))) return hr;
    if (StringFromGUID2(guid, id, static_cast<int>(std::size(id))) == 0) return E_FAIL;
    BSTR name = SysAllocString((std::wstring(L"Codeyzer Pass removing ") + id).c_str());
    hr = rule->put_Name(name);
    if (SUCCEEDED(hr)) hr = rules->Remove(name);
    SysFreeString(name);
    if (FAILED(hr)) return hr;
  }
  if (!allow) return S_OK;
  ComPtr<INetFwRule> rule;
  if (FAILED(hr = CoCreateInstance(__uuidof(NetFwRule), nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&rule)))) return hr;
  BSTR name = SysAllocString(kFirewallRuleName);
  BSTR description = SysAllocString(kFirewallRuleDescription);
  BSTR application = SysAllocString(programPath.c_str());
  if (SUCCEEDED(hr = rule->put_Name(name)) && SUCCEEDED(hr = rule->put_Description(description)) &&
      SUCCEEDED(hr = rule->put_ApplicationName(application)) && SUCCEEDED(hr = rule->put_Protocol(NET_FW_IP_PROTOCOL_ANY)) &&
      SUCCEEDED(hr = rule->put_Direction(NET_FW_RULE_DIR_IN)) && SUCCEEDED(hr = rule->put_Action(NET_FW_ACTION_ALLOW)) &&
      SUCCEEDED(hr = rule->put_Profiles(NET_FW_PROFILE2_ALL)) && SUCCEEDED(hr = rule->put_Enabled(VARIANT_TRUE))) {
    hr = rules->Add(rule.Get());
  }
  SysFreeString(name);
  SysFreeString(description);
  SysFreeString(application);
  return hr;
}

/** Pencere tutamacı ondalık; 0 öndeki pencere demektir. Bozuksa yok. */
static std::optional<HWND> parse_window(const wchar_t* text) {
  wchar_t* end = nullptr;
  const auto handle = _wcstoui64(text, &end, 10);
  if (end == text || *end != L'\0') return std::nullopt;
  return reinterpret_cast<HWND>(static_cast<uintptr_t>(handle));
}

// ---------------------------------------------------------------------------------------------------------------------
// Bellek koruması (MASAUSTU_WINDOWS.md 7.9; Aralık 2026). Windows'ta aynı kullanıcının programları birbirinin belleğini
// varsayılan olarak okuyup yazabilir: süreç ve iş parçacığı nesnelerinin erişim listesi (DACL) belirtecin varsayılan
// listesinden gelir ve kullanıcıya bütün hakları verir (ReadProcessMemory, WriteProcessMemory, CreateRemoteThread,
// DuplicateHandle; iş parçacığında SetThreadContext ve APC). Chromium'un korumalı alanındaki arayüz süreci de (kasa onda)
// aynı kullanıcının sıradan programına açıktı (ölçüldü). Korunan süreçte kullanıcıya yalnız bekleme, sınırlı sorgu (yol,
// zamanlar, çıkış kodu; Görev Yöneticisi ve köprünün imza denetimi bununla) ve sonlandırma kalır (Görev Yöneticisi
// kapatır; Stop-Process, tasklist ve taskkill fazlasını istediği için sıradan kullanıcıya reddedilir, kurulum paketi
// yalnız sonlandırma hakkını ister: desktop/windows/kurulum.nsh); iş parçacığında bekleme ve sınırlı sorgu. OWNER RIGHTS girdisi
// sahibin örtük WRITE_DAC ve READ_CONTROL hakkını kaldırır: liste geri açılamaz. SYSTEM'in bütün hakları kalır;
// SeDebugPrivilege'lı yönetici yine okur (sınır). Belirtecin varsayılan listesini daraltmak (süreç doğarken korunsun)
// Chromium'un kendi açtığı borulara ve olaylara erişimi de keserdi: koruma süreçler doğduktan sonra uygulanır.
// - Her kip açılışta kendini ve o anki iş parçacıklarını korur (anahtar-ac kasanın anahtarını, pano-yaz parolayı taşır).
// - bellek-bekcisi: uygulamanın başlattığı uzun ömürlü kip. Üst süreci (uygulamanın ana süreci) ve onun, ondan sonra
//   başlamış ve aynı programdan (Chromium'un arayüz, GPU, ağ ve yardımcı süreçleri) ya da bu yardımcıdan doğan çocuklarını,
//   iş parçacıklarıyla birlikte korur; iki saniyede bir yeniden tarar (sonradan doğan süreç ve iş parçacığı; açılışın ilk
//   on saniyesinde, Chromium alt süreçlerini açarken, dörtte bir saniyede bir). Standart girişten "tara" gelince bir
//   tarama daha yapıp "tarandi <süreç> <yeni iş parçacığı> <hata>" yazar (uygulama sırları arayüze vermeden önce bekler);
//   ilk taramadan sonra "hazir ..." yazar. Üst süreç kapanınca ya da standart giriş kapanınca biter.

constexpr ACCESS_MASK kProcessAllowed = SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE;
constexpr ACCESS_MASK kThreadAllowed = SYNCHRONIZE | THREAD_QUERY_LIMITED_INFORMATION;
/**
 * Taramalar arası süre. Bir tarama (sistemin süreç listesi) soğukken 2,5–3 ms sürüyor (Windows 11, Aralık 2026): saniyede
 * bir taramada bekçi bir çekirdeğin binde 3–5'ini yiyordu. Sık taramanın kazancı da sınırlı: yeni doğan nesneyi hemen
 * açmaya çalışan program her aralıkta önce davranır, aralık yalnız ara sıra bakan programa karşı fark eder.
 */
constexpr DWORD kGuardIntervalMs = 2000;
constexpr DWORD kGuardStartIntervalMs = 250;
constexpr ULONGLONG kGuardStartMs = 10'000;

/** Korunan nesnenin erişim listesi (program boyunca yaşar); kurulamazsa nullptr. */
static PACL guarded_acl(ACCESS_MASK allowed, ACCESS_MASK all) {
  const auto user = token_user(GetCurrentProcess());
  if (!user) return nullptr;
  LPWSTR sid = nullptr;
  if (!ConvertSidToStringSidW(reinterpret_cast<const TOKEN_USER*>(user->data())->User.Sid, &sid)) return nullptr;
  wchar_t limited[16], full[16];
  std::swprintf(limited, std::size(limited), L"0x%lx", static_cast<unsigned long>(allowed));
  std::swprintf(full, std::size(full), L"0x%lx", static_cast<unsigned long>(all));
  // P: üst nesneden miras alınmaz; OW (OWNER RIGHTS): sahibin örtük hakları yalnız bu girdidekilerdir. BA (Administrators)
  // yalnız yükseltilmiş belirteçte geçerlidir (UAC'nin süzdüğü belirteçte grup yalnız reddeder): başka bir Windows hesabının
  // yükseltilmiş kurulumu (Program Files'taki güncelleme) bu hesapta açık kalan uygulamayı bulup kapatabilsin diye aynı sınırlı
  // haklar (sorgu, bekleme, sonlandırma; belleğe erişim yok). Yükseltilmiş yönetici listeyi SeDebugPrivilege'la zaten aşar:
  // koruma zayıflamaz (kullanıcının kararı, 3 Aralık 2026; MASAUSTU_WINDOWS.md 7.9, Kurulum)
  const std::wstring sddl =
      std::wstring(L"D:P(A;;") + full + L";;;SY)(A;;" + limited + L";;;" + sid + L")(A;;" + limited + L";;;OW)(A;;" + limited + L";;;BA)";
  LocalFree(sid);
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) return nullptr;
  BOOL present = FALSE, defaulted = FALSE;
  PACL acl = nullptr;
  if (!GetSecurityDescriptorDacl(descriptor, &present, &acl, &defaulted) || !present) return nullptr;
  return acl;
}

static PACL process_acl() {
  static const PACL acl = guarded_acl(kProcessAllowed, PROCESS_ALL_ACCESS);
  return acl;
}

static PACL thread_acl() {
  static const PACL acl = guarded_acl(kThreadAllowed, THREAD_ALL_ACCESS);
  return acl;
}

static bool apply_acl(HANDLE object, PACL acl) {
  return acl && SetSecurityInfo(object, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION, nullptr, nullptr, acl,
                                nullptr) == ERROR_SUCCESS;
}

/** Nesnenin listesi korunan liste mi (miras almayan ve aynı girdiler). */
static bool already_guarded(HANDLE object, PACL acl) {
  PSECURITY_DESCRIPTOR descriptor = nullptr;
  PACL current = nullptr;
  if (!acl || GetSecurityInfo(object, SE_KERNEL_OBJECT, DACL_SECURITY_INFORMATION, nullptr, nullptr, &current, nullptr, &descriptor) != ERROR_SUCCESS) {
    return false;
  }
  SECURITY_DESCRIPTOR_CONTROL control = 0;
  DWORD revision = 0;
  const bool same = GetSecurityDescriptorControl(descriptor, &control, &revision) && (control & SE_DACL_PROTECTED) && current &&
                    current->AclSize == acl->AclSize && std::memcmp(current, acl, acl->AclSize) == 0;
  LocalFree(descriptor);
  return same;
}

enum class Guarded { now, already, gone, failed };

/**
 * Nesneyi korur (SetSecurityInfo listeyi değiştirmeden önce okur: WRITE_DAC ve READ_CONTROL). Bu haklar verilmiyorsa
 * nesne zaten korunuyordur: korunan listede kullanıcının ve sahibin bu hakları yoktur. SeDebugPrivilege'ı açık süreç
 * (yönetici SSH oturumu) korunan nesneyi de açar: listesi zaten bizimkiyse yeniden yazılmaz. Nesne bu arada kapandıysa
 * (geçersiz numara) atlanır.
 */
template <typename Open>
static Guarded guard_object(Open open, PACL acl) {
  const HANDLE object = open();
  if (!object) {
    const DWORD error = GetLastError();
    return error == ERROR_ACCESS_DENIED ? Guarded::already : error == ERROR_INVALID_PARAMETER ? Guarded::gone : Guarded::failed;
  }
  const Guarded result = already_guarded(object, acl) ? Guarded::already : apply_acl(object, acl) ? Guarded::now : Guarded::failed;
  CloseHandle(object);
  return result;
}

static Guarded guard_process(DWORD id) {
  return guard_object([id] { return OpenProcess(WRITE_DAC | READ_CONTROL, FALSE, id); }, process_acl());
}

static Guarded guard_thread(DWORD id) {
  return guard_object([id] { return OpenThread(WRITE_DAC | READ_CONTROL, FALSE, id); }, thread_acl());
}

/** Şu an çalışan iş parçacığı (yeni açılan bağlantı ya da okuma iş parçacığı); sözde tutamağın bütün hakları vardır. */
static void guard_current_thread() {
  apply_acl(GetCurrentThread(), thread_acl());
}

struct GuardSweep {
  DWORD processes = 0;
  DWORD threads = 0;
  DWORD failed = 0;
};

// Süreçler ve iş parçacıkları tek çağrıyla, başlangıç zamanlarıyla (ntdll'in SystemProcessInformation'ı; Toolhelp'in
// anlık görüntüsü de bunu okur ama zamanları vermez). Zamanla birlikte numara tekildir: korunan nesne bir daha açılmaz,
// tarama yalnız yeni doğanlara dokunur (her tarama birkaç yüz nesneyi yeniden açmasın).

struct SystemThread {  // SYSTEM_THREAD_INFORMATION
  LARGE_INTEGER kernelTime, userTime, createTime;
  ULONG waitTime;
  PVOID startAddress;
  HANDLE uniqueProcess, uniqueThread;
  LONG priority, basePriority;
  ULONG contextSwitches, threadState, waitReason;
};

struct SystemProcess {  // SYSTEM_PROCESS_INFORMATION; iş parçacıkları hemen arkasında
  ULONG nextEntryOffset;
  ULONG numberOfThreads;
  LARGE_INTEGER workingSetPrivateSize;
  ULONG hardFaultCount, numberOfThreadsHighWatermark;
  ULONGLONG cycleTime;
  LARGE_INTEGER createTime, userTime, kernelTime;
  UNICODE_STRING imageName;
  LONG basePriority;
  HANDLE uniqueProcessId, inheritedFromUniqueProcessId;
  ULONG handleCount, sessionId;
  ULONG_PTR uniqueProcessKey;
  SIZE_T peakVirtualSize, virtualSize;
  ULONG pageFaultCount;
  SIZE_T peakWorkingSetSize, workingSetSize, quotaPeakPagedPoolUsage, quotaPagedPoolUsage, quotaPeakNonPagedPoolUsage,
      quotaNonPagedPoolUsage, pagefileUsage, peakPagefileUsage, privatePageCount;
  LARGE_INTEGER readOperationCount, writeOperationCount, otherOperationCount, readTransferCount, writeTransferCount, otherTransferCount;
};
static_assert(sizeof(SystemThread) == 0x50 && sizeof(SystemProcess) == 0x100, "ntdll yapıları x64 düzeninde olmalı");

/**
 * Bütün süreçlerin ve iş parçacıklarının listesi; alınamazsa boş. Tampon taramalar arasında yaşar (her saniye yeni bir
 * megabaytı sıfırlamak taramanın kendisinden pahalıydı); yalnız bekçinin tek iş parçacığı çağırır.
 */
static const std::vector<BYTE>& system_processes() {
  using Query = LONG(NTAPI*)(ULONG, PVOID, ULONG, PULONG);
  static const auto query = reinterpret_cast<Query>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQuerySystemInformation"));
  constexpr ULONG kSystemProcessInformation = 5;
  constexpr LONG kLengthMismatch = static_cast<LONG>(0xC0000004);
  static std::vector<BYTE> buffer;
  static const std::vector<BYTE> none;
  if (!query) return none;
  if (buffer.empty()) buffer.resize(1024 * 1024);
  for (int attempt = 0; attempt < 5; attempt++) {
    ULONG needed = 0;
    const LONG status = query(kSystemProcessInformation, buffer.data(), static_cast<ULONG>(buffer.size()), &needed);
    if (status >= 0) return buffer;
    if (status != kLengthMismatch) return none;
    buffer.resize((std::max)(buffer.size() * 2, size_t{needed} + 64 * 1024));
  }
  return none;
}

template <typename Visit>
static void each_process(const std::vector<BYTE>& list, Visit visit) {
  for (size_t at = 0; !list.empty() && at + sizeof(SystemProcess) <= list.size();) {
    const auto* process = reinterpret_cast<const SystemProcess*>(list.data() + at);
    if (at + sizeof(SystemProcess) + size_t{process->numberOfThreads} * sizeof(SystemThread) > list.size()) return;
    visit(*process, reinterpret_cast<const SystemThread*>(process + 1));
    if (process->nextEntryOffset == 0) return;
    at += process->nextEntryOffset;
  }
}

static DWORD id_of(HANDLE id) {
  return static_cast<DWORD>(reinterpret_cast<ULONG_PTR>(id));
}

/** Numara ve başlangıç zamanı: kapanan nesnenin numarası yeniden verilse de karışmaz. */
using GuardKey = std::pair<DWORD, LONGLONG>;

struct GuardState {
  DWORD parentId = 0;
  ULONGLONG parentStarted = 0;
  std::wstring parentImage;
  /** Korunan süreçler ve iş parçacıkları; taramada artık görünmeyen çıkarılır. */
  std::set<GuardKey> processes, threads;
  /** Üst sürecin bizden olmayan çocukları (bir kez bakılır). */
  std::set<GuardKey> others;
};

/** Bu sürecin iş parçacıklarını korur (her kip açılışta; sözde tutamakla değil, numarayla). */
static void guard_own_threads(const std::vector<BYTE>& list) {
  const DWORD self = GetCurrentProcessId();
  each_process(list, [&](const SystemProcess& process, const SystemThread* threads) {
    if (id_of(process.uniqueProcessId) != self) return;
    for (ULONG i = 0; i < process.numberOfThreads; i++) guard_thread(id_of(threads[i].uniqueThread));
  });
}

/** Her kip açılışta: bu süreç ve o anki iş parçacıkları. */
static void guard_self() {
  if (!apply_acl(GetCurrentProcess(), process_acl())) print_error("Yardımcının belleği korunamadı.");
  guard_own_threads(system_processes());
}

/** Üst sürecin çocuğu bizden mi: üst süreçten sonra başlamış, uygulamayla aynı dosyadan ya da bu yardımcıdan. */
static bool ours(const GuardState& state, const SystemProcess& process) {
  if (static_cast<ULONGLONG>(process.createTime.QuadPart) < state.parentStarted) return false;
  const HANDLE child = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, id_of(process.uniqueProcessId));
  if (!child) return false;
  const auto image = image_of(child);
  CloseHandle(child);
  return image && (same_path(*image, state.parentImage) || same_path(*image, own_path()));
}

/**
 * Korunacak süreçler: üst süreç (uygulama) ve onun bizden olan çocukları (Chromium'un alt süreçleri, yardımcılar).
 * Başka programlara dokunulmaz.
 */
static GuardSweep guard_sweep(GuardState& state) {
  GuardSweep sweep;
  const auto& list = system_processes();
  if (list.empty()) {
    sweep.failed++;
    return sweep;
  }
  std::set<GuardKey> seenProcesses, seenThreads, seenOthers;
  each_process(list, [&](const SystemProcess& process, const SystemThread* threads) {
    const DWORD id = id_of(process.uniqueProcessId);
    const GuardKey key{id, process.createTime.QuadPart};
    const bool parent = id == state.parentId;
    if (!parent && id_of(process.inheritedFromUniqueProcessId) != state.parentId) return;
    if (!parent && !state.processes.contains(key)) {
      if (state.others.contains(key)) {
        seenOthers.insert(key);
        return;
      }
      if (!ours(state, process)) {
        seenOthers.insert(key);
        return;
      }
    }
    if (!state.processes.contains(key)) {
      const Guarded result = guard_process(id);
      if (result == Guarded::failed) sweep.failed++;
      if (result == Guarded::failed || result == Guarded::gone) return;
    }
    seenProcesses.insert(key);
    sweep.processes++;
    for (ULONG i = 0; i < process.numberOfThreads; i++) {
      const GuardKey thread{id_of(threads[i].uniqueThread), threads[i].createTime.QuadPart};
      if (!state.threads.contains(thread)) {
        const Guarded result = guard_thread(thread.first);
        if (result == Guarded::now) sweep.threads++;
        if (result == Guarded::failed) sweep.failed++;
        if (result == Guarded::failed || result == Guarded::gone) continue;
      }
      seenThreads.insert(thread);
    }
  });
  state.processes = std::move(seenProcesses);
  state.threads = std::move(seenThreads);
  state.others = std::move(seenOthers);
  return sweep;
}

static std::string sweep_line(const char* word, const GuardSweep& sweep) {
  return std::string(word) + " " + std::to_string(sweep.processes) + " " + std::to_string(sweep.threads) + " " + std::to_string(sweep.failed);
}

static HANDLE guard_wake = nullptr;
static std::atomic<int> guard_requests{0};
static std::atomic<bool> guard_input_closed{false};

/** Standart girişten "tara" satırlarını okur; giriş kapanınca (uygulama kapandı) bekçiyi bitirir. */
static void read_guard_requests() {
  guard_current_thread();
  const HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
  std::string line;
  char buffer[256];
  DWORD read = 0;
  while (ReadFile(input, buffer, sizeof buffer, &read, nullptr) && read > 0) {
    for (DWORD i = 0; i < read; i++) {
      if (buffer[i] == '\n') {
        if (line == "tara" || line == "tara\r") guard_requests++;
        line.clear();
        SetEvent(guard_wake);
      } else if (line.size() < 64) {
        line.push_back(buffer[i]);
      }
    }
  }
  guard_input_closed = true;
  SetEvent(guard_wake);
}

static int memory_guard() {
  const HANDLE parentInfo = open_parent(GetCurrentProcess(), GetCurrentProcessId());
  if (!parentInfo) {
    print_error("Bellek bekçisinin üst süreci bulunamadı.");
    return 3;
  }
  const auto started = started_at(parentInfo);
  const auto image = image_of(parentInfo);
  const DWORD parentId = GetProcessId(parentInfo);
  CloseHandle(parentInfo);
  // Beklemek için ayrı tutamak (SYNCHRONIZE korunan süreçte de verilir); aynı süreç olduğu başlangıç zamanından bilinir
  const HANDLE parentWait = OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, parentId);
  if (!started || !image || !parentWait || started_at(parentWait) != started) {
    print_error("Bellek bekçisinin üst süreci açılamadı.");
    return 3;
  }
  GuardState state;
  state.parentId = parentId;
  state.parentStarted = *started;
  state.parentImage = *image;
  guard_wake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  if (!guard_wake) return 3;
  std::thread(read_guard_requests).detach();
  const ULONGLONG began = GetTickCount64();
  print(sweep_line("hazir", guard_sweep(state)));
  for (;;) {
    const HANDLE waits[] = {parentWait, guard_wake};
    const DWORD interval = GetTickCount64() - began < kGuardStartMs ? kGuardStartIntervalMs : kGuardIntervalMs;
    const DWORD result = WaitForMultipleObjects(2, waits, FALSE, interval);
    if (result == WAIT_OBJECT_0 || guard_input_closed) return 0;
    const int pending = guard_requests.exchange(0);
    const GuardSweep sweep = guard_sweep(state);
    for (int i = 0; i < pending; i++) print(sweep_line("tarandi", sweep));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Pano (inceleme bulgusu H6; desktop/src/clipboard.ts). Uygulamanın ana süreci yazar ve siler, odak istemez.
// pano-yaz [--gizli]: standart girişteki UTF-8 metni panoya yazar (komut satırı başka süreçlere görünür: metin oradan
// gelmez). Gizliyse pano geçmişine ve bulut panosuna gitmez, izleyen programlara "dışla" işareti (Microsoft'un pano
// biçimleri). Panonun sıra numarasını yazar. pano-sil <sıra>: pano hâlâ o sıradaysa (arada başka bir şey kopyalanmadıysa)
// boşaltır.

// Panonun sahibi bir pencere olmalı: sahipsiz panoda EmptyClipboard sahibi boşaltır ve SetClipboardData yazmaz
static HWND clipboard_owner() {
  return CreateWindowExW(0, L"STATIC", L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, nullptr, nullptr);
}

// Başka bir program panoyu o an açık tutuyor olabilir: kısa aralarla yeniden denenir
static bool open_clipboard(HWND owner) {
  for (int attempt = 0; attempt < 40; ++attempt) {
    if (OpenClipboard(owner)) return true;
    Sleep(25);
  }
  return false;
}

static bool set_clipboard_dword(const wchar_t* format, DWORD value) {
  const UINT id = RegisterClipboardFormatW(format);
  HGLOBAL memory = id ? GlobalAlloc(GMEM_MOVEABLE, sizeof(DWORD)) : nullptr;
  if (!memory) return false;
  *static_cast<DWORD*>(GlobalLock(memory)) = value;
  GlobalUnlock(memory);
  if (SetClipboardData(id, memory)) return true;
  GlobalFree(memory);
  return false;
}

static int clipboard_write(bool concealed) {
  std::string input;
  char chunk[4096];
  DWORD read = 0;
  while (ReadFile(GetStdHandle(STD_INPUT_HANDLE), chunk, sizeof chunk, &read, nullptr) && read > 0) {
    input.append(chunk, read);
    if (input.size() > 64 * 1024) return 2;
  }
  std::wstring text;
  if (!input.empty()) {
    const int size = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, input.data(), static_cast<int>(input.size()), nullptr, 0);
    if (size <= 0) return 2;
    text.resize(size);
    MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, input.data(), static_cast<int>(input.size()), text.data(), size);
  }
  SecureZeroMemory(input.data(), input.size());
  SecureZeroMemory(chunk, sizeof chunk);
  const HWND owner = clipboard_owner();
  if (!open_clipboard(owner)) {
    SecureZeroMemory(text.data(), text.size() * sizeof(wchar_t));
    return 3;
  }
  EmptyClipboard();
  HGLOBAL memory = GlobalAlloc(GMEM_MOVEABLE, (text.size() + 1) * sizeof(wchar_t));
  bool written = false;
  if (memory) {
    auto* target = static_cast<wchar_t*>(GlobalLock(memory));
    std::copy(text.begin(), text.end(), target);
    target[text.size()] = L'\0';
    GlobalUnlock(memory);
    written = SetClipboardData(CF_UNICODETEXT, memory) != nullptr;
    if (!written) GlobalFree(memory);
  }
  SecureZeroMemory(text.data(), text.size() * sizeof(wchar_t));
  if (written && concealed) {
    set_clipboard_dword(L"ExcludeClipboardContentFromMonitorProcessing", 0);
    set_clipboard_dword(L"CanIncludeInClipboardHistory", 0);
    set_clipboard_dword(L"CanUploadToCloudClipboard", 0);
  }
  CloseClipboard();
  if (owner) DestroyWindow(owner);
  if (!written) return 4;
  print(std::to_string(GetClipboardSequenceNumber()));
  return 0;
}

static int clipboard_clear(std::wstring_view sequence) {
  const DWORD expected = static_cast<DWORD>(std::wcstoul(std::wstring(sequence).c_str(), nullptr, 10));
  if (GetClipboardSequenceNumber() != expected) return 0;
  const HWND owner = clipboard_owner();
  if (!open_clipboard(owner)) return 3;
  // Açılırken başka biri yazmış olabilir: yeniden bakılır
  if (GetClipboardSequenceNumber() == expected) EmptyClipboard();
  CloseClipboard();
  if (owner) DestroyWindow(owner);
  return 0;
}

int wmain(int argc, wchar_t** argv) {
  // Her kip önce kendi belleğini aynı kullanıcının diğer programlarına kapatır (aşağıdaki işler anahtar ve parola taşır)
  guard_self();
  init_apartment(apartment_type::multi_threaded);
  try {
    // Uygulamanın başlattığı bekçi: uygulamanın süreçlerini ve iş parçacıklarını korur
    if (argc == 2 && std::wstring_view(argv[1]) == L"bellek-bekcisi") {
      return memory_guard();
    }
    if (argc >= 2 && argc <= 3 && std::wstring_view(argv[1]) == L"pano-yaz") {
      return clipboard_write(argc == 3 && std::wstring_view(argv[2]) == L"--gizli");
    }
    if (argc == 3 && std::wstring_view(argv[1]) == L"pano-sil") {
      return clipboard_clear(argv[2]);
    }
    if (argc == 2 && std::wstring_view(argv[1]) == L"hello-durum") {
      print(describe(UserConsentVerifier::CheckAvailabilityAsync().get()));
      return 0;
    }
    // Chrome başlatıcıdan sonra kökeni ve (Windows'ta) --parent-window'u ekler
    if (argc >= 4 && std::wstring_view(argv[1]) == L"kopru" && std::wstring_view(argv[3]).starts_with(L"chrome-extension://")) {
      return bridge(argv[2], utf8(argv[3]));
    }
    // Uygulamanın başlattığı köprü sunucusu; çıktısı ikili protokoldür, başka hiçbir şey yazılmaz
    if (argc == 3 && std::wstring_view(argv[1]) == L"kopru-sunucu") {
      return bridge_server(argv[2]);
    }
    if (argc == 4 && std::wstring_view(argv[1]) == L"hello") {
      const auto window = parse_window(argv[2]);
      if (!window) return 2;
      print(verify(*window, hstring(argv[3])));
      return 0;
    }
    if (argc == 4 && std::wstring_view(argv[1]) == L"anahtar-olustur") {
      const auto window = parse_window(argv[2]);
      if (!window) return 2;
      print(create_key(*window, argv[3]));
      return 0;
    }
    if (argc == 6 && std::wstring_view(argv[1]) == L"anahtar-ac") {
      const auto window = parse_window(argv[2]);
      if (!window) return 2;
      print(open_key(*window, argv[3], utf8(argv[4]), argv[5]));
      return 0;
    }
    if (argc == 3 && std::wstring_view(argv[1]) == L"anahtar-sil") {
      print(delete_key(argv[2]));
      return 0;
    }
    if (argc == 3 && std::wstring_view(argv[1]) == L"guvenlik-duvari") {
      print(firewall_status(argv[2]));
      return 0;
    }
    // Yazmak ve silmek yönetici ister: değilse kendini onay penceresiyle yükseltip aynı komutu çalıştırır
    if (argc == 4 && (std::wstring_view(argv[1]) == L"guvenlik-duvari-izin" || std::wstring_view(argv[1]) == L"guvenlik-duvari-sil")) {
      const auto window = parse_window(argv[2]);
      if (!window) return 2;
      const bool allow = std::wstring_view(argv[1]) == L"guvenlik-duvari-izin";
      const std::string done = allow ? "izin-verildi" : "silindi";
      if (elevated()) {
        const HRESULT hr = change_firewall(allow, argv[3]);
        print(SUCCEEDED(hr) ? done : "hata:" + hresult_text(hr));
        // Yükseltilmiş kopyanın çıktısı çağırana dönmez: sonucu çıkış koduyla verir (HRESULT)
        return SUCCEEDED(hr) ? 0 : static_cast<int>(hr);
      }
      const auto result = run_elevated(*window, std::wstring(argv[1]) + L" 0 \"" + argv[3] + L"\"");
      if (result.cancelled) {
        print("iptal");
      } else if (result.code == 0) {
        print(done);
      } else {
        char code[16];
        std::snprintf(code, sizeof code, "0x%08lx", static_cast<unsigned long>(result.code));
        const auto hr = static_cast<HRESULT>(result.code);
        print("hata:Güvenlik duvarı kuralı yazılamadı (" + std::string(code) + (FAILED(hr) ? ": " + hresult_text(hr) : std::string()) + ").");
      }
      return 0;
    }
    return 2;
  } catch (const hresult_error& error) {
    std::wstring message(error.message());
    for (auto& character : message) {
      if (character == L'\r' || character == L'\n') character = L' ';
    }
    print("hata:" + utf8(message));
    return 0;
  }
}
