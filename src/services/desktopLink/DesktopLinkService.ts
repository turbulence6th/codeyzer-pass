import { UserError, UserErrorOptions } from '../../core/errors';
import type { MsgId } from '../../i18n';
import type { UnlockMethod } from '../secretStore/SecretStore';
import type { CapturedCredentials, EditableRecord, ExtensionErrorCode, PasswordUpdate, SaveDecision, UndoOutcome } from './protocol';

/**
 * Masaüstünün cevapladığı hata; code eklentinin ayrıca ele aldıkları (eşleştirilmemiş, reddedildi, geçersiz istek). İletiyi
 * masaüstü kullanıcı için yazar (teknik hatayı kendi tarafında genel iletiye çevirir): eklenti olduğu gibi gösterir.
 */
export class LinkError extends UserError {
  constructor(key: MsgId, readonly code?: ExtensionErrorCode, options?: UserErrorOptions) {
    super(key, options);
  }
}

/** Masaüstündeki kasada bir sitenin hesabı (parola içermez). */
export interface SiteAccount {
  id: string;
  title: string;
  username: string;
  /** Hesapta doğrulama kodu (iki adımlı doğrulama) var. */
  otp?: boolean;
  /** Sitenin simgesi (Mac'in simge önbelleğinden, 180 px, zemini içinde). */
  icon?: string;
  /**
   * Sayfa şifrelenmemiş bağlantı (http) kullanıyor, hesap güvenli bağlantılı sitede kaydedilmiş (sadece sayfanın
   * hesaplarında): parola ancak kullanıcı ayrıca onaylarsa doldurulur, liste kendiliğinden açılmaz, çok adımlı girişin
   * parola adımı kendiliğinden yazılmaz.
   */
  unsecured?: boolean;
  /**
   * Hesap sayfanın sitesine bağlı bir sitede kayıtlı (CHROME_EKLENTISI.md 6.15): kaydın kendi sitesi (steampowered.com gibi).
   * Listede hesabın yanında gösterilir; simgesi de o sitenin.
   */
  linkedSite?: string;
}

/** Hesabın o anki doğrulama kodu. */
export interface OneTimeCode {
  code: string;
  /** Kodun süresinin dolduğu an (ms). */
  expiresAt: number;
  /** Kodun geçerli olduğu süre (saniye). */
  period: number;
}

export interface DesktopStatus {
  /** Masaüstü uygulaması çalışıyor ve köprü kurulu. */
  connected: boolean;
  /** Bu tarayıcı Mac'te onaylanmış. */
  paired: boolean;
  unlocked: boolean;
  deviceName?: string;
  /** Kilidi açmak için Mac'te sorulacak doğrulama. */
  unlockMethod?: UnlockMethod;
  /** Masaüstünde henüz kasa yok (kurulum ekranında): kilit açılamaz, önce kasa kurulur. Önceki uygulama göndermez. */
  noVault?: boolean;
}

/**
 * Chrome eklentisinin masaüstü uygulamasıyla konuştuğu kanal. Eklenti hiçbir parola saklamaz:
 * hesapları ve parolayı o an masaüstündeki açık kasadan ister, değişiklikleri oraya yazar.
 */
export interface DesktopLinkService {
  status(): Promise<DesktopStatus>;
  /** Mac'te iki tarafta da görünen eşleştirme kodu. */
  pairingCode(): Promise<string>;
  /** Kullanıcı Mac'te onaylayana kadar bekler; reddedilirse hata verir. */
  pair(): Promise<void>;
  /** Kasa kilitliyse Mac'te Touch ID sorulur. */
  unlock(): Promise<void>;
  /**
   * Sitenin hesapları, simgeleriyle. icons: false: simgeler hiç istenmez (alan içi özet, doldurma ve kaydetme kararı
   * simgeye bakmaz; inceleme bulgusu C11).
   */
  siteAccounts(url: string, options?: { icons?: boolean }): Promise<SiteAccount[]>;
  search(query: string): Promise<SiteAccount[]>;
  credential(accountId: string): Promise<{ username: string; password: string }>;
  /** O anki doğrulama kodu; anahtar masaüstündeki kasada kalır. */
  oneTimeCode(accountId: string): Promise<OneTimeCode>;
  /** Düzenlemek için kaydın tamamı (parola dahil). */
  record(accountId: string): Promise<EditableRecord>;
  /** Yeni kayıt ekler veya accountId verilirse günceller; kaydın kimliğini döner. */
  save(record: EditableRecord, accountId?: string): Promise<string>;
  remove(accountId: string): Promise<void>;
  lock(): Promise<void>;
  /**
   * Hesabın parolasını ya da doğrulama kodunu masaüstü panoya yazar (inceleme bulgusu H6): eklentiye gelmez, masaüstü
   * gizli işaretler ve siler. false: masaüstü bu isteği bilmiyor (önceki sürüm), eklenti kendisi kopyalamalı.
   */
  copy(accountId: string, field: 'parola' | 'kod'): Promise<boolean>;
  /** Masaüstü yeni bir parola üretip panoya yazar; false: masaüstü bilmiyor, eklenti kendisi üretip kopyalamalı. */
  generateAndCopy(): Promise<boolean>;
  /**
   * Kaydetme önerisinin kararı masaüstünde (inceleme bulgusu H16): kasadaki parolalar eklentiye gelmez, otomatik kilit
   * ertelenmez. undefined: masaüstü bu isteği bilmiyor (önceki sürüm).
   */
  saveDecision(login: CapturedCredentials): Promise<SaveDecision | undefined>;
  /** Önerideki "Güncelle": masaüstü kararı yeniden verip yalnız parolayı değiştirir; birkaç dakika geri alınabilir. */
  updatePassword(accountId: string, login: CapturedCredentials): Promise<PasswordUpdate>;
  /** Kaydın son güncellemesini geri alır; undefined: masaüstü bu isteği bilmiyor (önceki sürüm). */
  undoUpdate(accountId: string): Promise<UndoOutcome | undefined>;
}
