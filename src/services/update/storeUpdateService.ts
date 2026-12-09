import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import type { UpdateService, UpdateState, UpdateStatus } from './UpdateService';

/**
 * Yerel eklenti `StoreUpdate` (iPhone: ios/App/App/Plugins/StoreUpdatePlugin.swift; Android: plugins/StoreUpdatePlugin.kt):
 * mağazada yayındaki sürüm, GitHub'daki son sürümün ortak sürüm dosyasından (surumler.json; sözleşme test-verileri/surumler/)
 * okunur. Dosyayı mağaza onaylayınca biz güncelleriz; yalnız sürüm numarası taşır. İstek yerel katmanda (WebView'in içerik
 * güvenliği kuralı dışarı bağlantıya izin vermez); hesap, çerez ve cihaza özgü kimlik yok.
 */
export interface StoreUpdatePlugin {
  /** Bu kurulum denetlenebilir mi: iPhone'da her zaman; Android'de Google Play'den ya da AppGallery'den kurulmuş olmalı. */
  isSupported(): Promise<{ supported: boolean }>;
  /**
   * found: bu mağazada yayındaki sürüm (kurulu sürümle burada karşılaştırılır). none: dosya ya da bu mağazanın satırı yok
   * (henüz yayımlanmadı). unsupported: denetlenemiyor (Android'de elle kurulmuş). error: istek düştü.
   */
  check(): Promise<{ state: 'found' | 'none' | 'unsupported' | 'error'; version?: string }>;
  /** Kurulumun mağazasındaki uygulama sayfası: App Store, Google Play ya da AppGallery. */
  open(): Promise<void>;
}

type PluginAnswer = Awaited<ReturnType<StoreUpdatePlugin['check']>>;

/** Kendiliğinden denetimin en kısa aralığı: açılışta ve uygulamaya dönülünce, son denetimden bu kadar geçtiyse. */
export const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

/** Noktalı sürüm daha yeni mi (4.0.10 > 4.0.9; eksik parça 0). Okunamayan sürüm yeni sayılmaz. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (version: string) => (/^\d+(\.\d+)*$/.test(version) ? version.split('.').map(Number) : null);
  const a = parse(candidate);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/** Eklentinin cevabından durum. Denetlenemeyen kurulum ve düşen denetim hatadır: arka planda sessiz, elle denetimde söylenir. */
export function storeStatus(answer: PluginAnswer, currentVersion: string, manual: boolean): UpdateStatus {
  switch (answer.state) {
    case 'found':
      return answer.version && isNewerVersion(answer.version, currentVersion)
        ? { status: 'available', version: answer.version, manual }
        : { status: 'none', manual };
    case 'none':
      return { status: 'none', manual };
    default:
      return { status: 'error', during: 'check', manual };
  }
}

interface SavedCheck {
  at: number;
  /** Denetim anındaki kurulu sürüm: uygulama güncellenince saklanan sonuç geçersizdir. */
  current: string;
  status: UpdateStatus;
}

/** Saklanan son denetim hâlâ geçerli mi: aynı kurulu sürüm, 12 saatten yeni, sonucu yeni sürüm ya da güncel. */
export function freshResult(saved: unknown, currentVersion: string, now: number): UpdateStatus | null {
  const value = saved as Partial<SavedCheck> | null | undefined;
  if (!value || typeof value !== 'object' || typeof value.at !== 'number' || value.current !== currentVersion) return null;
  if (value.at > now || now - value.at > CHECK_INTERVAL_MS) return null;
  const status = value.status;
  if (status?.status === 'none') return { status: 'none' };
  if (status?.status === 'available') return { status: 'available', ...(typeof status.version === 'string' ? { version: status.version } : {}) };
  return null;
}

export interface StoreUpdateDeps {
  appVersion(): Promise<string>;
  now(): number;
  /** Son denetimin sonucu (gizli değil: sürüm ve zaman). */
  cache: { read(): unknown; write(value: unknown): void };
  /** Uygulamaya dönülünce çağrılır. */
  onForeground(listener: () => void): void;
}

const CACHE_KEY = 'codeyzer.surum-denetimi';

const defaultDeps: StoreUpdateDeps = {
  appVersion: async () => (await App.getInfo()).version,
  now: () => Date.now(),
  cache: {
    read: () => {
      try {
        return JSON.parse(globalThis.localStorage?.getItem(CACHE_KEY) ?? 'null');
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        globalThis.localStorage?.setItem(CACHE_KEY, JSON.stringify(value));
      } catch {
        // Saklanamazsa bir sonraki açılışta yeniden sorulur
      }
    },
  },
  onForeground: (listener) =>
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') listener();
    }),
};

/**
 * Mobil uygulamaların güncellemesi mağazadan (DUYURU_BILDIRIMLERI.md 17): mağaza indirip kurar, uygulama yalnız yeni sürüm
 * olduğunu söyler ve "Güncelle" ile kendi mağazasını açar (App Store, Google Play ya da AppGallery). Kendiliğinden denetim (Ayarlar › Hakkında, varsayılan açık) açılışta ve
 * uygulamaya dönülünce, son denetimden 12 saat geçtiyse; arada saklanan sonuç gösterilir. Ayar kasa varken bildirilir
 * (VaultApp.vaultServices): karşılama ekranında, gizlilik onayından önce GitHub'a bağlanılmaz. Kapalıyken yalnız elle
 * denetimde sorulur. Push yoktur: kimlik, bildirim izni ve üçüncü taraf servisi gerekmez.
 */
export class StoreUpdateService implements UpdateService {
  private status: UpdateStatus | null = null;
  private readonly listeners = new Set<(status: UpdateStatus) => void>();
  private auto = false;
  private supported?: Promise<boolean>;
  private version?: Promise<string>;
  private running?: Promise<UpdateStatus | null>;

  constructor(
    private readonly plugin: StoreUpdatePlugin = registerPlugin<StoreUpdatePlugin>('StoreUpdate'),
    private readonly deps: StoreUpdateDeps = defaultDeps
  ) {
    deps.onForeground(() => void this.checkIfDue().catch(() => undefined));
  }

  async state(): Promise<UpdateState> {
    return { supported: await this.isSupported(), currentVersion: await this.currentVersion(), status: this.status, store: true };
  }

  onStatus(listener: (status: UpdateStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  check(): Promise<UpdateStatus | null> {
    return this.query(true);
  }

  download(): Promise<void> {
    return this.plugin.open();
  }

  async install(): Promise<void> {}

  async setAutoCheck(enabled: boolean): Promise<void> {
    this.auto = enabled;
    if (enabled) await this.checkIfDue();
  }

  private isSupported(): Promise<boolean> {
    this.supported ??= this.plugin.isSupported().then(
      (answer) => answer.supported,
      () => false
    );
    return this.supported;
  }

  private currentVersion(): Promise<string> {
    this.version ??= this.deps.appVersion().catch(() => '');
    return this.version;
  }

  private async checkIfDue(): Promise<void> {
    if (!this.auto || !(await this.isSupported())) return;
    const saved = freshResult(this.deps.cache.read(), await this.currentVersion(), this.deps.now());
    if (saved) {
      this.publish({ ...saved, manual: false });
      return;
    }
    await this.query(false);
  }

  /** Aynı anda tek soru: kendiliğinden denetim sürerken gelen istek onun sonucunu bekler. */
  private query(manual: boolean): Promise<UpdateStatus | null> {
    this.running ??= this.ask(manual).finally(() => {
      this.running = undefined;
    });
    return this.running.then((status) => (status && status.manual !== manual ? { ...status, manual } : status));
  }

  private async ask(manual: boolean): Promise<UpdateStatus | null> {
    if (!(await this.isSupported())) return manual ? { status: 'error', during: 'check', manual } : null;
    const current = await this.currentVersion();
    let status: UpdateStatus;
    try {
      status = storeStatus(await this.plugin.check(), current, manual);
    } catch {
      status = { status: 'error', during: 'check', manual };
    }
    if (status.status === 'available' || status.status === 'none') {
      const { manual: _manual, ...plain } = status;
      this.deps.cache.write({ at: this.deps.now(), current, status: plain } satisfies SavedCheck);
    }
    this.publish(status);
    return status;
  }

  private publish(status: UpdateStatus): void {
    this.status = status;
    this.listeners.forEach((listener) => listener(status));
  }
}
