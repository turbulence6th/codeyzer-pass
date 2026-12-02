import type { Locale } from '../../src/i18n';
import type { UpdateState, UpdateStatus } from '../../src/services/update/UpdateService';
import { firstSummary, notesLocaleCandidates, releaseNotesFileName } from './releaseNotes';
import { canCheck, canDownload, canInstall, failureOf, INITIAL_UPDATE_FLOW, reduceUpdate, type UpdateFlow, type UpdateFlowEvent } from './updateFlow';

/** Kendiliğinden denetimin aralığı (kullanıcı kararı: açılışta ve 6 saatte bir). */
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Açılıştaki denetim: arayüz ayarı bildirdikten kısa süre sonra (açılışın işleriyle yarışmasın). */
export const FIRST_CHECK_DELAY_MS = 5_000;

export interface FoundUpdate {
  version: string;
  /** Sürümün GitHub etiketi: notlar ve (Linux'ta) imzalı liste bu sürümden alınır. */
  tag: string;
}

/**
 * Güncelleyicinin platforma bağlı kısmı (updater.ts: electron-updater ya da geliştirmedeki sahte akış). Denetleyici
 * kararları updateFlow.ts'e bırakır; sahte akış da gerçek akışın kararlarını gösterir, kopyasını değil.
 */
export interface UpdateDriver {
  /** Bu platformun listesini taşıyan en yeni sürüm kurulu sürümden yeniyse onu verir; yoksa null (güncel). Hata atar. */
  check(): Promise<FoundUpdate | null>;
  /** Bulunan sürümü indirir ve platformun imza denetiminden geçirir; biterse kurulmaya hazırdır. Hata atar. */
  download(onProgress: (percent: number) => void): Promise<void>;
  /**
   * İndirilen sürümü kurar ve uygulamayı yeniden başlatır. quit uygulama çıkmadan hemen önce çağrılır (pencere kapanınca
   * gizlenmesin). Kurulum başlatılamazsa atar.
   */
  install(quit: () => void): void;
  /** Sürümün not dosyası; yoksa ya da alınamadıysa null. */
  readNotes(tag: string, file: string): Promise<string | null>;
  /** Sürüm sayfası (bütün notlar). */
  notesUrl(tag: string): string;
}

export interface UpdateControllerOptions {
  /** null: bu çalıştırmada güncelleme yok (geliştirme çalıştırması, deneme profili, uçtan uca test, desteklenmeyen paket). */
  driver: UpdateDriver | null;
  currentVersion: string;
  /** Notların dili: arayüzün dili. */
  locale(): Locale;
  /** Durum değişti; yalnız değişen durum gelir (indirmenin ilerlemesi saniyede onlarca olay üretir). */
  publish(status: UpdateStatus): void;
  /** Kurulumdan hemen önce: pencere kapanınca gizlenmesin, uygulama gerçekten çıksın. */
  markQuitting(): void;
  now?(): number;
}

const errorText = (error: unknown): string => String((error as Error | null)?.message ?? error);

/**
 * Güncellemenin denetleyicisi (MASAUSTU_UYGULAMASI.md 7.11): kendiliğinden denetimin zamanlaması, elle denetim, indirme,
 * kurulum ve notlar. Electron'a bağlı değil, testli (`src/__tests__/desktop/updateController.test.ts`).
 *
 * Kendiliğinden denetim cihaza özel ayardır (Ayarlar › Hakkında, varsayılan açık): arayüz ayarı bildirene kadar
 * (setAutoCheck) ve kapalıyken GitHub'a kendiliğinden hiç bağlanılmaz; elle denetim her zaman çalışır.
 */
export class UpdateController {
  private flow: UpdateFlow;
  /** undefined: arayüz henüz bildirmedi; o zamana kadar denetlenmez. */
  private autoCheck: boolean | undefined;
  private timer?: ReturnType<typeof setTimeout>;
  private lastAutoCheckAt = -Infinity;
  private inflight?: Promise<UpdateStatus | null>;
  private found?: FoundUpdate;
  /** Notlar sürüm ve dil başına; yalnız başarı saklanır (ağ hatası sonraki denetimde yeniden denenir). */
  private readonly notesCache = new Map<string, string[]>();
  private readonly now: () => number;

  constructor(private readonly options: UpdateControllerOptions) {
    this.flow = INITIAL_UPDATE_FLOW;
    this.now = options.now ?? Date.now;
  }

  state(): UpdateState {
    return { supported: this.options.driver !== null, currentVersion: this.options.currentVersion, status: this.flow.status };
  }

  /**
   * Kendiliğinden denetim açıldı ya da kapandı (arayüz açılışta ve ayar değişince bildirir). Açılınca ilk denetim kısa süre
   * sonra (bu süreçte son 6 saatte denetlendiyse 6 saat dolunca), sonra 6 saatte bir. Kapanınca bekleyen denetim iptal olur.
   */
  setAutoCheck(enabled: boolean): void {
    if (!this.options.driver || this.autoCheck === enabled) return;
    this.autoCheck = enabled;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!enabled) return;
    const since = this.now() - this.lastAutoCheckAt;
    this.schedule(since >= CHECK_INTERVAL_MS ? FIRST_CHECK_DELAY_MS : CHECK_INTERVAL_MS - since);
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.autoCheck !== true) return;
      this.lastAutoCheckAt = this.now();
      void this.check(false);
      this.schedule(CHECK_INTERVAL_MS);
    }, delay);
  }

  /** Denetle; bitince son durumu verir (uygulama menüsünün "güncel" ve "denetlenemedi" kutusu için). */
  check(manual: boolean): Promise<UpdateStatus | null> {
    const driver = this.options.driver;
    if (!driver || !canCheck(this.flow)) return Promise.resolve(this.flow.status);
    // Süren denetime elle basıldıysa sonucu manual olur
    this.dispatch({ type: 'checkStart', manual });
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      try {
        const found = await driver.check();
        if (!found) {
          this.dispatch({ type: 'notAvailable' });
        } else {
          this.found = found;
          const notes = await this.notesFor(found);
          this.dispatch({ type: 'available', version: found.version, ...(notes ? { notes } : {}), notesUrl: driver.notesUrl(found.tag) });
        }
      } catch (error) {
        console.warn('[güncelleme] denetim başarısız:', errorText(error));
        this.dispatch({ type: 'error', failure: failureOf(error) });
      } finally {
        this.inflight = undefined;
      }
      return this.flow.status;
    })();
    return this.inflight;
  }

  /** Bulunan sürümü indir: yalnız kullanıcı isteyince. */
  async download(): Promise<void> {
    const driver = this.options.driver;
    const version = this.flow.status?.version;
    if (!driver || !version || !canDownload(this.flow)) return;
    this.dispatch({ type: 'downloadStart' });
    try {
      await driver.download((percent) => this.dispatch({ type: 'progress', percent }));
      this.dispatch({ type: 'downloaded', version });
    } catch (error) {
      console.warn('[güncelleme] indirme başarısız:', errorText(error));
      this.dispatch({ type: 'error', failure: failureOf(error) });
    }
  }

  /** İndirilen ve doğrulanan sürümü kur ("Yeniden başlat"). */
  install(): void {
    const driver = this.options.driver;
    if (!driver || !canInstall(this.flow)) return;
    // Kurulum ayrı aşama: buradan sonraki hata "Tekrar dene"ye düşer
    this.dispatch({ type: 'installStart' });
    try {
      driver.install(() => this.options.markQuitting());
    } catch (error) {
      console.warn('[güncelleme] kurulum başarısız:', errorText(error));
      this.dispatch({ type: 'error', failure: failureOf(error) });
    }
  }

  /** Güncelleyicinin kendi bildirdiği hata (kurulumda, Squirrel'in doğrulamasında). Boştayken yok sayılır (updateFlow). */
  reportError(error: unknown): void {
    console.warn('[güncelleme] hata:', errorText(error));
    this.dispatch({ type: 'error', failure: failureOf(error) });
  }

  /** Arayüzün dili değişti: bulunmuş sürümün notları yeni dilde alınır (şerit eski dilde kalmasın). */
  localeChanged(): void {
    const found = this.found;
    const status = this.flow.status;
    if (!found || status?.status !== 'available' || status.version !== found.version) return;
    void this.notesFor(found).then((notes) => {
      if (notes) this.dispatch({ type: 'notes', version: found.version, notes });
    });
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.autoCheck = undefined;
  }

  private async notesFor(found: FoundUpdate): Promise<string[] | undefined> {
    const driver = this.options.driver;
    if (!driver) return undefined;
    const locales = notesLocaleCandidates(this.options.locale());
    const key = `${found.tag}:${locales[0]}`;
    const cached = this.notesCache.get(key);
    if (cached) return cached;
    const items = await firstSummary(locales, (locale) => driver.readNotes(found.tag, releaseNotesFileName(locale)));
    if (items) this.notesCache.set(key, items);
    return items;
  }

  private dispatch(event: UpdateFlowEvent): void {
    const previous = this.flow.status;
    this.flow = reduceUpdate(this.flow, event);
    if (this.flow.status && JSON.stringify(this.flow.status) !== JSON.stringify(previous)) this.options.publish(this.flow.status);
  }
}
