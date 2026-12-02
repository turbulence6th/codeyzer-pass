import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coveredAt, visibleArea } from '../../contentScript/visibility';

// happy-dom'da sayfa düzeni ve elementsFromPoint yok: kutuların yeri ve noktadaki öğeler elle verilir
type Box = { left: number; top: number; width: number; height: number };

function place(element: Element, box: Box): void {
  const rect = { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height };
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ ...rect, toJSON: () => rect } as DOMRect);
}

/** Noktada en üstte çizilenler (en üstteki önce); kapsam: belge ya da bir gölge kökü. */
function stack(scope: Document | ShadowRoot, elements: Element[]): void {
  (scope as Document).elementsFromPoint = () => elements;
}

const byId = (id: string) => document.getElementById(id)!;
const none = () => false;

describe('alan ekranda görünüyor mu (simge ve liste en üst katmanda)', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header id="baslik" style="position: sticky; top: 0">Başlık <a id="baglanti">Giriş</a></header>
      <div id="pencere" style="position: fixed">
        <label id="sarmal"><input id="u"><button id="goster">Göster</button></label>
      </div>
      <div id="kutu" style="overflow-x: auto; overflow-y: auto"><div style="display: contents"><input id="k"></div></div>
      <div id="cerez" style="position: fixed">Çerez uyarısı</div>`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (document as Partial<Document>).elementsFromPoint;
  });

  it('sitenin sabit başlığı ya da çerez uyarısı alanın üstündeyse örtülüdür', () => {
    stack(document, [byId('baglanti'), byId('baslik'), byId('u')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(true);
    stack(document, [byId('cerez'), byId('u')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(true);
  });

  it('alanın kendi parçası (parolayı göster düğmesi, etiket) ya da sabit penceredeki alanın komşusu örtmez', () => {
    // Düğme alanın sağında, simgenin yerinde: aynı sarmalın içinde
    stack(document, [byId('goster'), byId('sarmal'), byId('u')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(false);
    // Alanın kendisi sabit pencerede: pencerenin kendi zemini alanı örtmüyor
    stack(document, [byId('pencere')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(false);
    stack(document, [byId('u')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(false);
    // Hiçbir şey yok (pencerenin dışı)
    stack(document, []);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(false);
  });

  it('eklentinin kendi katmanı sayılmaz: simge alanın üstünde durur', () => {
    const overlay = document.createElement('div');
    overlay.setAttribute('style', 'position: fixed');
    document.documentElement.append(overlay);
    stack(document, [overlay, byId('u')]);
    expect(coveredAt(byId('u'), 10, 10, none)).toBe(true);
    expect(coveredAt(byId('u'), 10, 10, (element) => element === overlay)).toBe(false);
    overlay.remove();
  });

  it('gölge kökünün içindeki alan: noktadaki öğe kökün içinde aranır', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<div id="ust" style="position: sticky">Kökün başlığı</div><input id="ic">';
    const field = shadow.getElementById('ic')!;
    stack(document, [host]);
    stack(shadow, [field]);
    expect(coveredAt(field, 10, 10, none)).toBe(false);
    stack(shadow, [shadow.getElementById('ust')!, field]);
    expect(coveredAt(field, 10, 10, none)).toBe(true);
  });

  it('görünebileceği bölge: pencere ile kaydırılan kutuların kesişimi; sabit öğeyi üstündekiler kırpmaz', () => {
    place(byId('kutu'), { left: 40, top: 120, width: 400, height: 220 });
    expect(visibleArea(byId('k'))).toEqual({ left: 40, top: 120, right: 440, bottom: 340 });
    expect(visibleArea(byId('baglanti'))).toEqual({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    // Sabit pencerenin içi: pencere kırpmıyor, üstündeki kutular da kırpamaz
    byId('pencere').style.overflowY = 'hidden';
    place(byId('pencere'), { left: 100, top: 100, width: 300, height: 200 });
    document.body.style.overflowY = 'hidden';
    place(document.body, { left: 0, top: 0, width: 50, height: 50 });
    expect(visibleArea(byId('u'))).toEqual({ left: 100, top: 100, right: 400, bottom: 300 });
  });
});
