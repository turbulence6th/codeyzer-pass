// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { ApprovalAttention, dockAttention, type AttentionPorts, type DockPort } from '../../../desktop/src/approvalAttention';
import { setLocale } from '../../../src/i18n/locale';

afterEach(() => setLocale('tr'));

/** Sistemin karşılığı: ne istendiğini ve neyin kapatıldığını sırasıyla yazar. */
function sahteSistem(bildirimVar = true) {
  const olaylar: string[] = [];
  let tiklama: (() => void) | undefined;
  const ports: AttentionPorts = {
    showWindow: () => olaylar.push('pencere'),
    prepareWindow: () => {
      olaylar.push('pencere hazır');
      return () => olaylar.push('pencere eski hâlinde');
    },
    attract: () => {
      olaylar.push('dikkat');
      return () => olaylar.push('dikkat bitti');
    },
    notify: (body, onClick) => {
      if (!bildirimVar) return undefined;
      olaylar.push(`bildirim: ${body}`);
      tiklama = onClick;
      return () => olaylar.push('bildirim kapandı');
    },
  };
  return { ports, olaylar, tikla: () => tiklama?.() };
}

describe('Tarayıcı onayında kullanıcının dikkati (CHROME_EKLENTISI.md 6.6)', () => {
  it('onay istenince pencere açılır, dikkat istenir ve kodlu bir sistem bildirimi çıkar', () => {
    setLocale('tr');
    const sistem = sahteSistem();
    new ApprovalAttention(sistem.ports, true).begin('Chrome', '123456');
    expect(sistem.olaylar).toEqual(['pencere hazır', 'dikkat', 'bildirim: Chrome bağlanmak istiyor. Güvenlik kodu: 123456']);
  });

  it('pencere öne gelmez, odağı almaz: kullanıcı simgeye ya da bildirime tıklayınca gider (kullanıcının kararı, 24 Aralık 2026)', () => {
    const sistem = sahteSistem();
    new ApprovalAttention(sistem.ports, true).begin('Brave', '673100');
    expect(sistem.olaylar).not.toContain('pencere');
    sistem.tikla();
    expect(sistem.olaylar.at(-1)).toBe('pencere');
  });

  it('bildirim uygulamanın dilinde yazılır', () => {
    setLocale('en');
    const sistem = sahteSistem();
    new ApprovalAttention(sistem.ports, true).begin('Brave', '654321');
    expect(sistem.olaylar).toContain('bildirim: Brave wants to connect. Security code: 654321');
  });

  it('bildirime tıklayınca pencere yeniden öne getirilir', () => {
    const sistem = sahteSistem();
    new ApprovalAttention(sistem.ports, true).begin('Chrome', '123456');
    sistem.olaylar.length = 0;
    sistem.tikla();
    expect(sistem.olaylar).toEqual(['pencere']);
  });

  it('onay cevaplanınca (ya da süresi dolunca) dikkat isteği durur, bildirim kapanır; ikinci kez kapatılmaz', () => {
    const sistem = sahteSistem();
    const dikkat = new ApprovalAttention(sistem.ports, true);
    dikkat.begin('Chrome', '123456');
    sistem.olaylar.length = 0;
    dikkat.end();
    dikkat.end();
    expect(sistem.olaylar).toEqual(['pencere eski hâlinde', 'dikkat bitti', 'bildirim kapandı']);
  });

  it('yeni onay öncekinin dikkat isteğini ve bildirimini kapatır: aynı anda tek bildirim', () => {
    const sistem = sahteSistem();
    const dikkat = new ApprovalAttention(sistem.ports, true);
    dikkat.begin('Chrome', '111111');
    sistem.olaylar.length = 0;
    dikkat.begin('Brave', '222222');
    expect(sistem.olaylar).toEqual([
      'pencere eski hâlinde',
      'dikkat bitti',
      'bildirim kapandı',
      'pencere hazır',
      'dikkat',
      'bildirim: Brave bağlanmak istiyor. Güvenlik kodu: 222222',
    ]);
  });

  it('sistem bildirimi desteklemiyorsa yalnız dikkat istenir', () => {
    const sistem = sahteSistem(false);
    const dikkat = new ApprovalAttention(sistem.ports, true);
    dikkat.begin('Chrome', '123456');
    dikkat.end();
    expect(sistem.olaylar).toEqual(['pencere hazır', 'dikkat', 'pencere eski hâlinde', 'dikkat bitti']);
  });

  it('uçtan uca testte dikkat istenmez, bildirim çıkmaz (pencere yine hazırlanır: onayı test arayüzü verir)', () => {
    const sistem = sahteSistem();
    const dikkat = new ApprovalAttention(sistem.ports, false);
    dikkat.begin('Chrome', '123456');
    dikkat.end();
    expect(sistem.olaylar).toEqual(['pencere hazır', 'pencere eski hâlinde']);
  });
});

/** Mac'in Dock'u: görünürlüğü ve zıplamaları (Electron app.dock). show() Promise döner, simge görününce çözülür. */
function sahteDock(gorunur: boolean) {
  const olaylar: string[] = [];
  const dock: DockPort & { gorunur: boolean } = {
    gorunur,
    isVisible() {
      return this.gorunur;
    },
    show() {
      olaylar.push('göster');
      this.gorunur = true;
      return Promise.resolve();
    },
    hide() {
      olaylar.push('gizle');
      this.gorunur = false;
    },
    bounce: () => {
      olaylar.push('zıpla');
      return 7;
    },
    cancelBounce: (id) => olaylar.push(`zıplama bitti ${id}`),
  };
  return { dock, olaylar };
}

describe("Mac'te onayın Dock simgesi (attract)", () => {
  it('menü çubuğunda gizli çalışan uygulamada Dock simgesi onay için görünür, onay bitince yeniden gizlenir', async () => {
    const { dock, olaylar } = sahteDock(false);
    const stop = dockAttention(dock, () => false);
    await Promise.resolve();
    expect(olaylar).toEqual(['göster', 'zıpla']);
    stop();
    await Promise.resolve();
    expect(olaylar).toEqual(['göster', 'zıpla', 'zıplama bitti 7', 'gizle']);
    expect(dock.gorunur).toBe(false);
  });

  it('kullanıcı simgeye ya da bildirime tıklayıp pencereyi açtıysa Dock simgesi kalır', async () => {
    const { dock, olaylar } = sahteDock(false);
    const stop = dockAttention(dock, () => true);
    await Promise.resolve();
    stop();
    await Promise.resolve();
    expect(olaylar).not.toContain('gizle');
    expect(dock.gorunur).toBe(true);
  });

  it('Dock simgesi önceden görünüyorsa onay bitince ona dokunulmaz', async () => {
    const { dock, olaylar } = sahteDock(true);
    const stop = dockAttention(dock, () => false);
    await Promise.resolve();
    stop();
    await Promise.resolve();
    expect(olaylar).not.toContain('gizle');
    expect(dock.gorunur).toBe(true);
  });

  it('simge görünmeden onay biterse zıplamaz, görününce yeniden gizlenir', async () => {
    const { dock, olaylar } = sahteDock(false);
    const stop = dockAttention(dock, () => false);
    stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(olaylar).toEqual(['göster', 'gizle']);
    expect(dock.gorunur).toBe(false);
  });

  it('yeni onay öncekinin hemen ardından gelirse simge görünür kalır ve zıplar, son onay bitince gizlenir', async () => {
    const { dock, olaylar } = sahteDock(false);
    const ilk = dockAttention(dock, () => false);
    await Promise.resolve();
    ilk();
    const ikinci = dockAttention(dock, () => false);
    await Promise.resolve();
    await Promise.resolve();
    expect(dock.gorunur).toBe(true);
    expect(olaylar.at(-1)).toBe('zıpla');
    ikinci();
    await Promise.resolve();
    expect(dock.gorunur).toBe(false);
  });
});
