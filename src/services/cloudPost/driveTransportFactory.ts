import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { UserError } from '../../core/errors';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { DRIVE_CONNECT_FAILED, driveAccountError } from './CloudPostService';
import type { DriveRequest, DriveResponse, DriveTransport } from './DriveCloudPostService';
import { isMsgId } from '../../i18n';

/** expiresAt: belirtecin bitişi (ms); iPhone bildirir (belirteç uzantıyla ortak, yeni olmayabilir), Android bildirmez. */
interface PluginToken {
  token: string;
  expiresAt?: number;
}

interface GoogleDrivePlugin {
  /** Android: Google Play hizmetleri var mı (yoksa Google'ın girişi çalışmaz); iPhone her zaman. */
  available?(): Promise<{ available: boolean }>;
  connect(): Promise<PluginToken>;
  /** stale: reddedilen belirteç, yerel katmanın önbelleğinden (Play hizmetleri, Anahtar Zinciri) silinir. */
  token(options: { stale?: string }): Promise<PluginToken>;
  disconnect(options: { token?: string }): Promise<void>;
}

const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
/** Google'ın erişim belirteci bir saat geçerlidir; süresi dolmadan yenisi istenir. */
const TOKEN_TTL_MS = 45 * 60_000;
/**
 * Drive isteğinin bağlantı ve okuma süresi (inceleme bulgusu S14): Capacitor süre verilmezse sonsuza kadar bekler; Wi-Fi'dan
 * mobil veriye geçerken takılan tek istek o bulutun gönderimini ve alımını durdururdu. Okuma süresi iki veri arasındaki
 * beklemedir, akan büyük indirmeyi kesmez. Masaüstünde ana süreç de süre verir (desktop/src/googleDrive.ts).
 */
const REQUEST_TIMEOUT_MS = 30_000;
/** Bitişi bildirilen belirtecin son yarım dakikası kullanılmaz (yerel katman son dakikadakini zaten yeniler). */
const TOKEN_MARGIN_MS = 30_000;

/**
 * Android ve iPhone: giriş ve belirteçler yerel eklentide (Android: Google Play hizmetleri, android/.../plugins/
 * GoogleDrivePlugin.kt; iPhone: Apple'ın sistem giriş penceresi, ios/App/App/Plugins/GoogleDrivePlugin.swift), HTTP
 * Capacitor'ın yerel HTTP'si.
 */
export class NativeDriveTransport implements DriveTransport {
  private cached?: { token: string; until: number };

  constructor(private readonly plugin: GoogleDrivePlugin = registerPlugin<GoogleDrivePlugin>('GoogleDrive')) {}

  isSupported(): boolean {
    return true;
  }

  /** Yerel katman bilmiyorsa ya da sorulamazsa kullanılabilir sayılır: ayar görünür, bağlanırken hata kendisi söylenir. */
  async isAvailable(): Promise<boolean> {
    const result = await this.plugin.available?.().catch(() => undefined);
    return result?.available ?? true;
  }

  /** İzni vermeyen (pencereyi kapatan) kullanıcıya yerel katmanın iletisi ('iptal'); diğer hatada genel ileti. */
  async connect(): Promise<void> {
    let token: PluginToken;
    try {
      token = await this.plugin.connect();
    } catch (error) {
      const failure = error as { code?: unknown; message?: unknown } | null;
      // Yerel katmanın iletisi (iOS, Android) kataloğun anahtarıdır: o anki dilde gösterilir
      if (failure?.code === 'iptal' && isMsgId(failure.message)) throw new UserError(failure.message, { cause: error });
      throw new UserError(DRIVE_CONNECT_FAILED, { cause: error });
    }
    this.remember(token);
  }

  /**
   * Yerel katman bağlı olmayan hesabı (belirteç yok, izin kaldırıldı) 'drive-hesap' koduyla reddeder. Geçici hata (ağ yok,
   * zaman aşımı) kodsuzdur ve olduğu gibi geçer: bağlantı koptu sayılmaz, sonraki denemede belirteç gelir (inceleme bulgusu
   * E11; önceden her ret 'drive-hesap' sayılıyordu).
   */
  async token(refresh = false): Promise<string> {
    if (!refresh && this.cached && Date.now() < this.cached.until) return this.cached.token;
    const stale = refresh ? this.cached?.token : undefined;
    this.cached = undefined;
    try {
      return this.remember(await this.plugin.token({ stale }));
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'drive-hesap') throw driveAccountError(undefined, { cause: error });
      throw error;
    }
  }

  /** Belirteç 45 dakika, bitişi bildirildiyse ondan önceye kadar kullanılır. */
  private remember({ token, expiresAt }: PluginToken): string {
    const until = Date.now() + TOKEN_TTL_MS;
    this.cached = { token, until: expiresAt === undefined ? until : Math.min(until, expiresAt - TOKEN_MARGIN_MS) };
    return token;
  }

  async disconnect(): Promise<void> {
    const token = this.cached?.token ?? (await this.plugin.token({}).then((result) => result.token, () => undefined));
    this.cached = undefined;
    // İzin Google'da geri alınır; yerel katmandaki belirteç de silinir
    if (token) await this.request({ method: 'POST', url: `${REVOKE_URL}?token=${encodeURIComponent(token)}` }).catch(() => undefined);
    await this.plugin.disconnect({ token });
  }

  async request(request: DriveRequest): Promise<DriveResponse> {
    const response = await CapacitorHttp.request({
      method: request.method,
      url: request.url,
      headers: request.headers ?? {},
      data: request.body,
      responseType: 'text',
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
    });
    // JSON cevabı yerel katman nesneye çevirmiş olabilir
    return { status: response.status, body: typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? '') };
  }
}

/** Masaüstü: Google girişi ve belirteçler ana süreçte (desktop/src/googleDrive.ts); HTTP de oradan gider. */
class DesktopDriveTransport implements DriveTransport {
  isSupported(): boolean {
    return getDesktopBridge().drive.supported;
  }

  async isAvailable(): Promise<boolean> {
    return this.isSupported();
  }

  connect(): Promise<void> {
    return getDesktopBridge().drive.connect();
  }

  disconnect(): Promise<void> {
    return getDesktopBridge().drive.disconnect();
  }

  token(refresh = false): Promise<string> {
    return getDesktopBridge().drive.token(refresh);
  }

  request(request: DriveRequest): Promise<DriveResponse> {
    return getDesktopBridge().drive.request(request);
  }
}

export class NoDriveTransport implements DriveTransport {
  isSupported(): boolean {
    return false;
  }

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async connect(): Promise<void> {
    throw new UserError('Bu cihazda Google Drive ile eşitleme yok.');
  }

  async disconnect(): Promise<void> {}

  async token(): Promise<string> {
    throw driveAccountError();
  }

  async request(): Promise<DriveResponse> {
    throw driveAccountError();
  }
}

/** Android, iPhone (Android ya da Windows cihazı olan kasalar için) ve masaüstü (Mac, Windows). */
export function getDriveTransport(): DriveTransport {
  switch (getPlatformType()) {
    case PlatformType.ANDROID:
    case PlatformType.IOS:
      return new NativeDriveTransport();
    case PlatformType.DESKTOP:
      return new DesktopDriveTransport();
    default:
      return new NoDriveTransport();
  }
}
