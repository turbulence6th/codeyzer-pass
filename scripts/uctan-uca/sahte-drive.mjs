// Sahte Google Drive (bağımlılıksız Node sunucusu; TEST_STRATEJISI.md 9.6): uçtan uca test kipindeki masaüstüler
// (CZ_SAHTE_DRIVE=http://adres:kapı, desktop/src/endToEnd.ts › fakeDriveOrigin) Drive'ın isteklerini kullanıcının hesabı
// yerine buraya yollar. Yalnız DriveCloudPostService'in kullandığı Drive v3 alt kümesi vardır:
//   GET    /drive/v3/files?spaces=appDataFolder&q=...&pageSize&pageToken&orderBy=createdTime   (liste)
//   GET    /drive/v3/files/<kimlik>?alt=media                                                  (içerik)
//   DELETE /drive/v3/files/<kimlik>
//   POST   /drive/v3/files/<kimlik>  X-HTTP-Method-Override: PATCH, {appProperties}                (alındı işareti; birleşir)
//   POST   /upload/drive/v3/files?uploadType=multipart                                         (yükleme)
//   GET    /drive/v3/about?fields=user(emailAddress)
// q yalnız "appProperties has { key='k' and value='v' }" koşullarının "and"le birleşimidir. Belirteç denetlenmez, yalnız
// "Authorization: Bearer ..." başlığı istenir (yoksa 401, Drive gibi).
//
// Dosyalar bir klasörde durur ki mektupların düşüp kalktığı görülsün: her dosya için <kimlik>.json (ad, appProperties,
// oluşturulma zamanı, boyut) ve <kimlik>.icerik (mühürlü zarf; okunamaz, şifrelidir). Kimlik türle ve zamanla başlar
// (mektup-..., okur-...). Kullanım: node scripts/uctan-uca/sahte-drive.mjs --klasor <klasör> [--kapi 8080] [--adres 0.0.0.0]
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SAHTE_HESAP = 'deneme@sahte-drive.invalid';
const KOSUL = /^appProperties has \{ key='((?:[^'\\]|\\.)*)' and value='((?:[^'\\]|\\.)*)' \}/;
const KIMLIK = /^[A-Za-z0-9_-]{1,120}$/;
const EN_BUYUK_GOVDE = 16 * 1024 * 1024;

const coz = (deger) => deger.replace(/\\(.)/g, '$1');

/** q'yu koşullara ayırır; tanımadığı sorguda undefined (400). */
export function sorguyuCoz(q) {
  const kosullar = [];
  let kalan = q.trim();
  while (kalan) {
    const eslesme = KOSUL.exec(kalan);
    if (!eslesme) return undefined;
    kosullar.push([coz(eslesme[1]), coz(eslesme[2])]);
    kalan = kalan.slice(eslesme[0].length).trim();
    if (kalan.startsWith('and ')) kalan = kalan.slice(4).trim();
    else if (kalan) return undefined;
  }
  return kosullar;
}

const json = (cevap, durum, govde) => {
  cevap.writeHead(durum, { 'content-type': 'application/json; charset=UTF-8' }).end(JSON.stringify(govde));
};
const hata = (cevap, durum, mesaj, sebep) => json(cevap, durum, { error: { code: durum, message: mesaj, errors: [{ reason: sebep, message: mesaj }] } });

async function govdeyiOku(istek) {
  const parcalar = [];
  let boy = 0;
  for await (const parca of istek) {
    boy += parca.length;
    if (boy > EN_BUYUK_GOVDE) throw Object.assign(new Error('Gövde çok büyük.'), { durum: 413 });
    parcalar.push(parca);
  }
  return Buffer.concat(parcalar).toString('utf8');
}

/** multipart/related: ilk bölüm JSON üst bilgi, ikincisi içerik (DriveCloudPostService › upload). */
function cokParcaliCoz(govde, turu) {
  const sinir = /boundary=([^;]+)/.exec(turu ?? '')?.[1]?.replace(/^"|"$/g, '');
  if (!sinir) return undefined;
  const bolumler = govde.split(`--${sinir}`).slice(1, 3);
  if (bolumler.length < 2) return undefined;
  const [ust, icerik] = bolumler.map((bolum) => {
    const bas = bolum.indexOf('\r\n\r\n');
    return bas < 0 ? undefined : bolum.slice(bas + 4).replace(/\r\n$/, '');
  });
  if (ust === undefined || icerik === undefined) return undefined;
  try {
    return { ust: JSON.parse(ust), icerik };
  } catch {
    return undefined;
  }
}

/** Klasördeki dosyalar (oluşturulma sırasıyla). Yarım yazılmış dosya (.json'u olmayan) görünmez. */
async function dosyalar(klasor) {
  const adlar = (await readdir(klasor)).filter((ad) => ad.endsWith('.json'));
  const liste = [];
  for (const ad of adlar) {
    try {
      liste.push(JSON.parse(await readFile(path.join(klasor, ad), 'utf8')));
    } catch {
      // Silinmekte olan ya da elle bozulan dosya
    }
  }
  return liste.sort((a, b) => a.createdTime.localeCompare(b.createdTime) || a.id.localeCompare(b.id));
}

/**
 * Sunucuyu kurar (dinlemeye başlatmaz). gunluk: her isteğin özeti (yöntem, yol, durum) için; verilmezse yazılmaz.
 */
export function sahteDrive({ klasor, gunluk } = {}) {
  if (!klasor) throw new Error('klasor gerekli');
  let sira = 0;
  const yeniKimlik = (tur) => `${KIMLIK.test(tur) ? tur : 'dosya'}-${new Date().toISOString().replace(/[-:.TZ]/g, '')}-${String(++sira).padStart(4, '0')}-${randomBytes(3).toString('hex')}`;

  async function isle(istek, cevap, adres) {
    if (!/^Bearer \S+/.test(istek.headers.authorization ?? '')) return hata(cevap, 401, 'Request is missing required authentication credential.', 'authError');
    const yol = adres.pathname;
    const dosyaKimligi = /^\/drive\/v3\/files\/([^/]+)$/.exec(yol)?.[1];
    if (dosyaKimligi !== undefined && !KIMLIK.test(dosyaKimligi)) return hata(cevap, 404, 'File not found.', 'notFound');

    if (istek.method === 'GET' && yol === '/drive/v3/files') {
      if (adres.searchParams.get('spaces') !== 'appDataFolder') return hata(cevap, 400, 'Only appDataFolder is supported.', 'invalidParameter');
      const kosullar = sorguyuCoz(adres.searchParams.get('q') ?? '');
      if (!kosullar) return hata(cevap, 400, 'Invalid Value', 'invalid');
      const boy = Math.max(1, Math.min(1000, Number(adres.searchParams.get('pageSize') ?? 100) || 100));
      const bas = Number(adres.searchParams.get('pageToken') ?? 0) || 0;
      const uyan = (await dosyalar(klasor)).filter((d) => kosullar.every(([k, v]) => d.appProperties?.[k] === v));
      const files = uyan.slice(bas, bas + boy).map((d) => ({ id: d.id, appProperties: d.appProperties, size: String(d.size) }));
      return json(cevap, 200, { files, ...(bas + boy < uyan.length && { nextPageToken: String(bas + boy) }) });
    }
    if (istek.method === 'GET' && dosyaKimligi && adres.searchParams.get('alt') === 'media') {
      try {
        const icerik = await readFile(path.join(klasor, `${dosyaKimligi}.icerik`));
        cevap.writeHead(200, { 'content-type': 'application/json' }).end(icerik);
      } catch {
        hata(cevap, 404, `File not found: ${dosyaKimligi}.`, 'notFound');
      }
      return;
    }
    if (istek.method === 'DELETE' && dosyaKimligi) {
      try {
        await rm(path.join(klasor, `${dosyaKimligi}.json`));
      } catch {
        return hata(cevap, 404, `File not found: ${dosyaKimligi}.`, 'notFound');
      }
      await rm(path.join(klasor, `${dosyaKimligi}.icerik`), { force: true });
      return cevap.writeHead(204).end();
    }
    // Üst bilgiyi değiştirmek (PATCH, POST ve X-HTTP-Method-Override ile; POSTA_VE_BULUT.md 3.12 › Alındı işareti): appProperties
    // birleşir, içerik kalır
    if (istek.method === 'POST' && dosyaKimligi && istek.headers['x-http-method-override'] === 'PATCH') {
      let kayit;
      try {
        kayit = JSON.parse(await readFile(path.join(klasor, `${dosyaKimligi}.json`), 'utf8'));
      } catch {
        return hata(cevap, 404, `File not found: ${dosyaKimligi}.`, 'notFound');
      }
      let degisen;
      try {
        degisen = JSON.parse(await govdeyiOku(istek))?.appProperties ?? {};
      } catch {
        return hata(cevap, 400, 'Invalid JSON body.', 'parseError');
      }
      kayit.appProperties = { ...kayit.appProperties, ...Object.fromEntries(Object.entries(degisen).map(([k, v]) => [k, String(v)])) };
      await writeFile(path.join(klasor, `${dosyaKimligi}.json.yaziliyor`), `${JSON.stringify(kayit, null, 2)}\n`);
      await rename(path.join(klasor, `${dosyaKimligi}.json.yaziliyor`), path.join(klasor, `${dosyaKimligi}.json`));
      return json(cevap, 200, { id: dosyaKimligi });
    }
    if (istek.method === 'GET' && yol === '/drive/v3/about') return json(cevap, 200, { user: { emailAddress: SAHTE_HESAP } });
    if (istek.method === 'POST' && yol === '/upload/drive/v3/files' && adres.searchParams.get('uploadType') === 'multipart') {
      const parcalar = cokParcaliCoz(await govdeyiOku(istek), istek.headers['content-type']);
      if (!parcalar) return hata(cevap, 400, 'Malformed multipart body.', 'badContent');
      const { ust, icerik } = parcalar;
      if (!Array.isArray(ust.parents) || !ust.parents.includes('appDataFolder')) return hata(cevap, 400, 'Only appDataFolder is supported.', 'invalidParameter');
      const appProperties = Object.fromEntries(Object.entries(ust.appProperties ?? {}).map(([k, v]) => [k, String(v)]));
      const id = yeniKimlik(String(ust.name ?? 'dosya'));
      const kayit = { id, name: String(ust.name ?? ''), appProperties, createdTime: new Date().toISOString(), size: Buffer.byteLength(icerik) };
      // Önce içerik, sonra üst bilgi (geçici adla yazılıp yerine konur): liste yarım dosyayı görmez
      await writeFile(path.join(klasor, `${id}.icerik`), icerik);
      await writeFile(path.join(klasor, `${id}.json.yaziliyor`), `${JSON.stringify(kayit, null, 2)}\n`);
      await rename(path.join(klasor, `${id}.json.yaziliyor`), path.join(klasor, `${id}.json`));
      return json(cevap, 200, { id });
    }
    return hata(cevap, 404, 'Not Found', 'notFound');
  }

  return createServer((istek, cevap) => {
    const adres = new URL(istek.url ?? '/', 'http://sahte-drive');
    cevap.on('finish', () => gunluk?.(`${new Date().toISOString()} ${istek.method} ${adres.pathname}${adres.search} -> ${cevap.statusCode}`));
    mkdir(klasor, { recursive: true })
      .then(() => isle(istek, cevap, adres))
      .catch((e) => {
        if (!cevap.headersSent) hata(cevap, e?.durum ?? 500, String(e?.message ?? e), 'backendError');
      });
  });
}

// Komut satırından
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (ad, varsayilan) => {
    const yer = process.argv.indexOf(ad);
    return yer >= 0 ? process.argv[yer + 1] : varsayilan;
  };
  const klasor = path.resolve(arg('--klasor', 'sahte-drive'));
  const kapi = Number(arg('--kapi', '8080'));
  const adres = arg('--adres', '0.0.0.0');
  await mkdir(klasor, { recursive: true });
  sahteDrive({ klasor, gunluk: (satir) => console.log(satir) }).listen(kapi, adres, () => {
    console.log(`Sahte Google Drive: http://${adres}:${kapi} (klasör: ${klasor})`);
  });
}
