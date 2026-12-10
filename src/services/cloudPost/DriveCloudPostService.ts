import { CLOUD_FETCH_BYTES, CLOUD_FETCH_LETTERS, CLOUD_LETTER_BYTES, CloudAccount, CloudLetter, CloudPostService, fromRaw, RawCloudLetter } from './CloudPostService';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
const BOUNDARY = 'codeyzer-pass-posta';
const PAGE_SIZE = 1000;
/** Bu sebeplerle reddedilen istek hesaptan kaynaklanır: izin yok ya da kaldırıldı (yeniden bağlanmak gerekir). */
const ACCOUNT_REASONS = new Set(['authError', 'insufficientPermissions', 'insufficientFilePermissions', 'appNotAuthorizedToFile']);

export interface DriveRequest {
  method: 'GET' | 'POST' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface DriveResponse {
  status: number;
  body: string;
}

/**
 * Platformun Google Drive bağlantısı (driveTransportFactory.ts): Google'ın hesap ve izin ekranı, erişim belirteci ve
 * HTTP. İstekler yerel katmandan gider (Android: Capacitor'ın yerel HTTP'si, masaüstü: ana süreç); sayfanın CSP'sine ve
 * CORS'a takılmaz. İzin sadece uygulamanın gizli klasörü içindir (drive.appdata).
 */
export interface DriveTransport {
  isSupported(): boolean;
  /**
   * Bu cihazda şimdi kullanılabilir mi (isSupported platformun desteğidir): Google'ın girişinin istediği sistem hizmeti
   * yoksa false, Ayarlar'da satır hiç görünmez. Kasa varken bir kez sorulur: açılışta ya da kasa kurulunca
   * (VaultApp.vaultServices › driveSupported); karşılama ekranında, gizlilik onayından önce sorulmaz.
   */
  isAvailable(): Promise<boolean>;
  /** Kullanıcı açınca: Google'ın hesap ve izin ekranı. Vazgeçilirse hata. */
  connect(): Promise<void>;
  /** İzin Google'da geri alınır, belirteç silinir. */
  disconnect(): Promise<void>;
  /** Erişim belirteci; bağlı değilse ya da izin kaldırıldıysa 'drive-hesap' kodlu hata. refresh: eskisi reddedildi. */
  token(refresh?: boolean): Promise<string>;
  request(request: DriveRequest): Promise<DriveResponse>;
}

interface DriveFile {
  id: string;
  appProperties?: Record<string, string>;
  /** Dosyanın bayt cinsinden boyutu (Drive sayı yerine metin verir). */
  size?: string;
}

/**
 * Google Drive posta kutusu (isteğe bağlı, kullanıcı açar; Android, Windows ve Android'li ya da Windows'lu kasada Mac):
 * mektuplar kullanıcının Drive'ındaki gizli uygulama klasöründedir (appDataFolder). Klasörü kullanıcı da başka uygulamalar
 * da görmez; aynı Google hesabıyla bağlanan cihazlarımız aynı klasörü görür. Her mektup bir dosyadır: alıcı, gönderen
 * ve mektup kimliği uygulamaya özel dosya özelliklerinde (appProperties), içerik mühürlü zarf. Drive'ı açan cihaz klasöre
 * bir işaret dosyası bırakır (tur: okur): gönderen, alıcının bu kutudan okuduğunu böyle bilir. Bildirim yoktur (Drive'ın
 * bildirimi bir sunucu adresi ister): koordinatör kutuya aralıkla bakar.
 */
export class DriveCloudPostService implements CloudPostService {
  readonly kind = 'drive' as const;
  /**
   * Alınan mektupların dosyaları (mektup kimliği → dosyalar): silmek için. Yarıda kesilen gönderim aynı mektubu iki kez
   * yüklemiş olabilir (inceleme bulgusu S14): silinirken hepsi silinir, yoksa gönderen kalan kopyayı görüp mektubun
   * alınmadığını sanırdı.
   */
  private readonly files = new Map<string, Set<string>>();

  constructor(private readonly transport: DriveTransport) {}

  isSupported(): boolean {
    return this.transport.isSupported();
  }

  async accountStatus(): Promise<CloudAccount> {
    try {
      await this.transport.token();
      return 'available';
    } catch {
      return 'noAccount';
    }
  }

  /**
   * Her mektup ayrı dosyadır. Kutuda zaten olan mektup yeniden yüklenmez (inceleme bulgusu S14): yarıda kesilen gönderim
   * (beş mektubun üçüncüsünde ağ koptu) tekrarlanınca kopya bırakmaz.
   */
  async send(recipient: string, letters: CloudLetter[]): Promise<void> {
    if (letters.length === 0) return;
    const present = new Set((await this.list(boxQuery(recipient))).map((file) => file.appProperties?.kimlik));
    for (const letter of letters) {
      if (present.has(letter.id)) continue;
      await this.upload({ tur: 'mektup', alici: recipient, gonderen: letter.from, kimlik: letter.id }, JSON.stringify(letter.envelope));
    }
  }

  async fetch(self: string): Promise<CloudLetter[]> {
    const raw: RawCloudLetter[] = [];
    const unreadable: string[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    // Eskiden yeniye, bir bakışın sınırına kadar (inceleme bulgusu H7): gerisi kutuda kalır
    for (const file of await this.list(boxQuery(self), { limit: CLOUD_FETCH_LETTERS, oldestFirst: true })) {
      const id = file.appProperties?.kimlik;
      const from = file.appProperties?.gonderen;
      if (!id || !from) continue;
      const size = Number(file.size ?? 0);
      this.track(id, file.id);
      // Aynı mektubun kopyası bir kez indirilir (S14)
      if (seen.has(id)) continue;
      seen.add(id);
      // Açılamayacak kadar büyük mektup indirilmez
      if (size > CLOUD_LETTER_BYTES) {
        unreadable.push(id);
        continue;
      }
      if (raw.length > 0 && bytes + size > CLOUD_FETCH_BYTES) break;
      const envelope = await this.call({ method: 'GET', url: `${API}/files/${file.id}?alt=media` });
      bytes += Math.max(size, envelope.length);
      raw.push({ id, envelope, from });
    }
    const letters = fromRaw(raw.filter((letter) => letter.envelope.length <= CLOUD_LETTER_BYTES));
    // Okunamayan dosya kutuda kalmasın: her bakışta yeniden indirilirdi
    const readable = new Set(letters.map((letter) => letter.id));
    unreadable.push(...raw.map(({ id }) => id).filter((id) => !readable.has(id)));
    for (const id of unreadable) await this.removeFile(id);
    return letters;
  }

  async remove(self: string, ids: string[]): Promise<void> {
    if (ids.some((id) => !this.files.has(id))) {
      for (const file of await this.list(boxQuery(self))) {
        const id = file.appProperties?.kimlik;
        if (id) this.track(id, file.id);
      }
    }
    for (const id of ids) await this.removeFile(id);
  }

  async remaining(recipient: string, ids: string[]): Promise<string[]> {
    const present = new Set((await this.list(boxQuery(recipient))).map((file) => file.appProperties?.kimlik));
    return ids.filter((id) => present.has(id));
  }

  /** Drive'ın bildirimi bir sunucu adresi (webhook) ister: abonelik yok, koordinatör aralıkla bakar. */
  async subscribe(): Promise<void> {}

  onIncoming(): () => void {
    return () => undefined;
  }

  async readers(): Promise<string[]> {
    const ids = (await this.list(property('tur', 'okur'))).map((file) => file.appProperties?.cihaz);
    return Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  }

  /** Bu cihaz kutusundan okur: gönderenler mektuplarını artık Drive'a da bırakır. Tekrar çağırmak zararsızdır. */
  async announce(self: string): Promise<void> {
    if ((await this.list(readerQuery(self))).length > 0) return;
    await this.upload({ tur: 'okur', cihaz: self }, '');
  }

  /**
   * Cihaz artık bu kutudan okumuyor (bağlantısını kesti ya da listeden çıkarıldı): işareti ve kutusundaki mektuplar
   * silinir. Gönderenler mektuplarını giden kutularında tutar; aynı ağda buluşunca yine gider.
   */
  async clear(deviceId: string): Promise<void> {
    for (const file of [...(await this.list(readerQuery(deviceId))), ...(await this.list(boxQuery(deviceId)))]) {
      await this.deleteFile(file.id);
    }
  }

  /** Bağlı Google hesabının e-postası: bütün cihazlar aynı hesapla bağlanmalı, Ayarlar'da gösterilir. */
  async account(): Promise<string | undefined> {
    const about = JSON.parse(await this.call({ method: 'GET', url: `${API}/about?fields=user(emailAddress)` }));
    return typeof about?.user?.emailAddress === 'string' ? about.user.emailAddress : undefined;
  }

  /** limit: en çok bu kadar dosya (verilmezse hepsi); oldestFirst: oluşturulma sırasıyla (mektuplar). */
  private async list(query: string, options: { limit?: number; oldestFirst?: boolean } = {}): Promise<DriveFile[]> {
    const limit = options.limit ?? Infinity;
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        q: query,
        fields: 'nextPageToken,files(id,appProperties,size)',
        pageSize: String(Math.min(PAGE_SIZE, limit - files.length)),
      });
      if (options.oldestFirst) params.set('orderBy', 'createdTime');
      if (pageToken) params.set('pageToken', pageToken);
      const page = JSON.parse(await this.call({ method: 'GET', url: `${API}/files?${params}` }));
      files.push(...((page?.files ?? []) as DriveFile[]));
      pageToken = typeof page?.nextPageToken === 'string' ? page.nextPageToken : undefined;
    } while (pageToken && files.length < limit);
    return files.slice(0, limit);
  }

  private async upload(properties: Record<string, string>, content: string): Promise<void> {
    const metadata = { name: properties.tur, parents: ['appDataFolder'], appProperties: properties };
    const body = [
      `--${BOUNDARY}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${BOUNDARY}`,
      'Content-Type: application/json',
      '',
      content,
      `--${BOUNDARY}--`,
      '',
    ].join('\r\n');
    await this.call({ method: 'POST', url: UPLOAD, headers: { 'Content-Type': `multipart/related; boundary=${BOUNDARY}` }, body });
  }

  private track(letterId: string, fileId: string): void {
    this.files.set(letterId, (this.files.get(letterId) ?? new Set<string>()).add(fileId));
  }

  private async removeFile(letterId: string): Promise<void> {
    const fileIds = this.files.get(letterId);
    if (!fileIds) return;
    for (const fileId of fileIds) {
      await this.deleteFile(fileId);
      fileIds.delete(fileId);
    }
    this.files.delete(letterId);
  }

  /** Zaten silinmiş dosya (başka bir cihaz ya da önceki deneme) hata sayılmaz. */
  private async deleteFile(fileId: string): Promise<void> {
    try {
      await this.call({ method: 'DELETE', url: `${API}/files/${fileId}` });
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error;
    }
  }

  /** Belirteç reddedilirse bir kez yenisi alınır; kalıcı ret (depolama dolu, izin yok) kodla döner (cloudIssueOf). */
  private async call(request: DriveRequest, refreshed = false): Promise<string> {
    const token = await this.transport.token(refreshed);
    const response = await this.transport.request({ ...request, headers: { ...request.headers, Authorization: `Bearer ${token}` } });
    if (response.status >= 200 && response.status < 300) return response.body;
    if (response.status === 401 && !refreshed) return this.call(request, true);
    throw driveError(response);
  }
}

const quote = (value: string): string => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const property = (key: string, value: string): string => `appProperties has { key='${key}' and value='${quote(value)}' }`;
const boxQuery = (deviceId: string): string => `${property('tur', 'mektup')} and ${property('alici', deviceId)}`;
const readerQuery = (deviceId: string): string => `${property('tur', 'okur')} and ${property('cihaz', deviceId)}`;

function driveError(response: DriveResponse): Error {
  let reason: string | undefined;
  let message = `Google Drive isteği reddetti (${response.status}).`;
  try {
    const error = JSON.parse(response.body)?.error;
    reason = error?.errors?.[0]?.reason ?? error?.status;
    if (typeof error?.message === 'string') message = error.message;
  } catch {
    // Gövdesi JSON olmayan cevap: sadece durum kodu
  }
  const code =
    response.status === 403 && reason === 'storageQuotaExceeded'
      ? 'drive-dolu'
      : response.status === 401 || (response.status === 403 && reason !== undefined && ACCOUNT_REASONS.has(reason))
        ? 'drive-hesap'
        : undefined;
  return Object.assign(new Error(message), { status: response.status }, code ? { code } : {});
}
