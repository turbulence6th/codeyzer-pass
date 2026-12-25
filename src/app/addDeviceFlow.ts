/**
 * "Yeni cihaz ekle" ekranı önce hangi cihazın eklendiğini sorar (ARAYUZ_KURALLARI.md 5.13 › Hangi cihaz; 23 Aralık 2026,
 * ilk kullanım incelemesinin Ö3'ü): telefondan bilgisayar eklemenin yolu QR'ın altında kalıyordu. Seçim yalnız gösterilecek
 * akışı belirler; eşleşme aynı VaultApp çağrılarıyla yürür (QR gösteren startInvite, bilgisayarın kodunu okuyan
 * addDeviceFromCode).
 *
 * Güven QR'dan gelir (AGENTS.md 1.5): yeni telefon ya da tablet bu cihazın QR'ını okur; yeni bilgisayar QR gösterir, kasası
 * açık cihaz onu okur. Bilgisayar QR okumaz: QR okuyamayan bu cihaz yeni bilgisayarı ekleyemez, iki bilgisayar telefonsuz
 * eşleşmez. Karar platformun adına değil yeteneğe bağlıdır (QR okuyabilir mi, QrScannerService.isSupported).
 *
 * Saf; testi src/__tests__/app/addDeviceFlow.test.ts.
 */

/** Kullanıcının seçtiği, eklenecek cihazın türü. */
export type NewDeviceKind = 'computer' | 'mobile';

export type AddDeviceFlow =
  /** Bu cihaz QR gösterir, yeni telefon ya da tablet okur (davet seçimle açılır: kodun süresi boşa gitmesin). */
  | { kind: 'showQr' }
  /** Yeni bilgisayar QR gösterir, bu cihaz okur: numaralı adımlar ve okutma düğmesi. Kimliği okutunca sorulur. */
  | { kind: 'scanComputer' }
  /**
   * Bu cihaz QR okuyamaz: yeni bilgisayar kasaya ekli bir telefondan eklenir. addPhoneFirst: kasada QR okuyabilecek
   * başka cihaz (telefon ya da tablet) yok, önce o eklenir.
   */
  | { kind: 'phoneNeeded'; addPhoneFirst: boolean };

export interface AddDeviceFlowInput {
  choice: NewDeviceKind;
  /** Bu cihaz QR okuyabilir mi (kamerası ya da sistemin QR okuyucusu var mı). */
  canScan: boolean;
  /** Kasada bu cihazdan başka bir telefon ya da tablet var mı (duyurduğu türe göre). */
  hasMobilePeer: boolean;
}

export function addDeviceFlow({ choice, canScan, hasMobilePeer }: AddDeviceFlowInput): AddDeviceFlow {
  if (choice === 'mobile') return { kind: 'showQr' };
  if (canScan) return { kind: 'scanComputer' };
  return { kind: 'phoneNeeded', addPhoneFirst: !hasMobilePeer };
}

/** Akış bu cihazın QR'ını gösteriyor mu: davet (ve kimlik sorusu, kodun süresi) yalnız o zaman açılır. */
export const showsInviteQr = (flow: AddDeviceFlow | undefined): boolean => flow?.kind === 'showQr';
