/**
 * Eklentinin kapatabildiği tarayıcı özellikleri; açıkken Codeyzer Pass'in alan içi listesi ve kaydetme önerisiyle üst
 * üste çıkarlar. parolalar: tarayıcının parola yöneticisi (kaydetme sorusu, güçlü parola önerisi; önceden kaydedilmiş
 * parolaları önermeye devam eder). form-gecmisi: kutulara daha önce yazılanların önerilmesi (kullanıcı adı kutusunda
 * e-postalar); Chrome'da adres doldurmayla tek ayardır, kapatınca adres ve telefon da doldurulmaz.
 */
export type BrowserFeature = 'parolalar' | 'form-gecmisi';

/** bilinmiyor: izin verilmedi, ayar okunamaz. kilitli: açık ve başka bir eklenti ya da kuruluş ilkesi denetliyor. */
export type BrowserFeatureState = 'bilinmiyor' | 'acik' | 'kapali' | 'kilitli';

export interface BrowserAutofillSettingsStatus {
  features: Record<BrowserFeature, BrowserFeatureState>;
  /** Parola yöneticisi kartı kapatıldı ("Şimdi değil", "Tamam"): bir daha gösterilmez, ayar Ayarlar'da kalır. */
  dismissed: boolean;
}

/** Tarayıcının kendi doldurma özellikleri (Chrome: isteğe bağlı `privacy` izni, kullanıcı anahtarla verir). */
export interface BrowserAutofillSettingsService {
  /** Bu platformda yoksa (eklenti dışı) null. */
  status(): Promise<BrowserAutofillSettingsStatus | null>;
  /** İzni ister ve özelliği kapatır. Kullanıcının dokunuşunda, öncesinde bir şey beklemeden çağrılmalı. */
  turnOff(feature: BrowserFeature): Promise<BrowserFeatureState>;
  /** Açar: ayarı tarayıcıya geri bırakır, tarayıcının kendi ayarı da kapalıysa açık yazar. */
  turnOn(feature: BrowserFeature): Promise<BrowserFeatureState>;
  dismiss(): Promise<void>;
  /** Tarayıcının kayıtlı parolalar sayfası. */
  openSaved(): Promise<void>;
}
