#!/usr/bin/env node
/**
 * Mağaza girişi API ile. Varsayılan PROVA: sadece okur ve farkı yazar; yazmak için --commit.
 *
 *   npm run magaza -- app-store [--commit] [--surum 4.0.0]
 *   npm run magaza -- kurulum app-store <AuthKey_XXXXXXXXXX.p8> --issuer <Issuer ID> [--key-id XXXXXXXXXX]
 *   npm run magaza -- iletisim app-store --ad <ad> --soyad <soyad> --telefon "+90 …" --eposta <adres>
 *   npm run magaza -- google-play [--commit] [--incelemeye-gonder]
 *   npm run magaza -- kurulum google-play <servis-hesabi.json>
 *   npm run magaza -- appgallery [--commit] [--video]
 *   npm run magaza -- chrome-web-store [--commit]
 *   npm run magaza -- chrome-panel [--commit] [--gorseller[=genel|yerel]]
 *   npm run magaza -- kurulum appgallery <anahtar.json>
 */
import { runAppStore, setupAppStore, setupContact } from './appStore.mjs';
import { runAppGallery, setupAppGallery } from './appGallery.mjs';
import { runChromePanel } from './chromePanel.mjs';
import { runChromeWebStore } from './chromeWebStore.mjs';
import { runGooglePlay, setupGooglePlay } from './googlePlay.mjs';
import { MagazaError } from './ortak.mjs';

const USAGE = `kullanım:
  npm run magaza -- app-store [--commit] [--surum X.Y.Z]   App Store girişi (varsayılan PROVA: hiçbir şey göndermez)
  npm run magaza -- kurulum app-store <AuthKey_….p8> --issuer <Issuer ID> [--key-id …]   API anahtarını kaydet (bir kez)
  npm run magaza -- iletisim app-store --ad … --soyad … --telefon "+90 …" --eposta …     inceleme iletişim bilgisi (depoya girmez)
  npm run magaza -- google-play [--commit]                 Google Play girişi (varsayılan PROVA; incelemeye göndermez)
      --incelemeye-gonder: Play değişikliği kendiliğinden incelemeye gönderiyorsa (yönetilen yayın açıkken de) buna izin ver
  npm run magaza -- kurulum google-play <servis-hesabi.json>   servis hesabı anahtarını kaydet (Screen'inki varsa gerekmez)
  npm run magaza -- appgallery [--commit] [--video]        AppGallery girişi (varsayılan PROVA; incelemeye göndermez; --video tanıtım videosunu da yükler)
  npm run magaza -- chrome-web-store [--commit]            Chrome Web Store: paketi taslağa yükler (PROVA durumu okur; mağaza sayfası API'de yok)
  npm run magaza -- chrome-panel [--commit] [--gorseller[=genel|yerel]]  Chrome Web Store paneli tarayıcıdan: mağaza sayfası ve gizlilik (incelemeye göndermez)
  npm run magaza -- kurulum appgallery <anahtar.json>          AppGallery servis hesabını kaydet (Screen'inki varsa gerekmez)`;

function parse(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) pos.push(a);
    else if (a === '--commit') flags.commit = true;
    else if (a === '--incelemeye-gonder') flags.sendForReview = true;
    else if (a === '--gorseller') flags.images = true;
    else if (a === '--video') flags.video = true;
    else if (a.startsWith('--gorseller=')) flags.images = a.slice('--gorseller='.length);
    else {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new MagazaError(`${a} bir değer ister\n${USAGE}`);
      flags[a.slice(2)] = v;
      i++;
    }
  }
  return { pos, flags };
}

async function main() {
  const { pos, flags } = parse(process.argv.slice(2));
  const [cmd, target, file] = pos;
  if (cmd === 'app-store') {
    for (const line of await runAppStore({ commit: !!flags.commit, version: flags.surum })) console.log(line);
  } else if (cmd === 'kurulum' && target === 'app-store') {
    console.log(setupAppStore({ p8: file, issuer: flags.issuer, keyId: flags['key-id'] }));
  } else if (cmd === 'google-play') {
    for (const line of await runGooglePlay({ commit: !!flags.commit, sendForReview: !!flags.sendForReview })) console.log(line);
  } else if (cmd === 'kurulum' && target === 'google-play') {
    console.log(setupGooglePlay({ json: file }));
  } else if (cmd === 'appgallery') {
    for (const line of await runAppGallery({ commit: !!flags.commit, video: !!flags.video })) console.log(line);
  } else if (cmd === 'chrome-panel') {
    for (const line of await runChromePanel({ commit: !!flags.commit, images: flags.images ?? false })) console.log(line);
  } else if (cmd === 'chrome-web-store') {
    for (const line of await runChromeWebStore({ commit: !!flags.commit })) console.log(line);
  } else if (cmd === 'kurulum' && target === 'appgallery') {
    console.log(setupAppGallery({ json: file }));
  } else if (cmd === 'iletisim' && target === 'app-store') {
    console.log(setupContact({ firstName: flags.ad, lastName: flags.soyad, phone: flags.telefon, email: flags.eposta }));
  } else {
    console.log(USAGE);
    process.exitCode = cmd ? 2 : 0;
  }
}

main().catch((e) => {
  if (!(e instanceof MagazaError)) throw e;
  console.error(`✗ ${e.message}`);
  process.exitCode = 1;
});
