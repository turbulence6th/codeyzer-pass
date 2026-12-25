import { describe, expect, it } from 'vitest';
import { leavesApp } from '../../ui/leaveClick';

function sayfa(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body;
}

describe('leavesApp: tıklanan öğe kullanıcıyı uygulamadan çıkarır mı', () => {
  it('dış bağlantı, e-posta bağlantısı ve dosya kutusu çıkarır (bağlantının içindeki simge de)', () => {
    const body = sayfa(
      '<a id="site" href="https://chromewebstore.google.com/x" target="_blank"><span id="ic">i</span></a>' +
        '<a id="posta" href="mailto:support@codeyzer.com">e-posta</a><input id="dosya" type="file">'
    );
    expect(leavesApp(body.querySelector('#site'))).toBe(true);
    expect(leavesApp(body.querySelector('#ic'))).toBe(true);
    expect(leavesApp(body.querySelector('#posta'))).toBe(true);
    expect(leavesApp(body.querySelector('#dosya'))).toBe(true);
  });

  it('uygulamanın içindeki bağlantı, düğme ve metin kutusu çıkarmaz', () => {
    const body = sayfa('<a id="ic" href="#/ayarlar">Ayarlar</a><button id="dugme">Kaydet</button><input id="metin" type="text">');
    expect(leavesApp(body.querySelector('#ic'))).toBe(false);
    expect(leavesApp(body.querySelector('#dugme'))).toBe(false);
    expect(leavesApp(body.querySelector('#metin'))).toBe(false);
    expect(leavesApp(null)).toBe(false);
  });
});
