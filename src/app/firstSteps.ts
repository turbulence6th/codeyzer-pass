import type { PermissionItem } from './permissions';

/**
 * Kasa boşken gösterilen ilk adımlar (5.1; 19 Aralık 2026): boş liste yerine kullanıcıya kasayı dolduracak ve işe
 * yarayacak en fazla üç iş. Kasada kayıt olunca liste kendiliğinden gider: kapatılacak, hatırlanacak bir şey yok.
 *
 *  · extension: eklenti köprüsü olan cihazda (masaüstü) bağlı tarayıcı yok: eklentiyi kurmak (23 Aralık 2026, ilk kullanım
 *    incelemesi: bilgisayara kurmanın asıl getirisi Chrome'da doldurmak, uygulama eklentiden hiç söz etmiyordu). İlk sırada.
 *  · autofill: sistemin otomatik doldurması kapalı (Ayarlar › İzinler'deki satırın aynısı, oradan açılır).
 *  · browser: kendi doldurma ayarı olan tarayıcı (Android'de Chrome) Codeyzer Pass'e sormuyor; yalnız sistemin otomatik
 *    doldurması açıkken (önce hizmet seçilir).
 *  · saves: otomatik doldurma açık ve sistem girilen parolayı kaydetmeyi öneriyor (Android): parolaları tek tek yazmak
 *    gerekmez. Düğmesi yok, yalnız bilgi.
 *  · import: Chrome'daki parolaları dosyayla taşımak (dosya seçilebilen her platformda; YEDEK_VE_KURTARMA.md 3.19). Cihaz
 *    adımından önce: boş kasada en çok işe yarayan o, kasa dolunca tek cihaz şeridi (vaultHint.ts) cihazı yine söyler.
 *  · device: kasa bu tek cihazda; ikinci cihaz eşitlemeyi de yedeği de getirir.
 *  · codes: Google Authenticator'daki doğrulama kodlarını aktarmak (her platformda var).
 */
export type FirstStep =
  | { kind: 'extension' }
  | { kind: 'autofill'; saveLogins: boolean }
  | { kind: 'browser'; browser: string; target: string }
  | { kind: 'saves' }
  | { kind: 'import' }
  | { kind: 'device' }
  | { kind: 'codes' };

export interface FirstStepsInput {
  /** Ayarlar › İzinler'in satırları (PermissionMonitor). */
  permissions: readonly PermissionItem[];
  /** Sistem girilen parolayı kaydetmeyi öneriyor mu (AutofillService.saveLogins). */
  saveLogins: boolean;
  /** Kasada bu cihazdan başka cihaz var mı. */
  paired: boolean;
  /** Dosya seçilebiliyor mu (FileService.isSupported): Chrome'un parola dosyası için. */
  canImport: boolean;
  /** Eklenti köprüsü olan cihazda bağlı tarayıcı yok (ExtensionLinkService; liste okunmadıysa false). */
  extensionMissing?: boolean;
}

export const MAX_FIRST_STEPS = 3;

export function firstSteps({ permissions, saveLogins, paired, canImport, extensionMissing }: FirstStepsInput): FirstStep[] {
  const steps: FirstStep[] = [];
  if (extensionMissing) steps.push({ kind: 'extension' });
  const autofill = permissions.find((item) => item.id === 'autofill');
  // Durumu bilinmeyen satır açık sayılmaz ama adım da gösterilmez: sorulunca netleşir
  if (autofill?.status === 'denied') steps.push({ kind: 'autofill', saveLogins });
  // Tarayıcının ayarı sistemin hizmeti açıkken anlamlıdır (5.12): önce hizmet seçilir; iki doldurma kartı birden
  // üç adımlık sınırı dolduruyor, cihaz adımı hiç çıkmıyordu (23 Aralık 2026, ilk kullanım denetimi)
  for (const item of autofill?.status === 'granted' ? permissions : []) {
    if (item.id === 'browserAutofill' && item.status === 'denied' && item.target) {
      steps.push({ kind: 'browser', browser: item.detail ?? item.target, target: item.target });
    }
  }
  if (canImport) steps.push({ kind: 'import' });
  if (!paired) steps.push({ kind: 'device' });
  steps.push({ kind: 'codes' });
  if (autofill?.status === 'granted' && saveLogins) steps.push({ kind: 'saves' });
  return steps.slice(0, MAX_FIRST_STEPS);
}

/**
 * Boş kasanın giriş metni (5.12): otomatik doldurma kapalıyken ve sistem girilen parolayı kaydetmeyi öneriyorsa (Android)
 * metin onu öne çıkarır, birincil vurgu adımın "Aç" düğmesine geçer ("Parola ekle" kalır); yoksa olağan metin.
 */
export function emptyVaultLead(steps: readonly FirstStep[]): 'autofill' | 'add' {
  return steps.some((step) => step.kind === 'autofill' && step.saveLogins) ? 'autofill' : 'add';
}
