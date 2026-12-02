// Pencerede (modal) giriş: sitelerin giriş pencerelerinin kapanma biçimlerinin birkaç satırlık taklitleri. Deneme
// sitesinin "Pencerede giriş" sayfası (sunucu.mjs) ve gerçek tarayıcı testleri (src/__tests__/tarayici/satirIci.test.ts)
// aynı taklitleri kullanır. Bağımlılığı yok. Her pencere açılınca dinleyicilerini kurar, kapanınca kaldırır (gerçek
// kütüphaneler gibi): aynı sayfadaki pencereler birbirine karışmaz.

/** Pencereler: ad (kutuların ve düğmelerin kimliğinde), başlık ve kapanma biçimi. */
export const PENCERELER = [
  {
    ad: 'kabarma',
    baslik: 'a) Dışarı tıklayınca kapanan',
    ozet: 'Belgede, kabarma evresinde tıklama: hedef pencerenin dışındaysa kapanır.',
  },
  {
    ad: 'yakalama',
    baslik: 'b) Basınca kapanan (Headless UI gibi)',
    ozet:
      'Belgede, yakalama evresinde pointerdown ve mousedown. role=dialog dıştaki kapta, dışarıyı içteki panel ölçer.',
  },
  {
    ad: 'odak',
    baslik: 'c) Odak dışarı çıkınca kapanan (Radix gibi)',
    ozet: 'Basış ya da odak pencerenin dışındaysa kapanır; odak tuzağı dışarı giden odağı geri alır; Escape yakalamada.',
  },
  {
    ad: 'diyalog',
    baslik: 'd) <dialog>.showModal()',
    ozet: 'Tarayıcının en üst katmanı: pencerenin dışı tıklanamaz. Arka plana tıklayınca kapanır, Escape\'i tarayıcı kapatır.',
  },
  {
    ad: 'ortali',
    baslik: 'e) transform ile ortalanmış, overflow: hidden',
    ozet: 'translate(-50%, -50%) ile ortalanmış, taşanı kesen pencere; dışarı tıklayınca kapanır.',
  },
];

export const PENCERE_STILI = `
  .pencere-dugmeleri { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
  .pencere-arka { position: fixed; inset: 0; z-index: 1000; background: rgb(15 23 42 / 0.45); }
  .pencere, .pencere-panel, .pencere-diyalog { box-sizing: border-box; width: 420px; max-width: calc(100vw - 32px);
    padding: 24px; border-radius: 14px; background: #fff; color: #1f2328; box-shadow: 0 24px 60px rgb(0 0 0 / 0.3); }
  .pencere { position: fixed; z-index: 1001; inset: 0; height: fit-content; margin: auto; }
  .pencere[hidden], [hidden] > .pencere-ortala { display: none; }
  .pencere-ortala { position: fixed; inset: 0; z-index: 1001; display: flex; align-items: center; justify-content: center; }
  .pencere-diyalog { padding: 0; border: 0; }
  .pencere-diyalog::backdrop { background: rgb(15 23 42 / 0.45); }
  .pencere-diyalog .pencere-ic { padding: 24px; }
  .pencere-ortali { inset: auto; left: 50%; top: 50%; margin: 0; transform: translate(-50%, -50%); overflow: hidden; }
  .pencere-form h2 { margin: 0 0 12px; font-size: 18px; }
  .pencere-form label { display: block; margin: 10px 0 4px; font-size: 14px; font-weight: 600; }
  .pencere-form input { display: block; box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px;
    border: 1px solid #c8ccd2; border-radius: 8px; font-size: 15px; }
  .pencere-form button { margin-top: 16px; height: 40px; padding: 0 18px; border: 0; border-radius: 8px;
    background: #24292f; color: #fff; font: inherit; font-weight: 600; }
`;

const form = (ad, action) => `<form class="pencere-form" method="post" action="${action}">
  <h2>Giriş yap</h2>
  <label for="${ad}-eposta">E-posta</label><input id="${ad}-eposta" type="email" name="email" autocomplete="username">
  <label for="${ad}-parola">Şifre</label><input id="${ad}-parola" type="password" name="password" autocomplete="current-password">
  <button>Giriş yap</button></form>`;

/** Sayfanın gövdesi: pencereleri açan düğmeler ve beş pencere (kapalı). action: formların gönderildiği yer. */
export function pencereler(action = '/hosgeldin') {
  const dugmeler = PENCERELER.map(({ ad, baslik }) => `<button type="button" class="dugme" data-ac="${ad}">${baslik.replace('<', '&lt;')}</button>`);
  return `<div class="pencere-dugmeleri">${dugmeler.join('')}</div>
  <div class="pencere-arka" data-arka="kabarma" hidden></div>
  <div class="pencere" id="pencere-kabarma" role="dialog" aria-modal="true" aria-label="Giriş" hidden>${form('kabarma', action)}</div>
  <div id="pencere-yakalama" role="dialog" aria-modal="true" aria-label="Giriş" hidden>
    <div class="pencere-arka"></div>
    <div class="pencere-ortala"><div class="pencere-panel">${form('yakalama', action)}</div></div>
  </div>
  <div class="pencere-arka" data-arka="odak" hidden></div>
  <div class="pencere" id="pencere-odak" role="dialog" aria-modal="true" aria-label="Giriş" tabindex="-1" hidden>${form('odak', action)}</div>
  <dialog class="pencere-diyalog" id="pencere-diyalog" aria-label="Giriş" closedby="any"><div class="pencere-ic">${form('diyalog', action)}</div></dialog>
  <div class="pencere-arka" data-arka="ortali" hidden></div>
  <div class="pencere pencere-ortali" id="pencere-ortali" role="dialog" aria-modal="true" aria-label="Giriş" hidden>${form('ortali', action)}</div>`;
}

/** Pencerelerin davranışı (sayfanın betiği). window.pencereAc(ad) açar, window.pencereAcik(ad) açık mı söyler. */
export const PENCERE_BETIGI = `(() => {
  const acik = new Map();
  const escape = (ad) => (event) => { if (event.key === 'Escape') kapat(ad); };
  // Açan tıklama dışarı sayılmasın: dinleyiciler bir sonraki görevde kurulur (Radix ve Headless UI gibi)
  const sonra = (kur) => { const zaman = setTimeout(kur); return () => clearTimeout(zaman); };
  const kurulum = {
    // a) Belgede, kabarma evresinde: tıklamanın hedefi pencerenin dışındaysa kapanır
    kabarma(pencere) {
      const tik = (event) => { if (!pencere.contains(event.target)) kapat('kabarma'); };
      const tus = escape('kabarma');
      const iptal = sonra(() => document.addEventListener('click', tik));
      document.addEventListener('keydown', tus);
      return () => { iptal(); document.removeEventListener('click', tik); document.removeEventListener('keydown', tus); };
    },
    // b) Headless UI gibi: role=dialog dıştaki kapta, dışarıyı içteki panel ölçer; yakalama evresinde, basışta
    yakalama(pencere) {
      const panel = pencere.querySelector('.pencere-panel');
      const bas = (event) => { if (!panel.contains(event.composedPath()[0])) kapat('yakalama'); };
      const tus = escape('yakalama');
      const iptal = sonra(() => { document.addEventListener('pointerdown', bas, true); document.addEventListener('mousedown', bas, true); });
      addEventListener('keydown', tus);
      return () => {
        iptal();
        document.removeEventListener('pointerdown', bas, true);
        document.removeEventListener('mousedown', bas, true);
        removeEventListener('keydown', tus);
      };
    },
    // c) Radix gibi: basış ya da odak pencerenin dışındaysa kapanır; odak tuzağı dışarı giden odağı son kutuya geri alır;
    // Escape belgede, yakalama evresinde
    odak(pencere) {
      let son = null;
      const bas = (event) => { if (!pencere.contains(event.target)) kapat('odak'); };
      const odak = (event) => { if (pencere.contains(event.target)) son = event.target; else kapat('odak'); };
      const cikis = (event) => { if (event.relatedTarget && !pencere.contains(event.relatedTarget)) son?.focus(); };
      const tus = escape('odak');
      const iptal = sonra(() => document.addEventListener('pointerdown', bas));
      document.addEventListener('focusin', odak);
      pencere.addEventListener('focusout', cikis);
      document.addEventListener('keydown', tus, true);
      return () => {
        iptal();
        document.removeEventListener('pointerdown', bas);
        document.removeEventListener('focusin', odak);
        pencere.removeEventListener('focusout', cikis);
        document.removeEventListener('keydown', tus, true);
      };
    },
    // d) <dialog>.showModal(): arka plana (::backdrop) tıklama pencerenin kendisine gelir; Escape'i tarayıcı kapatır
    diyalog(pencere) {
      const tik = (event) => { if (event.target === pencere) pencere.close(); };
      const kapandi = () => kapat('diyalog');
      pencere.addEventListener('click', tik);
      pencere.addEventListener('close', kapandi);
      pencere.showModal();
      return () => {
        pencere.removeEventListener('click', tik);
        pencere.removeEventListener('close', kapandi);
        if (pencere.open) pencere.close();
      };
    },
    // e) translate(-50%, -50%) ile ortalanmış, taşanı kesen pencere; a) gibi dışarı tıklayınca kapanır
    ortali(pencere) {
      const tik = (event) => { if (!pencere.contains(event.target)) kapat('ortali'); };
      const tus = escape('ortali');
      const iptal = sonra(() => document.addEventListener('click', tik));
      document.addEventListener('keydown', tus);
      return () => { iptal(); document.removeEventListener('click', tik); document.removeEventListener('keydown', tus); };
    },
  };
  const parcalar = (ad) => [document.getElementById('pencere-' + ad), document.querySelector('[data-arka="' + ad + '"]')];
  function ac(ad) {
    if (acik.has(ad)) return;
    const [pencere, arka] = parcalar(ad);
    if (arka) arka.hidden = false;
    pencere.hidden = false;
    acik.set(ad, kurulum[ad](pencere));
    document.getElementById(ad + '-eposta').focus();
  }
  function kapat(ad) {
    const birak = acik.get(ad);
    if (!birak) return;
    acik.delete(ad);
    birak();
    for (const parca of parcalar(ad)) if (parca && parca.localName !== 'dialog') parca.hidden = true;
    document.querySelector('[data-ac="' + ad + '"]')?.focus();
  }
  window.pencereAc = ac;
  window.pencereAcik = (ad) => acik.has(ad);
  for (const dugme of document.querySelectorAll('[data-ac]')) dugme.addEventListener('click', () => ac(dugme.dataset.ac));
})();`;
