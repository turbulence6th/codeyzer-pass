import type { UpdateFailure, UpdateService, UpdateStatus } from '../services/update/UpdateService';

/**
 * Uygulamanın güncellenmesi, arayüzün tarafı (MASAUSTU_UYGULAMASI.md 7.11; mobilde mağaza, DUYURU_BILDIRIMLERI.md 17): servisin
 * yayınladığı durum, şeridin ne çizeceği ve kullanıcının kapattığı aşama. Denetim, indirme ve kurulum serviste (masaüstünde ana
 * süreç, mobilde mağaza); burası durumu tutar (arayüz useSyncExternalStore ile izler: src/ui/AppContext.tsx › useUpdates) ve
 * isteği iletir. Desteklemeyen platformda supported false kalır: şerit ve güncelleme satırları görünmez. Ayarlar › Hakkında'nın
 * "Sürüm" satırı kurulu sürüm biliniyorsa yine görünür (elle kurulan Android APK'sı: mağaza denetimi yok, sürüm var); eklentide
 * ve tarayıcıda sürüm de boştur, grup hiç çıkmaz (aboutVersionView).
 */
export interface UpdatesView {
  supported: boolean;
  currentVersion: string;
  status: UpdateStatus | null;
  /** Güncellemeyi mağaza yapar (iPhone, Android): "Güncelle" kurulumun mağazasını açar. */
  store: boolean;
  /** Kullanıcının ✕ ile kapattığı aşama (dismissKey): o aşama bir daha çizilmez, sonraki aşama ve elle denetim yeniden gösterir. */
  dismissed: string | null;
}

export interface UpdateMonitor {
  getState(): UpdatesView;
  subscribe(listener: () => void): () => void;
  /** Elle denetim (Ayarlar › Hakkında): sonucu döner; kapatılmış şerit yeniden görünür. */
  check(): Promise<UpdateStatus | null>;
  download(): Promise<void>;
  install(): Promise<void>;
  /** Şeridin ✕'i: o aşama kapanır. */
  dismiss(): void;
  stop(): void;
}

/** Şeritte gösterilen en çok özet maddesi: ana sürecin sınırıyla aynı (desktop/src/releaseNotes.ts › SUMMARY_MAX; test denetler). */
export const NOTES_SHOWN = 4;

export type UpdateBannerView =
  | { kind: 'hidden' }
  | { kind: 'available'; version: string; notes: string[]; notesUrl?: string }
  | { kind: 'downloading'; percent?: number }
  | { kind: 'ready'; version?: string }
  | { kind: 'failed'; failure: UpdateFailure };

/**
 * Kapatma anahtarı: `<sürüm>:<aşama>`; aşama teklif (yeni sürüm ve indiriliyor), hazır ya da hata. Sürüm başına değil aşama
 * başına (Screen'in inceleme bulgusu): indirme sürerken ✕'e basan kullanıcı aynı sürümün "Yeniden başlat" ve "Tekrar dene"
 * şeritlerini de görmüyordu. null: şeritte görünmeyen durum.
 */
export function dismissKey(status: UpdateStatus | null): string | null {
  if (!status?.version) return null;
  switch (status.status) {
    case 'available':
    case 'downloading':
      return `${status.version}:teklif`;
    case 'ready':
      return `${status.version}:hazir`;
    case 'error':
      return status.during === 'download' ? `${status.version}:hata` : null;
    default:
      return null;
  }
}

/**
 * Şeridin ne çizeceği. Denetleniyor, güncel ve arka plan denetiminin hatası sessizdir (kullanıcı bir şey istemedi);
 * kullanıcının başlattığı indirme ya da kurulumun hatası "Tekrar dene" ister.
 */
export function updateBannerView(status: UpdateStatus | null, dismissed: string | null): UpdateBannerView {
  if (!status) return { kind: 'hidden' };
  const key = dismissKey(status);
  if (key !== null && key === dismissed) return { kind: 'hidden' };
  switch (status.status) {
    case 'available':
      return status.version
        ? { kind: 'available', version: status.version, notes: (status.notes ?? []).slice(0, NOTES_SHOWN), ...(status.notesUrl ? { notesUrl: status.notesUrl } : {}) }
        : { kind: 'hidden' };
    case 'downloading':
      return { kind: 'downloading', ...(status.percent !== undefined ? { percent: status.percent } : {}) };
    case 'ready':
      return { kind: 'ready', ...(status.version ? { version: status.version } : {}) };
    case 'error':
      return status.during === 'download' ? { kind: 'failed', failure: status.failure ?? 'other' } : { kind: 'hidden' };
    default:
      return { kind: 'hidden' };
  }
}

/** Elle denetimin sonucu Ayarlar'da bildirimle söylenir: güncel ya da denetlenemedi (yeni sürüm şeritte görünür). */
export function manualCheckNotice(status: UpdateStatus | null): 'upToDate' | 'failed' | null {
  if (status?.status === 'none') return 'upToDate';
  if (!status || (status.status === 'error' && status.during === 'check')) return 'failed';
  return null;
}

/**
 * Ayarlar › Hakkında'nın "Sürüm" grubu (ARAYUZ_KURALLARI.md 5.18): kurulu sürüm biliniyorsa hep görünür; elle denetim ve
 * kendiliğinden denetim anahtarı yalnız denetlenebilen kurulumda (checks). Sürüm boşsa (eklenti, tarayıcı) grup yok.
 */
export function aboutVersionView(view: Pick<UpdatesView, 'supported' | 'currentVersion'>): { version: string; checks: boolean } | undefined {
  if (!view.currentVersion) return undefined;
  return { version: view.currentVersion, checks: view.supported };
}

const EMPTY: UpdatesView = { supported: false, currentVersion: '', status: null, store: false, dismissed: null };

export function connectUpdates(service: UpdateService): UpdateMonitor {
  let view = EMPTY;
  let stopped = false;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<UpdatesView>) => {
    view = { ...view, ...patch };
    listeners.forEach((listener) => listener());
  };
  const unsubscribe = service.onStatus((status) => {
    // Elle denetimin sonucu kapatılmış şeridi geri getirir
    set(status.manual ? { status, dismissed: null } : { status });
  });
  void service.state().then(
    (state) => {
      if (stopped) return;
      // Durum, cevap gelene kadar olayla gelmiş olabilir: daha yeni olan kalır
      set({ supported: state.supported, currentVersion: state.currentVersion, status: view.status ?? state.status, store: state.store === true });
    },
    () => undefined
  );
  return {
    getState: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    check: () => service.check(),
    download: () => service.download(),
    install: () => service.install(),
    dismiss: () => set({ dismissed: dismissKey(view.status) }),
    stop: () => {
      stopped = true;
      unsubscribe();
      listeners.clear();
    },
  };
}
