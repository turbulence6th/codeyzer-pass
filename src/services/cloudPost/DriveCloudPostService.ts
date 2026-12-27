import {
  CLOUD_FETCH_BYTES,
  CLOUD_FETCH_LETTERS,
  CLOUD_LETTER_BYTES,
  CLOUD_LIST_FILES,
  CloudAccount,
  CloudBoxState,
  CloudLetter,
  CloudPostService,
  fromRaw,
  RawCloudLetter,
} from './CloudPostService';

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
  /** Yalnız bu cihazın belirteci silinir; izin Google'da kalır (hesap ve uygulama başınadır, diğer cihazlar bağlı kalır). */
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

/** Mektup dosyasının türü (appProperties.tur): bekleyen mektup ve alıcının "alındı" diye işaretlediği mektup. */
const LETTER = 'mektup';
const HELD = 'alindi';

/**
 * İşaretleme kalıcı olarak reddedildi (istek ya da alan geçersiz): mektup silinir, önceki sürümün alıcısındaki gibi. Ağ hatası
 * (durum yok), belirteç, izin ya da hız sınırı (401, 403, 408, 429), zaten olmayan dosya (404) ve sunucu hatası geçicidir: mektup
 * işaretsiz kalır. Ortak örnek: test-verileri/posta/alindi.json › isaretlenemeyince (Android DriveLetters.holdRefusedForGood,
 * iPhone DriveInboxPull.holdRefusedForGood).
 */
export function holdRefusedForGood(status: number | undefined): boolean {
  return status !== undefined && status >= 400 && status < 500 && ![401, 403, 404, 408, 429].includes(status);
}

/** İndirilecek mektup dosyası: kimliği ve göndereni olan; held: alındı işaretli ama gelen kutusunda yok. */
export interface PlannedDriveFile {
  id: string;
  letterId: string;
  from: string;
  size: number;
  held: boolean;
}

/**
 * Kutunun dosyalarından (eskiden yeniye) indirilecekler ve atlananlar (POSTA_VE_BULUT.md 3.12 › Alındı işareti; ortak örnek
 * test-verileri/posta/alindi.json, Kotlin DriveLetters, Swift DriveLetterFile). Bekleyen mektup her zaman indirilir (gelen
 * kutusunda olsa da: işaretlenemeden kalmıştır, kutu onu zaten alınmış sayar). İşaretli mektuptan gelen kutusunda duran
 * atlanır, olmayan yeniden indirilir (kutu kayboldu ya da hesaba giren biri işaretledi: yoksa mektup hiç işlenmezdi).
 * Başka türden dosyaya ve kimliği ya da göndereni olmayana dokunulmaz.
 */
export function planDriveFetch(
  files: ReadonlyArray<Pick<DriveFile, 'id' | 'appProperties' | 'size'>>,
  have: ReadonlySet<string>
): { download: PlannedDriveFile[]; skip: PlannedDriveFile[] } {
  const download: PlannedDriveFile[] = [];
  const skip: PlannedDriveFile[] = [];
  for (const file of files) {
    const kind = file.appProperties?.tur;
    const letterId = file.appProperties?.kimlik;
    const from = file.appProperties?.gonderen;
    if ((kind !== LETTER && kind !== HELD) || !letterId || !from) continue;
    const planned = { id: file.id, letterId, from, size: Number(file.size ?? 0), held: kind === HELD };
    (planned.held && have.has(letterId) ? skip : download).push(planned);
  }
  return { download, skip };
}

/** Gönderenin sorduğu mektupların alıcının kutusundaki hali (yalnız kimliğe bakılır, işaretsiz kopya önce gelir). */
export function driveBoxState(files: ReadonlyArray<Pick<DriveFile, 'appProperties'>>, ids: readonly string[]): CloudBoxState {
  const waiting = new Set<string>();
  const held = new Set<string>();
  for (const file of files) {
    const id = file.appProperties?.kimlik;
    if (!id) continue;
    if (file.appProperties?.tur === LETTER) waiting.add(id);
    else if (file.appProperties?.tur === HELD) held.add(id);
  }
  return { waiting: ids.filter((id) => waiting.has(id)), held: ids.filter((id) => !waiting.has(id) && held.has(id)) };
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
    // Alıcının işaretlediği mektup da kutudadır: yeniden yüklenmez
    const present = new Set((await this.box(recipient)).map((file) => file.appProperties?.kimlik));
    for (const letter of letters) {
      if (present.has(letter.id)) continue;
      await this.upload({ tur: LETTER, alici: recipient, gonderen: letter.from, kimlik: letter.id }, JSON.stringify(letter.envelope));
    }
  }

  async fetch(self: string, have: ReadonlySet<string> = new Set()): Promise<CloudLetter[]> {
    const raw: RawCloudLetter[] = [];
    const unreadable: string[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    // Eskiden yeniye, bir bakışın sınırına kadar (inceleme bulgusu H7): gerisi kutuda kalır. Liste işaretlileri de taşır (en
    // çok gelen kutusu kadar): onlar indirilmez, mektup sınırına girmez
    const { download, skip } = planDriveFetch(await this.box(self, { limit: CLOUD_LIST_FILES, oldestFirst: true }), have);
    // İşaretli olup gelen kutusunda duranlar indirilmez; dosyaları kasa açılınca silmek için bilinir
    for (const file of skip) this.track(file.letterId, file.id);
    for (const file of download) {
      const { letterId: id, from, size } = file;
      this.track(id, file.id);
      // Aynı mektubun kopyası bir kez indirilir (S14)
      if (seen.has(id)) continue;
      seen.add(id);
      // Açılamayacak kadar büyük mektup indirilmez
      if (size > CLOUD_LETTER_BYTES) {
        unreadable.push(id);
        continue;
      }
      if (raw.length >= CLOUD_FETCH_LETTERS || (raw.length > 0 && bytes + size > CLOUD_FETCH_BYTES)) break;
      const envelope = await this.call({ method: 'GET', url: `${API}/files/${file.id}?alt=media` });
      bytes += Math.max(size, envelope.length);
      raw.push({ id, envelope, from, ...(file.held && { held: true }) });
    }
    const letters = fromRaw(raw.filter((letter) => letter.envelope.length <= CLOUD_LETTER_BYTES));
    // Okunamayan dosya kutuda kalmasın: her bakışta yeniden indirilirdi
    const readable = new Set(letters.map((letter) => letter.id));
    unreadable.push(...raw.map(({ id }) => id).filter((id) => !readable.has(id)));
    for (const id of unreadable) await this.removeFile(id);
    return letters;
  }

  async remove(self: string, ids: string[]): Promise<void> {
    await this.trackAll(self, ids);
    for (const id of ids) await this.removeFile(id);
  }

  /**
   * Kasası kilitli cihaz gelen kutusuna aldığı mektupları silmez, işaretler (POSTA_VE_BULUT.md 3.12 › Alındı işareti): dosya
   * başına tek istek, yalnız tur değişir (appProperties birleşir; içerik, alıcı, gönderen ve kimlik kalır). PATCH yerine POST ve
   * X-HTTP-Method-Override: Android'in HttpURLConnection'ı PATCH göndermez, masaüstünün izin listesi de genişlemez. Mektuplar tek
   * tek işaretlenir: kalıcı olarak reddedilen silinir (holdRefusedForGood), geçici hatada mektup işaretsiz kalır ve sonunda
   * hata döner (sonraki bakış yeniden alıp işaretler).
   */
  async hold(self: string, ids: string[]): Promise<void> {
    await this.trackAll(self, ids);
    let failure: unknown;
    for (const id of ids) {
      for (const fileId of this.files.get(id) ?? []) {
        try {
          await this.call({
            method: 'POST',
            url: `${API}/files/${fileId}`,
            headers: { 'X-HTTP-Method-Override': 'PATCH', 'Content-Type': 'application/json; charset=UTF-8' },
            body: JSON.stringify({ appProperties: { tur: HELD } }),
          });
        } catch (error) {
          if (holdRefusedForGood((error as { status?: number }).status)) await this.deleteFile(fileId).catch(() => undefined);
          else failure ??= error;
        }
      }
    }
    if (failure !== undefined) throw failure;
  }

  /** Önceki sürümle aynı anlam: yalnız işaretsiz bekleyenler (işaretliyi önceki sürüm alınmış sayar). */
  async remaining(recipient: string, ids: string[]): Promise<string[]> {
    return (await this.lookup(recipient, ids)).waiting;
  }

  async lookup(recipient: string, ids: string[]): Promise<CloudBoxState> {
    return driveBoxState(await this.box(recipient), ids);
  }

  async senders(recipient: string): Promise<string[]> {
    const ids = (await this.box(recipient)).map((file) => file.appProperties?.gonderen);
    return Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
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

  /**
   * Bu cihaz kutusundan okur: gönderenler mektuplarını artık Drive'a da bırakır. Tekrar çağırmak zararsızdır. İşaret zaten
   * duruyorsa true (önceden okuyordu; bağlantı kesilirken silinemediyse eşler onu okumuyor biliyor olabilir).
   */
  async announce(self: string): Promise<boolean> {
    if ((await this.list(readerQuery(self))).length > 0) return true;
    await this.upload({ tur: 'okur', cihaz: self }, '');
    return false;
  }

  /**
   * Cihaz artık bu kutudan okumuyor (bağlantısını kesti ya da listeden çıkarıldı): işareti ve kutusundaki mektuplar
   * silinir. Gönderenler mektuplarını giden kutularında tutar; aynı ağda buluşunca yine gider.
   */
  async clear(deviceId: string): Promise<void> {
    for (const file of [...(await this.list(readerQuery(deviceId))), ...(await this.box(deviceId))]) {
      await this.deleteFile(file.id);
    }
  }

  async clearUnlisted(deviceIds: string[]): Promise<void> {
    const listed = new Set(deviceIds);
    for (const file of await this.list(property('tur', HELD))) {
      if (!listed.has(file.appProperties?.alici ?? '')) await this.deleteFile(file.id);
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

  /**
   * Cihazın kutusu: ona bırakılan mektuplar ve onun "alındı" diye işaretledikleri. Sorgu yalnız alıcıyı sorar, tür burada
   * süzülür (önceki sürüm yalnız tur='mektup'u sorar: işaretliyi görmez).
   */
  private async box(deviceId: string, options: { limit?: number; oldestFirst?: boolean } = {}): Promise<DriveFile[]> {
    return (await this.list(boxQuery(deviceId), options)).filter((file) => file.appProperties?.tur === LETTER || file.appProperties?.tur === HELD);
  }

  /** Dosyaları bilinmeyen mektup varsa kutu bir kez listelenir (uygulama yeniden açıldı, mektup başka bir bakışta alındı). */
  private async trackAll(self: string, ids: string[]): Promise<void> {
    if (!ids.some((id) => !this.files.has(id))) return;
    for (const file of await this.box(self)) {
      const id = file.appProperties?.kimlik;
      if (id) this.track(id, file.id);
    }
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
const boxQuery = (deviceId: string): string => property('alici', deviceId);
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
