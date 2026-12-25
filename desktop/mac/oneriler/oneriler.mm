// Mac uygulamasının otomatik doldurma işleri için yerel modül; Electron ana süreci yükler (src/main.ts). N-API ile
// derlenir (Electron sürümünden bağımsız): desktop/derleme/build.mjs.
// - Öneriler ve sağlayıcının durumu: önerileri otomatik doldurma sağlayıcısının sahibi, yani uygulamanın kendisi yazmalı;
//   uzantı ancak kullanıcı onu açınca çalışır. Parola ve doğrulama kodu anahtarı buraya hiç gelmez; sadece kayıt kimliği,
//   site ve kullanıcı adı (src/app/autofill.ts).
// - Uygulama grubunun klasörü: uzantının soketi orada (src/autofillBridge.ts). macOS 15 ve sonrası klasöre erişimi bu
//   çağrıyla verir; yolu elle kurup erişen uygulama "Veri erişimi engellendi" bildirimiyle durdurulur.
// - Sokete bağlanan sürecin imzası: sadece bizim uzantımız cevap alır.
// - Sistem kaydı: hatalar `log show --predicate 'subsystem == "com.codeyzer.pass"'` ile okunur. Site ve kullanıcı adı
//   yazılmaz; sadece sayılar ve hata kodları.
// - Güvenlik çipi (Secure Enclave): kasa anahtarlarını saran, bu Mac'ten çıkmayan anahtarlar (inceleme bulgusu H10;
//   desktop/src/mac/touchId.ts). Açık anahtar buradan Node'a yalnız Buffer olarak geçer, işi biten kopya sıfırlanır.
#define NAPI_VERSION 8
#import <AppKit/AppKit.h>
#import <AuthenticationServices/AuthenticationServices.h>
#import <Foundation/Foundation.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <Security/Security.h>
#include <node_api.h>
#include <os/log.h>
#include <string>
#include <sys/socket.h>
#include <sys/un.h>
#include <vector>

namespace {

struct Identity {
  std::string id;
  std::string user;
  std::string host;
  /** false: kayıtta parola yok, sadece doğrulama kodu önerisi yazılır. */
  bool password = true;
  /**
   * Kullanıcı adı olmayan parolalı kaydın önerideki adı (kaydın adı; src/app/autofill.ts › passwordLabel, iPhone ve Android
   * de böyle yazar): boş kullanıcı adıyla öneri yazılmıyordu, banka PIN'i gibi kayıt Mac'te önerilmiyordu (24 Aralık 2026
   * incelemesi). Seçilen öneri kaydı kimliğiyle açar, ad yalnız gösterimdir.
   */
  std::string passwordLabel;
  std::string otpLabel;
};

enum class Job { Status, Replace, RequestEnable, OpenSettings, VerifyPeer, EnclaveAvailable, EnclaveCreate, EnclaveOpen, EnclaveRemove };

/** Anahtar baytları bellekte iz bırakmasın: derleyicinin atamayacağı biçimde sıfırlanır. */
void Zero(uint8_t *bytes, size_t length) {
  volatile uint8_t *cursor = bytes;
  for (size_t index = 0; index < length; index++) cursor[index] = 0;
}

struct Work {
  explicit Work(Job job) : job(job) {}
  ~Work() {
    Zero(key.data(), key.size());
  }
  Job job;
  std::vector<Identity> identities;
  /** VerifyPeer: bağlantının karşı ucunun denetim belirteci ve beklenen imza. */
  audit_token_t token = {};
  bool hasToken = false;
  std::string requirement;
  bool result = false;
  /**
   * Güvenlik çipi: anahtarın adı (32 onaltılık karakter), sarılı anahtar ve Touch ID penceresinin metni; sonuç durumu
   * (olusturuldu, acildi, iptal, gecersiz, hata), hata ayrıntısı ve açık anahtar.
   */
  std::string name;
  std::vector<uint8_t> wrapped;
  std::string reason;
  std::string status;
  std::string detail;
  std::vector<uint8_t> key;
  napi_deferred deferred = nullptr;
  napi_async_work work = nullptr;
};

/** Sistemin cevap vermesi beklenen en uzun süreler (sn); kullanıcıya soran pencere daha uzun bekler. */
constexpr int64_t STORE_TIMEOUT = 15;
constexpr int64_t SETTINGS_TIMEOUT = 30;
constexpr int64_t USER_TIMEOUT = 300;
/** Öneri deposu meşgulse (sistemin kendi yazması sürüyor) yeniden deneme sayısı. */
constexpr int STORE_ATTEMPTS = 3;

os_log_t Log() {
  static os_log_t log = os_log_create("com.codeyzer.pass", "otomatik-doldurma");
  return log;
}

NSString *Text(const std::string &value) {
  return [NSString stringWithUTF8String:value.c_str()] ?: @"";
}

/**
 * Sistemin tamamlama bloklu çağrısını işçi iş parçacığında bekler. Süre dolarsa false: sistem hiç cevap vermezse Node'un
 * işçisi sonsuza dek tutulmaz (geç gelen cevap zararsızdır, blok kendi değişkenlerini tutar).
 */
bool Wait(int64_t seconds, void (^start)(void (^done)(bool))) {
  dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
  __block bool result = false;
  start(^(bool value) {
    result = value;
    dispatch_semaphore_signal(semaphore);
  });
  if (dispatch_semaphore_wait(semaphore, dispatch_time(DISPATCH_TIME_NOW, seconds * NSEC_PER_SEC)) != 0) {
    os_log_error(Log(), "sistem %lld sn içinde cevap vermedi", seconds);
    return false;
  }
  return result;
}

bool IsStoreBusy(NSError *error) {
  return error && [error.domain isEqualToString:ASCredentialIdentityStoreErrorDomain] && error.code == ASCredentialIdentityStoreErrorCodeStoreBusy;
}

bool Replace(const std::vector<Identity> &identities) {
  ASCredentialIdentityStore *store = [ASCredentialIdentityStore sharedStore];
  NSMutableArray<ASPasswordCredentialIdentity *> *passwords = [NSMutableArray array];
  NSMutableArray<id<ASCredentialIdentity>> *entries = [NSMutableArray array];
  for (const Identity &identity : identities) {
    ASCredentialServiceIdentifier *service = [[ASCredentialServiceIdentifier alloc] initWithIdentifier:Text(identity.host)
                                                                                                type:ASCredentialServiceIdentifierTypeDomain];
    const std::string &user = identity.user.empty() ? identity.passwordLabel : identity.user;
    if (identity.password && !user.empty()) {
      ASPasswordCredentialIdentity *entry = [[ASPasswordCredentialIdentity alloc] initWithServiceIdentifier:service
                                                                                                      user:Text(user)
                                                                                          recordIdentifier:Text(identity.id)];
      [passwords addObject:entry];
      [entries addObject:entry];
    }
    if (@available(macOS 15.0, *)) {
      if (!identity.otpLabel.empty()) {
        [entries addObject:[[ASOneTimeCodeCredentialIdentity alloc] initWithServiceIdentifier:service
                                                                                        label:Text(identity.otpLabel)
                                                                             recordIdentifier:Text(identity.id)]];
      }
    }
  }
  bool stored = false;
  for (int attempt = 1; attempt <= STORE_ATTEMPTS; attempt++) {
    __block bool busy = false;
    void (^report)(BOOL, NSError *) = ^(BOOL success, NSError *error) {
      busy = IsStoreBusy(error);
      if (success) {
        os_log(Log(), "öneriler yazıldı: %lu öneri, %lu parola", (unsigned long)entries.count, (unsigned long)passwords.count);
      } else {
        // Otomatik doldurma kapalıyken sistem kabul etmez (hata yok)
        os_log(Log(), "öneriler yazılamadı: %{public}@ %ld", error.domain ?: @"kapalı", (long)error.code);
      }
    };
    stored = Wait(STORE_TIMEOUT, ^(void (^done)(bool)) {
      if (@available(macOS 14.0, *)) {
        [store replaceCredentialIdentityEntries:entries completion:^(BOOL success, NSError *error) { report(success, error); done(success); }];
      } else {
        [store replaceCredentialIdentitiesWithIdentities:passwords completion:^(BOOL success, NSError *error) { report(success, error); done(success); }];
      }
    });
    if (stored || !busy) break;
    [NSThread sleepForTimeInterval:attempt];
  }
  return stored;
}

/**
 * Bağlantının karşı ucundaki süreç verilen imza gereksinimini karşılıyor mu. Süreç çekirdeğin denetim belirteciyle bulunur:
 * süreç numarası başka bir sürece geçse de şaşmaz.
 */
bool VerifyPeer(const Work &work) {
  if (!work.hasToken || work.requirement.empty()) return false;
  NSDictionary *attributes = @{(__bridge NSString *)kSecGuestAttributeAudit: [NSData dataWithBytes:&work.token length:sizeof(work.token)]};
  SecCodeRef code = nullptr;
  SecRequirementRef requirement = nullptr;
  OSStatus status = SecCodeCopyGuestWithAttributes(nullptr, (__bridge CFDictionaryRef)attributes, kSecCSDefaultFlags, &code);
  if (status == errSecSuccess) status = SecRequirementCreateWithString((__bridge CFStringRef)Text(work.requirement), kSecCSDefaultFlags, &requirement);
  if (status == errSecSuccess) status = SecCodeCheckValidity(code, kSecCSDefaultFlags, requirement);
  if (code) CFRelease(code);
  if (requirement) CFRelease(requirement);
  if (status != errSecSuccess) os_log_error(Log(), "otomatik doldurma soketine bağlanan süreç reddedildi: %d", (int)status);
  return status == errSecSuccess;
}

/*
 * Güvenlik çipi (Secure Enclave; inceleme bulgusu H10). Kasa anahtarlarını saran 32 baytlık anahtar, çipte oluşturulan ve
 * çipten hiç çıkmayan bir P-256 anahtarına (ECIES) sarılır. Çipteki anahtarı kullanmak her seferinde kullanıcının varlığını
 * sorar (Touch ID, Apple Watch ya da Mac'in parolası: promptTouchID'nin sorduğu); anahtar yalnız bu Mac'te ve oturum
 * açıkken kullanılır (ThisDeviceOnly). Disk kopyası, Geçiş Yardımcısı ya da yedek dosyaları taşır, çipteki anahtarı
 * taşıyamaz. Anahtar uygulamanın anahtar zincirindedir (veri koruma anahtar zinciri): uygulama kimliği yetkisi ister,
 * yetkiyi gömülü profil verir; profilsiz geliştirme sürümünde oluşturulamaz.
 */
const std::string ENCLAVE_PROBE = "deneme";

bool ValidEnclaveName(const std::string &name) {
  if (name.size() != 32) return false;
  for (char letter : name) {
    if (!((letter >= '0' && letter <= '9') || (letter >= 'a' && letter <= 'f'))) return false;
  }
  return true;
}

NSData *EnclaveTag(const std::string &name) {
  return [[@"com.codeyzer.pass.kasa." stringByAppendingString:Text(name)] dataUsingEncoding:NSUTF8StringEncoding];
}

SecKeyAlgorithm EnclaveAlgorithm() {
  return kSecKeyAlgorithmECIESEncryptionCofactorVariableIVX963SHA256AESGCM;
}

/** Hatanın alanı ve kodu (kayda ve kullanıcıya giden ayrıntı): anahtar ya da kayıt içeriği taşımaz. */
std::string ErrorDetail(CFErrorRef error) {
  if (!error) return "bilinmeyen";
  NSError *value = (__bridge NSError *)error;
  return std::string([[NSString stringWithFormat:@"%@ %ld", value.domain, (long)value.code] UTF8String] ?: "bilinmeyen");
}

/**
 * Doğrulamanın sonucu, hata değilse: kullanıcı vazgeçti ("iptal": pencere kapatıldı, İptal, sistem ya da uygulama pencereyi
 * kapattı) ya da doğrulanamadı ("basarisiz": parola ya da parmak izi tutmadı, pencere açılamadı). Arayüz vazgeçmeyi hata
 * gibi göstermez, doğrulanamamayı söyler (desktop/src/systemAuth.ts). Çipin ve anahtar zincirinin hataları "hata" kalır.
 */
const char *AuthOutcome(CFErrorRef error) {
  if (!error) return "hata";
  NSError *value = (__bridge NSError *)error;
  if ([value.domain isEqualToString:LAErrorDomain]) {
    switch (value.code) {
      case LAErrorUserCancel:
      case LAErrorUserFallback:
      case LAErrorSystemCancel:
      case LAErrorAppCancel:
        return "iptal";
      case LAErrorAuthenticationFailed:
      case LAErrorNotInteractive:
        return "basarisiz";
      default:
        return "hata";
    }
  }
  if ([value.domain isEqualToString:NSOSStatusErrorDomain]) {
    if (value.code == errSecUserCanceled) return "iptal";
    if (value.code == errSecAuthFailed || value.code == errSecInteractionNotAllowed) return "basarisiz";
    return "hata";
  }
  // CryptoTokenKit (TKErrorDomain): -4 kullanıcı vazgeçti, -5 doğrulanamadı
  if ([value.domain isEqualToString:@"CryptoTokenKit"]) {
    if (value.code == -4) return "iptal";
    if (value.code == -5) return "basarisiz";
  }
  return "hata";
}

/** Bu adın anahtarını siler; yoksa bir şey yapmaz. */
void EnclaveRemove(const std::string &name) {
  NSDictionary *query = @{
    (__bridge id)kSecClass: (__bridge id)kSecClassKey,
    (__bridge id)kSecAttrApplicationTag: EnclaveTag(name),
    (__bridge id)kSecUseDataProtectionKeychain: @YES,
  };
  OSStatus status = SecItemDelete((__bridge CFDictionaryRef)query);
  if (status != errSecSuccess && status != errSecItemNotFound) os_log_error(Log(), "güvenlik çipindeki anahtar silinemedi: %d", (int)status);
}

/** Çipte kalıcı yeni anahtar: kullanmak her seferinde kullanıcının varlığını sorar. */
SecKeyRef EnclaveKey(const std::string &name, CFErrorRef *error) {
  SecAccessControlRef access = SecAccessControlCreateWithFlags(kCFAllocatorDefault, kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                                                               kSecAccessControlPrivateKeyUsage | kSecAccessControlUserPresence, error);
  if (!access) return nullptr;
  NSDictionary *attributes = @{
    (__bridge id)kSecAttrKeyType: (__bridge id)kSecAttrKeyTypeECSECPrimeRandom,
    (__bridge id)kSecAttrKeySizeInBits: @256,
    (__bridge id)kSecAttrTokenID: (__bridge id)kSecAttrTokenIDSecureEnclave,
    (__bridge id)kSecUseDataProtectionKeychain: @YES,
    (__bridge id)kSecPrivateKeyAttrs: @{
      (__bridge id)kSecAttrIsPermanent: @YES,
      (__bridge id)kSecAttrApplicationTag: EnclaveTag(name),
      (__bridge id)kSecAttrLabel: @"Codeyzer Pass",
      (__bridge id)kSecAttrAccessControl: (__bridge id)access,
    },
  };
  SecKeyRef key = SecKeyCreateRandomKey((__bridge CFDictionaryRef)attributes, error);
  CFRelease(access);
  return key;
}

/**
 * Çip bu uygulamaya anahtar verebiliyor mu: deneme anahtarı oluşturulup silinir (kullanıcıya sorulmaz; sormak anahtarı
 * kullanırken olur). Çipi olmayan Mac'te ve uygulama kimliği yetkisi olmayan (profilsiz) uygulamada false.
 */
bool EnclaveAvailable() {
  EnclaveRemove(ENCLAVE_PROBE);
  CFErrorRef error = nullptr;
  SecKeyRef key = EnclaveKey(ENCLAVE_PROBE, &error);
  if (!key) {
    os_log(Log(), "güvenlik çipi kullanılamıyor: %{public}s", ErrorDetail(error).c_str());
    if (error) CFRelease(error);
    return false;
  }
  SecKeyRef publicKey = SecKeyCopyPublicKey(key);
  const bool supported = publicKey && SecKeyIsAlgorithmSupported(publicKey, kSecKeyOperationTypeEncrypt, EnclaveAlgorithm()) &&
                         SecKeyIsAlgorithmSupported(key, kSecKeyOperationTypeDecrypt, EnclaveAlgorithm());
  if (publicKey) CFRelease(publicKey);
  CFRelease(key);
  EnclaveRemove(ENCLAVE_PROBE);
  if (!supported) os_log_error(Log(), "güvenlik çipi şifrelemeyi desteklemiyor");
  return supported;
}

/** Yeni çip anahtarı ve ona sarılı rastgele 32 bayt (sormaz: sarmak açık anahtarla yapılır). */
void EnclaveCreate(Work &work) {
  work.status = "hata";
  if (!ValidEnclaveName(work.name)) {
    work.detail = "geçersiz ad";
    return;
  }
  EnclaveRemove(work.name);
  CFErrorRef error = nullptr;
  SecKeyRef privateKey = EnclaveKey(work.name, &error);
  if (!privateKey) {
    work.detail = ErrorDetail(error);
    if (error) CFRelease(error);
    os_log_error(Log(), "güvenlik çipinde anahtar oluşturulamadı: %{public}s", work.detail.c_str());
    return;
  }
  SecKeyRef publicKey = SecKeyCopyPublicKey(privateKey);
  CFRelease(privateKey);
  std::vector<uint8_t> key(32);
  if (!publicKey || SecRandomCopyBytes(kSecRandomDefault, key.size(), key.data()) != errSecSuccess) {
    if (publicKey) CFRelease(publicKey);
    EnclaveRemove(work.name);
    work.detail = "rastgele anahtar üretilemedi";
    return;
  }
  NSData *plain = [NSData dataWithBytesNoCopy:key.data() length:key.size() freeWhenDone:NO];
  CFDataRef wrapped = SecKeyCreateEncryptedData(publicKey, EnclaveAlgorithm(), (__bridge CFDataRef)plain, &error);
  CFRelease(publicKey);
  if (!wrapped) {
    Zero(key.data(), key.size());
    EnclaveRemove(work.name);
    work.detail = ErrorDetail(error);
    if (error) CFRelease(error);
    os_log_error(Log(), "anahtar güvenlik çipine sarılamadı: %{public}s", work.detail.c_str());
    return;
  }
  const UInt8 *bytes = CFDataGetBytePtr(wrapped);
  work.wrapped.assign(bytes, bytes + CFDataGetLength(wrapped));
  CFRelease(wrapped);
  work.key = std::move(key);
  work.status = "olusturuldu";
  os_log(Log(), "kasanın anahtarı güvenlik çipine bağlandı");
}

/**
 * Sarılı anahtarı çipteki anahtarla açar: macOS kullanıcının varlığını sorar (pencerenin metni reason). Anahtar yoksa
 * (dosyalar başka bir Mac'ten geldi) gecersiz; pencere USER_TIMEOUT içinde kapanmazsa uygulama kapatır (iptal).
 */
void EnclaveOpen(Work &work) {
  work.status = "hata";
  if (!ValidEnclaveName(work.name) || work.wrapped.empty()) {
    work.detail = "geçersiz ad";
    return;
  }
  LAContext *context = [[LAContext alloc] init];
  context.localizedReason = Text(work.reason);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, USER_TIMEOUT * NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
    [context invalidate];
  });
  // Apple'ın belgelediği arama: etiket, anahtar türü ve sınıfı (çipteki anahtarın yalnız özel anahtarı kayıtlıdır)
  NSDictionary *query = @{
    (__bridge id)kSecClass: (__bridge id)kSecClassKey,
    (__bridge id)kSecAttrKeyType: (__bridge id)kSecAttrKeyTypeECSECPrimeRandom,
    (__bridge id)kSecAttrKeyClass: (__bridge id)kSecAttrKeyClassPrivate,
    (__bridge id)kSecAttrApplicationTag: EnclaveTag(work.name),
    (__bridge id)kSecUseDataProtectionKeychain: @YES,
    (__bridge id)kSecUseAuthenticationContext: context,
    (__bridge id)kSecReturnRef: @YES,
  };
  CFTypeRef item = nullptr;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &item);
  if (status == errSecItemNotFound) {
    work.status = "gecersiz";
    os_log_error(Log(), "kasanın anahtarı güvenlik çipinde yok");
    return;
  }
  if (status != errSecSuccess || !item) {
    if (item) CFRelease(item);
    work.detail = "OSStatus " + std::to_string((int)status);
    os_log_error(Log(), "güvenlik çipindeki anahtar bulunamadı: %d", (int)status);
    return;
  }
  NSData *sealed = [NSData dataWithBytes:work.wrapped.data() length:work.wrapped.size()];
  CFErrorRef error = nullptr;
  CFDataRef plain = SecKeyCreateDecryptedData((SecKeyRef)item, EnclaveAlgorithm(), (__bridge CFDataRef)sealed, &error);
  CFRelease(item);
  [context invalidate];
  if (!plain) {
    work.status = AuthOutcome(error);
    work.detail = ErrorDetail(error);
    if (error) CFRelease(error);
    os_log(Log(), "kasanın anahtarı açılmadı: %{public}s", work.detail.c_str());
    return;
  }
  const UInt8 *bytes = CFDataGetBytePtr(plain);
  const CFIndex length = CFDataGetLength(plain);
  work.key.assign(bytes, bytes + length);
  // CFData'nın kendi kopyası da sıfırlanır (bırakılmadan önce, bellekte kalmasın)
  Zero(const_cast<UInt8 *>(bytes), static_cast<size_t>(length));
  CFRelease(plain);
  work.status = "acildi";
}

void Execute(napi_env, void *data) {
  Work *work = static_cast<Work *>(data);
  switch (work->job) {
    case Job::Status: {
      work->result = Wait(STORE_TIMEOUT, ^(void (^done)(bool)) {
        [[ASCredentialIdentityStore sharedStore] getCredentialIdentityStoreStateWithCompletion:^(ASCredentialIdentityStoreState *state) {
          done(state.enabled);
        }];
      });
      break;
    }
    case Job::Replace:
      work->result = Replace(work->identities);
      break;
    case Job::RequestEnable: {
      // macOS 15: sistem penceresiyle tek dokunuşta açtırır; pencere ana iş parçacığından istenir
      if (@available(macOS 15.0, *)) {
        work->result = Wait(USER_TIMEOUT, ^(void (^done)(bool)) {
          dispatch_async(dispatch_get_main_queue(), ^{
            [ASSettingsHelper requestToTurnOnCredentialProviderExtensionWithCompletionHandler:^(BOOL enabled) { done(enabled); }];
          });
        });
      }
      break;
    }
    case Job::OpenSettings: {
      if (@available(macOS 14.0, *)) {
        work->result = Wait(SETTINGS_TIMEOUT, ^(void (^done)(bool)) {
          dispatch_async(dispatch_get_main_queue(), ^{
            [ASSettingsHelper openCredentialProviderAppSettingsWithCompletionHandler:^(NSError *error) { done(error == nil); }];
          });
        });
      }
      break;
    }
    case Job::VerifyPeer:
      work->result = VerifyPeer(*work);
      break;
    case Job::EnclaveAvailable:
      work->result = EnclaveAvailable();
      break;
    case Job::EnclaveCreate:
      EnclaveCreate(*work);
      break;
    case Job::EnclaveOpen:
      EnclaveOpen(*work);
      break;
    case Job::EnclaveRemove:
      if (ValidEnclaveName(work->name)) EnclaveRemove(work->name);
      work->result = true;
      break;
  }
}

void SetString(napi_env env, napi_value object, const char *key, const std::string &text) {
  napi_value value;
  napi_create_string_utf8(env, text.c_str(), text.size(), &value);
  napi_set_named_property(env, object, key, value);
}

void SetBuffer(napi_env env, napi_value object, const char *key, const std::vector<uint8_t> &bytes) {
  napi_value value;
  void *copy = nullptr;
  napi_create_buffer_copy(env, bytes.size(), bytes.data(), &copy, &value);
  napi_set_named_property(env, object, key, value);
}

/** Güvenlik çipinin oluşturma ve açma işleri { status, detail?, key?, wrapped? } döner; diğerleri true/false. */
void Complete(napi_env env, napi_status, void *data) {
  Work *work = static_cast<Work *>(data);
  napi_value value;
  if (work->job == Job::EnclaveCreate || work->job == Job::EnclaveOpen) {
    napi_create_object(env, &value);
    SetString(env, value, "status", work->status);
    if (!work->detail.empty()) SetString(env, value, "detail", work->detail);
    if (!work->key.empty()) SetBuffer(env, value, "key", work->key);
    if (work->job == Job::EnclaveCreate && !work->wrapped.empty()) SetBuffer(env, value, "wrapped", work->wrapped);
  } else {
    napi_get_boolean(env, work->result, &value);
  }
  napi_resolve_deferred(env, work->deferred, value);
  napi_delete_async_work(env, work->work);
  delete work;
}

/** İş, Node'un işçi iş parçacığında yapılır; sonuç (true/false) söz olarak döner. */
napi_value Start(napi_env env, Work *work, const char *name) {
  napi_value promise;
  napi_value resource;
  napi_create_promise(env, &work->deferred, &promise);
  napi_create_string_utf8(env, name, NAPI_AUTO_LENGTH, &resource);
  napi_create_async_work(env, nullptr, resource, Execute, Complete, work, &work->work);
  napi_queue_async_work(env, work->work);
  return promise;
}

std::string StringValue(napi_env env, napi_value value) {
  napi_valuetype type;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_string) return "";
  size_t length = 0;
  napi_get_value_string_utf8(env, value, nullptr, 0, &length);
  std::vector<char> buffer(length + 1);
  napi_get_value_string_utf8(env, value, buffer.data(), buffer.size(), &length);
  return std::string(buffer.data(), length);
}

std::string StringProperty(napi_env env, napi_value object, const char *key) {
  napi_value value;
  if (napi_get_named_property(env, object, key, &value) != napi_ok) return "";
  return StringValue(env, value);
}

/** İlk count bağımsız değişken; eksikler undefined. */
std::vector<napi_value> Arguments(napi_env env, napi_callback_info info, size_t count) {
  std::vector<napi_value> argv(count);
  size_t argc = count;
  napi_get_cb_info(env, info, &argc, argv.data(), nullptr, nullptr);
  for (size_t index = argc; index < count; index++) napi_get_undefined(env, &argv[index]);
  return argv;
}

napi_value Status(napi_env env, napi_callback_info) {
  return Start(env, new Work(Job::Status), "codeyzer-oneriler-durum");
}

/** identities: [{ id, user, host, password?: false, passwordLabel?, otpLabel? }] (src/services/autofill/AutofillService.ts). */
napi_value ReplaceIdentities(napi_env env, napi_callback_info info) {
  napi_value list = Arguments(env, info, 1)[0];
  Work *work = new Work(Job::Replace);
  bool isArray = false;
  if (napi_is_array(env, list, &isArray) == napi_ok && isArray) {
    uint32_t length = 0;
    napi_get_array_length(env, list, &length);
    for (uint32_t index = 0; index < length; index++) {
      napi_value item;
      if (napi_get_element(env, list, index, &item) != napi_ok) continue;
      Identity identity;
      identity.id = StringProperty(env, item, "id");
      identity.user = StringProperty(env, item, "user");
      identity.host = StringProperty(env, item, "host");
      identity.passwordLabel = StringProperty(env, item, "passwordLabel");
      identity.otpLabel = StringProperty(env, item, "otpLabel");
      napi_value password;
      napi_valuetype type;
      if (napi_get_named_property(env, item, "password", &password) == napi_ok && napi_typeof(env, password, &type) == napi_ok &&
          type == napi_boolean) {
        bool value = true;
        napi_get_value_bool(env, password, &value);
        identity.password = value;
      }
      if (!identity.id.empty() && !identity.host.empty()) work->identities.push_back(identity);
    }
  }
  return Start(env, work, "codeyzer-oneriler-yaz");
}

napi_value RequestEnable(napi_env env, napi_callback_info) {
  return Start(env, new Work(Job::RequestEnable), "codeyzer-oneriler-actir");
}

napi_value OpenSettings(napi_env env, napi_callback_info) {
  return Start(env, new Work(Job::OpenSettings), "codeyzer-oneriler-ayarlar");
}

/** groupContainer(id): uygulama grubunun klasörü ya da null. Klasör yoksa sistem açar. */
napi_value GroupContainer(napi_env env, napi_callback_info info) {
  std::string id = StringValue(env, Arguments(env, info, 1)[0]);
  NSURL *url = id.empty() ? nil : [[NSFileManager defaultManager] containerURLForSecurityApplicationGroupIdentifier:Text(id)];
  napi_value result;
  if (!url) {
    os_log_error(Log(), "uygulama grubunun klasörü alınamadı: %{public}s", id.c_str());
    napi_get_null(env, &result);
  } else {
    napi_create_string_utf8(env, url.fileSystemRepresentation, NAPI_AUTO_LENGTH, &result);
  }
  return result;
}

/**
 * verifyPeer(fd, requirement): Promise<boolean>. Belirteç hemen, çağrının içinde alınır: bağlantı kapanıp numara başka bir
 * sokete geçmeden. İmza denetimi diske bakabileceği için işçi iş parçacığında yapılır.
 */
napi_value VerifyPeerCall(napi_env env, napi_callback_info info) {
  std::vector<napi_value> argv = Arguments(env, info, 2);
  Work *work = new Work(Job::VerifyPeer);
  int32_t fd = -1;
  if (napi_get_value_int32(env, argv[0], &fd) != napi_ok) fd = -1;
  work->requirement = StringValue(env, argv[1]);
  socklen_t length = sizeof(work->token);
  work->hasToken = fd >= 0 && getsockopt(fd, SOL_LOCAL, LOCAL_PEERTOKEN, &work->token, &length) == 0 && length == sizeof(work->token);
  return Start(env, work, "codeyzer-doldurma-dogrula");
}

/** log(message): sistem kaydına (herkese açık alan olarak) yazar; içinde site ya da kullanıcı adı olmamalı. */
napi_value LogMessage(napi_env env, napi_callback_info info) {
  std::string message = StringValue(env, Arguments(env, info, 1)[0]);
  os_log(Log(), "%{public}s", message.c_str());
  return nullptr;
}

/**
 * writeSecret(text, concealed): panoya yazar (inceleme bulgusu H6; desktop/src/clipboard.ts). Gizli metin (parola, kod)
 * yalnız bu Mac'in panosunda kalır (Evrensel Pano'yla iPhone'a, iPad'e geçmez: NSPasteboardContentsCurrentHostOnly) ve pano
 * yöneticilerine gizli ve geçici işaretlenir (nspasteboard.org: org.nspasteboard.ConcealedType, TransientType). Panonun
 * değişiklik sayacını döner: silmeden önce pano hâlâ bizim yazdığımızı taşıyor mu ondan anlaşılır. Ana süreçte çağrılır.
 */
napi_value WriteSecret(napi_env env, napi_callback_info info) {
  std::vector<napi_value> argv = Arguments(env, info, 2);
  NSString *text = [NSString stringWithUTF8String:StringValue(env, argv[0]).c_str()] ?: @"";
  bool concealed = false;
  napi_get_value_bool(env, argv[1], &concealed);
  NSPasteboard *pasteboard = NSPasteboard.generalPasteboard;
  if (concealed) {
    [pasteboard prepareForNewContentsWithOptions:NSPasteboardContentsCurrentHostOnly];
  } else {
    [pasteboard clearContents];
  }
  [pasteboard setString:text forType:NSPasteboardTypeString];
  if (concealed) {
    [pasteboard setData:[NSData data] forType:@"org.nspasteboard.ConcealedType"];
    [pasteboard setData:[NSData data] forType:@"org.nspasteboard.TransientType"];
  }
  napi_value count;
  napi_create_double(env, static_cast<double>(pasteboard.changeCount), &count);
  return count;
}

/** clearIfUnchanged(changeCount): pano hâlâ bizim yazdığımızı taşıyorsa (sayaç aynı) boşaltır; boşalttıysa true. */
napi_value ClearIfUnchanged(napi_env env, napi_callback_info info) {
  std::vector<napi_value> argv = Arguments(env, info, 1);
  double expected = -1;
  napi_get_value_double(env, argv[0], &expected);
  NSPasteboard *pasteboard = NSPasteboard.generalPasteboard;
  const bool cleared = static_cast<double>(pasteboard.changeCount) == expected;
  if (cleared) [pasteboard clearContents];
  napi_value result;
  napi_get_boolean(env, cleared, &result);
  return result;
}

/**
 * excludeFromBackup(path): klasör Time Machine yedeğine girmez (inceleme bulgusu H10; desktop/src/secrets.ts). İşaret
 * (NSURLIsExcludedFromBackupKey) klasörün kendisindedir, taşınınca da kalır; yönetici izni istemez. Başardıysa true.
 */
napi_value ExcludeFromBackup(napi_env env, napi_callback_info info) {
  std::string path = StringValue(env, Arguments(env, info, 1)[0]);
  NSError *error = nil;
  bool excluded = false;
  if (!path.empty()) {
    NSURL *url = [NSURL fileURLWithPath:Text(path) isDirectory:YES];
    excluded = [url setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:&error];
  }
  if (!excluded) os_log_error(Log(), "klasör yedekten dışlanamadı: %{public}@", error.localizedDescription ?: @"yol yok");
  napi_value result;
  napi_get_boolean(env, excluded, &result);
  return result;
}

/** enclaveAvailable(): Promise<boolean>. Deneme anahtarı oluşturulup silinir; kullanıcıya sorulmaz. */
napi_value EnclaveAvailableCall(napi_env env, napi_callback_info) {
  return Start(env, new Work(Job::EnclaveAvailable), "codeyzer-cip-durum");
}

/** enclaveCreate(name): Promise<{ status, detail?, key?, wrapped? }>. */
napi_value EnclaveCreateCall(napi_env env, napi_callback_info info) {
  Work *work = new Work(Job::EnclaveCreate);
  work->name = StringValue(env, Arguments(env, info, 1)[0]);
  return Start(env, work, "codeyzer-cip-olustur");
}

/** enclaveOpen(name, wrapped: Buffer, reason): Promise<{ status, detail?, key? }>. reason: Touch ID penceresinin metni. */
napi_value EnclaveOpenCall(napi_env env, napi_callback_info info) {
  std::vector<napi_value> argv = Arguments(env, info, 3);
  Work *work = new Work(Job::EnclaveOpen);
  work->name = StringValue(env, argv[0]);
  bool isBuffer = false;
  if (napi_is_buffer(env, argv[1], &isBuffer) == napi_ok && isBuffer) {
    void *data = nullptr;
    size_t length = 0;
    if (napi_get_buffer_info(env, argv[1], &data, &length) == napi_ok && data) {
      work->wrapped.assign(static_cast<uint8_t *>(data), static_cast<uint8_t *>(data) + length);
    }
  }
  work->reason = StringValue(env, argv[2]);
  return Start(env, work, "codeyzer-cip-ac");
}

/** enclaveRemove(name): Promise<boolean>. Anahtar yoksa da true. */
napi_value EnclaveRemoveCall(napi_env env, napi_callback_info info) {
  Work *work = new Work(Job::EnclaveRemove);
  work->name = StringValue(env, Arguments(env, info, 1)[0]);
  return Start(env, work, "codeyzer-cip-sil");
}

}  // namespace

NAPI_MODULE_INIT() {
  napi_property_descriptor properties[] = {
      {"status", nullptr, Status, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"replace", nullptr, ReplaceIdentities, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"requestEnable", nullptr, RequestEnable, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"openSettings", nullptr, OpenSettings, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"groupContainer", nullptr, GroupContainer, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"verifyPeer", nullptr, VerifyPeerCall, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"log", nullptr, LogMessage, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"writeSecret", nullptr, WriteSecret, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"clearIfUnchanged", nullptr, ClearIfUnchanged, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"excludeFromBackup", nullptr, ExcludeFromBackup, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"enclaveAvailable", nullptr, EnclaveAvailableCall, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"enclaveCreate", nullptr, EnclaveCreateCall, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"enclaveOpen", nullptr, EnclaveOpenCall, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"enclaveRemove", nullptr, EnclaveRemoveCall, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties);
  return exports;
}
