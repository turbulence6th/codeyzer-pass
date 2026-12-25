import { t } from '../../src/i18n/locale';

/**
 * Yeni tarayıcının onayında kullanıcının dikkati (CHROME_EKLENTISI.md 6.6; 24 Aralık 2026). Pencereyi öne getirmek
 * yetmeyebilir: Mac'te başka uygulama tam ekran Space'teyken pencere masaüstünün Space'inde açıldı, kullanıcı onayı
 * görmedi, sekme "Mac'te onay bekleniyor…" deyip bekledi. Bu yüzden pencere öne getirilmez, hazırlanır ve dikkat istenir (Mac'te Dock
 * simgesi zıplar, Windows'ta ve Linux'ta pencere görev çubuğunda yanıp söner) ve bir sistem bildirimi çıkar; bildirime
 * tıklamak pencereyi öne getirir. Onay cevaplanınca ya da süresi dolunca ikisi de kapanır. Aynı anda tek onay penceresi
 * açılır (extensionBridge), yine de yeni onay öncekinin bildirimini kapatır: aynı anda tek bildirim. Uçtan uca testte
 * dikkat istenmez, bildirim çıkmaz (pencere de öne gelmez: showWindow).
 */
export interface AttentionPorts {
  showWindow(): void;
  /**
   * Onay penceresi hazırlanır ama öne gelmez, odağı almaz. Kullanıcının kararı (24 Aralık 2026): pencerenin kendiliğinden
   * öne gelmesi fazla saldırgan; simge zıplasın (Mac'te uygulama etkinken Dock zıplamaz, bu yüzden odak da alınmaz),
   * kullanıcı simgeye ya da bildirime tıklayınca pencereye, Mac'te onun alanına gidilir. Dönen işlev onay bitince pencereyi
   * eski hâline döndürür (önceden gizliyse ve kullanıcı açmadıysa yeniden gizler).
   */
  prepareWindow(): () => void;
  /** Kullanıcının dikkatini ister; dönen işlev durdurur. */
  attract(): () => void;
  /** Sistem bildirimi, tıklanınca onClick; dönen işlev kapatır. Sistem bildirimi desteklemiyorsa undefined. */
  notify(body: string, onClick: () => void): (() => void) | undefined;
}

export class ApprovalAttention {
  private stops: Array<() => void> = [];

  constructor(
    private readonly ports: AttentionPorts,
    private readonly enabled: boolean
  ) {}

  begin(name: string, code: string): void {
    this.end();
    this.stops.push(this.ports.prepareWindow());
    if (!this.enabled) return;
    this.stops.push(this.ports.attract());
    const close = this.ports.notify(t('{device} bağlanmak istiyor. Güvenlik kodu: {code}', { device: name, code }), () =>
      this.ports.showWindow()
    );
    if (close) this.stops.push(close);
  }

  end(): void {
    const stops = this.stops;
    this.stops = [];
    for (const stop of stops) stop();
  }
}

/** Mac'in Dock'undan gerekenler (Electron app.dock; test bellekteki karşılığını verir). */
export interface DockPort {
  isVisible(): boolean;
  /** Simge görününce çözülür. */
  show(): Promise<void> | void;
  hide(): void;
  bounce(): number | undefined;
  cancelBounce(id: number): void;
}

/**
 * Mac'te dikkat isteği: Dock simgesi zıplar (uygulama öndeyse sistem yok sayar). Menü çubuğunda gizli çalışan uygulamada
 * (gizli açılış ya da kapatılan pencere) Dock simgesi yoktur: önce gösterilir, görünmesi beklenir, yoksa zıplama isteği
 * kaybolur. Onay bitince simgeyi biz gösterdiysek ve kullanıcı pencereyi açmadıysa (windowShown) yeniden gizlenir: önceden
 * onaydan sonra Dock'ta pencereyi olmayan bir simge kalıyordu (25 Aralık 2026 incelemesi).
 */
export function dockAttention(dock: DockPort, windowShown: () => boolean): () => void {
  const wasVisible = dock.isVisible();
  let id: number | undefined;
  let stopped = false;
  let ready = false;
  const shown = Promise.resolve(dock.show()).then(() => {
    ready = true;
    if (!stopped) id = dock.bounce();
  });
  const restore = () => {
    if (!windowShown()) dock.hide();
  };
  return () => {
    stopped = true;
    if (id !== undefined) dock.cancelBounce(id);
    if (wasVisible) return;
    // Simge göründüyse hemen: hemen ardından gelen yeni onay simgeyi gizli bulup yeniden göstersin
    if (ready) restore();
    else void shown.then(restore);
  };
}
