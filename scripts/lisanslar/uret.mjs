// Üçüncü taraf lisans bildirimini üretir (ARAYUZ_KURALLARI.md 5.10): public/lisanslar.json. Vite onu dist/'e kopyalar;
// uygulama Ayarlar › Genel › Üçüncü taraf lisansları'nda gösterir, eklentinin, masaüstünün ve mobil uygulamaların paketinde
// de durur (hepsi dist/'i taşır). npm run build bunu kendisi çalıştırır (prebuild), dosya git'e girmez: her derlemede
// kurulu paketlerden yeniden yazılır, hep günceldir. Kök ve masaüstünün node_modules'u kurulu olmalı.
//   Kullanım: node scripts/lisanslar/uret.mjs   (ya da npm run build:lisanslar)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildNotice, OUTPUT, ROOT } from './bildirim.mjs';
import { licenseCounts } from './kayitlar.mjs';

try {
  const notice = buildNotice();
  const output = path.join(ROOT, OUTPUT);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(notice, null, 2)}\n`);
  const counts = licenseCounts(notice.packages)
    .map(([license, count]) => `${license} ${count}`)
    .join(', ');
  console.log(`Lisans bildirimi: ${notice.packages.length} paket (${counts}), ${notice.components.length} platform bileşeni → ${OUTPUT}`);
  const missing = notice.packages.filter((record) => !record.text).map((record) => `${record.name}@${record.version}`);
  if (missing.length) console.warn(`uyarı: lisans dosyası olmayan paketler (package.json'daki lisans ve yazar yazıldı): ${missing.join(', ')}`);
} catch (error) {
  console.error(`✗ lisans bildirimi üretilemedi: ${error.message}`);
  process.exit(1);
}
