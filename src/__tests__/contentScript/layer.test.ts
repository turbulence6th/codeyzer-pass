import { afterEach, describe, expect, it } from 'vitest';
import { distorted, layerOf } from '../../contentScript/layer';

// Alanın penceresi (modal) ve eklentinin kabının penceredeki yeri. happy-dom'da sayfa düzeni yoktur: kutusu gereken
// durumlarda öğenin kutusu testte verilir. Tarayıcının en üst katmanı (showModal, :modal) ve gerçek yerleşim tarayıcı
// testinde (tarayici/satirIci.test.ts › giriş formu pencerede).
const byId = (id: string) => document.getElementById(id) as HTMLElement;
const box = (element: Element, width: number, height: number) => {
  element.getBoundingClientRect = () => new DOMRect(0, 0, width, height);
};

describe('alanın penceresi (layer.ts)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('pencere: <dialog>, role=dialog ya da alertdialog, aria-modal=true; en yakını; pencere yoksa sayfanın en üst katmanı', () => {
    document.body.innerHTML = `
      <input id="disarida">
      <dialog id="d" open><input id="a"></dialog>
      <div id="r" role="dialog"><input id="b"></div>
      <div id="u" role="ALERTDIALOG"><input id="c"></div>
      <div id="m" aria-modal="true"><input id="e"></div>
      <div id="dis" role="dialog"><section id="ic" role="presentation dialog"><input id="f"></section></div>
      <div id="kapali" popover><input id="g"></div>`;
    expect(layerOf(byId('disarida'))).toBeUndefined();
    expect(layerOf(byId('a'))?.element).toBe(byId('d'));
    expect(layerOf(byId('b'))?.element).toBe(byId('r'));
    expect(layerOf(byId('c'))?.element).toBe(byId('u'));
    expect(layerOf(byId('e'))?.element).toBe(byId('m'));
    // İç içe pencerede en yakını (rol listesinde dialog da sayılır)
    expect(layerOf(byId('f'))?.element).toBe(byId('ic'));
    // Kapalı popover pencere değildir (içindeki kutu zaten görünmez)
    expect(layerOf(byId('g'))).toBeUndefined();
  });

  it('gölge kökündeki alanın penceresi de bulunur', () => {
    document.body.innerHTML = '<div id="pencere" role="dialog"><div id="bilesen"></div></div>';
    const shadow = byId('bilesen').attachShadow({ mode: 'open' });
    shadow.innerHTML = '<form><input id="ic"></form>';
    const input = shadow.getElementById('ic') as HTMLInputElement;
    expect(layerOf(input)?.element).toBe(byId('pencere'));
  });

  it('kap pencerenin görünen kutusuna konur: pencere öğesinin kendisi (Radix, Reka UI, <dialog>)', () => {
    document.body.innerHTML = '<div id="pencere" role="dialog"><form id="form"><input id="u"></form></div>';
    box(byId('pencere'), 420, 300);
    box(byId('form'), 372, 200);
    expect(layerOf(byId('u'))?.card).toBe(byId('pencere'));
  });

  it('Headless UI gibi: role=dialog boyutsuz dış kapta, aradaki ortalama kapları bütün sayfa kadar: kap içteki panele konur', () => {
    document.body.innerHTML = `
      <div id="kok" role="dialog" aria-modal="true">
        <div id="sabit"><div id="ortala"><div id="panel"><form id="form"><input id="u"></form></div></div></div>
      </div>`;
    box(byId('kok'), 0, 0);
    box(byId('sabit'), innerWidth, innerHeight);
    box(byId('ortala'), innerWidth, innerHeight);
    box(byId('panel'), 448, 320);
    box(byId('form'), 400, 220);
    const layer = layerOf(byId('u'));
    expect(layer?.element).toBe(byId('kok'));
    expect(layer?.card).toBe(byId('panel'));
  });

  it('kabı taşıyamayacak öğeye konmaz: gölge kökü olan öğe (çocuğu yuvaya düşmezse çizilmez) ve etiket (tıklamayı kutuya verir)', () => {
    document.body.innerHTML = '<div id="pencere" role="dialog"><div id="bilesen"><label id="etiket">E-posta<input id="u"></label></div></div>';
    byId('bilesen').attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
    box(byId('pencere'), 0, 0);
    box(byId('bilesen'), 400, 200);
    box(byId('etiket'), 380, 40);
    // Kutusu olan iki aday da uygun değil: ilk uygun aday (pencere) kalır
    expect(layerOf(byId('u'))?.card).toBe(byId('pencere'));
  });

  it('happy-dom\'da en üst katman (showModal, :popover-open) bilinmez: pencere sayfanın katmanında sayılır', () => {
    document.body.innerHTML = '<dialog id="d" open><input id="u"></dialog>';
    expect(layerOf(byId('u'))?.topLayer).toBe(false);
  });

  it('bozan çizim: kabın kendisinde ya da atalarında saydamlık, süzgeç, arka plan süzgeci, kırpma yolu, karışım', () => {
    document.body.innerHTML = '<div id="dis"><div id="ic"><div id="kap"></div></div></div>';
    expect(distorted(byId('kap'))).toBe(false);
    for (const [property, value] of [
      ['opacity', '0.5'],
      ['filter', 'blur(2px)'],
      ['backdrop-filter', 'blur(8px)'],
      ['clip-path', 'inset(10px)'],
      ['mix-blend-mode', 'multiply'],
    ]) {
      byId('dis').style.setProperty(property, value);
      expect(distorted(byId('kap')), property).toBe(true);
      byId('dis').style.removeProperty(property);
    }
    byId('kap').style.opacity = '0.01';
    expect(distorted(byId('kap'))).toBe(true);
  });
});
