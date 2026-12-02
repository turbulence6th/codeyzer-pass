// Mağaza panellerini (Chrome Web Store Developer Dashboard gibi, API'si olmayan sayfalar) kullanıcının giriş yaptığı
// AYRI tarayıcı profilinde elle sürmek için komut satırı aracı (profil ve bağlantı: tarayiciProfili.mjs). Pencere
// görünürdür: kullanıcı her adımı görür; geri alınması zor düğmelere (yayınla, incelemeye gönder) bu araç basmaz.
// Tekrarlanan işler betiğe dökülür (Chrome Web Store: chromePanel.mjs).
//
//   node scripts/magaza/tarayici.mjs giris [adres]       profili hata ayıklamasız açar: Google'a giriş burada yapılır,
//                                                        pencere kapatılır, oturum profilde kalır (sonra `ac`)
//   node scripts/magaza/tarayici.mjs ac [adres]          tarayıcıyı hata ayıklamayla açar (açıksa adresi yeni sekmede)
//   node scripts/magaza/tarayici.mjs sekmeler            açık sekmeler
//   node scripts/magaza/tarayici.mjs js '<ifade>'        etkin sekmede çalıştırır, sonucu JSON yazar
//   node scripts/magaza/tarayici.mjs ekran <dosya.png>   etkin sekmenin ekran görüntüsü
//   node scripts/magaza/tarayici.mjs tikla <x> <y>       gerçek fare tıklaması (görünüm alanı koordinatı)
//   node scripts/magaza/tarayici.mjs yaz '<metin>'       odaktaki alana gerçek yazma (insertText); '@dosya' metni dosyadan okur
//   node scripts/magaza/tarayici.mjs dosya '<css>' <dosya...> [--sira N]   dosya kutusuna dosya verir (seçme penceresi
//                                                        açılmaz); --sira: seçiciye uyan N. kutu (0'dan)
//   node scripts/magaza/tarayici.mjs git <adres>         etkin sekmeyi adrese götürür
// Etkin sekme: adresinde --sekme <parça> geçen ilk sayfa; verilmezse ilk sayfa. zsh tırnaksız değişkeni sözcüklere
// bölmez: koordinatları bir değişkenden veriyorsan ${=R} yaz.
import fs from 'node:fs';
import path from 'node:path';
import { PROFILE, alive, connect, openBrowser, openForLogin, pages, port } from './tarayiciProfili.mjs';

const [command, ...rest] = process.argv.slice(2);
const tabFlag = rest.indexOf('--sekme');
const tabPart = tabFlag >= 0 ? rest.splice(tabFlag, 2)[1] : undefined;
const orderFlag = rest.indexOf('--sira');
const order = orderFlag >= 0 ? Number(rest.splice(orderFlag, 2)[1]) : 0;

if (command === 'giris') {
  await openForLogin(rest[0]);
  console.log('giriş penceresi açık (hata ayıklama kapalı): giriş yap, sonra pencereyi kapat');
  process.exit(0);
}
if (command === 'ac') {
  const p = await openBrowser(rest[0]);
  console.log(`tarayıcı açık (port ${p}, profil ${PROFILE})`);
  process.exit(0);
}
const p = port();
if (!(await alive(p))) throw new Error('tarayıcı açık değil: önce `node scripts/magaza/tarayici.mjs ac <adres>`');
if (command === 'sekmeler') {
  for (const t of await pages(p)) console.log(`${t.title.slice(0, 60)} · ${t.url}`);
  process.exit(0);
}
const tab = await connect(p, tabPart);
try {
  if (command === 'js') {
    console.log(JSON.stringify(await tab.js(rest[0]), null, 1));
  } else if (command === 'ekran') {
    const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(rest[0], Buffer.from(data, 'base64'));
    console.log(`ekran ${rest[0]} · ${tab.target.url}`);
  } else if (command === 'tikla') {
    const [x, y] = rest.map(Number);
    for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    console.log(`tıklandı ${x},${y}`);
  } else if (command === 'yaz') {
    const text = rest[0].startsWith('@') ? fs.readFileSync(rest[0].slice(1), 'utf8') : rest[0];
    await tab.send('Input.insertText', { text });
    console.log(`yazıldı (${[...text].length} karakter)`);
  } else if (command === 'dosya') {
    const [selector, ...files] = rest;
    const { root } = await tab.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeIds } = await tab.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    const nodeId = nodeIds[order];
    if (!nodeId) throw new Error(`dosya kutusu yok: ${selector} (${order}. sırada; ${nodeIds.length} kutu)`);
    await tab.send('DOM.setFileInputFiles', { nodeId, files: files.map((file) => path.resolve(file)) });
    console.log(`dosya verildi: ${files.map((file) => path.basename(file)).join(', ')}`);
  } else if (command === 'git') {
    await tab.send('Page.navigate', { url: rest[0] });
    console.log(`gidildi ${rest[0]}`);
  } else {
    throw new Error(`bilinmeyen komut: ${command}`);
  }
} finally {
  tab.close();
}
