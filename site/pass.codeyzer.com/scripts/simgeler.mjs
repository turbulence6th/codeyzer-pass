// Sekme ve ana ekran simgeleri public/favicon.svg'den (uygulamanın logosu) üretilir:
//   favicon.ico          16, 32 ve 48 piksel (ICO içinde PNG); SVG okumayan tarayıcılar (Safari) ve /favicon.ico isteği için.
//                        16 ve 32 px küçük boyut yöntemiyle: işaret karonun içinde tek parça büyür, kilit gövdesi piksel
//                        sınırına oturur (deponun scripts/simge-turetme.mjs › tileIconSvg'si: uygulamanın Chrome ve Windows
//                        simgeleriyle bayt bayt aynı çizim; ARAYUZ_KURALLARI.md 5.7, 30 Kasım 2026). 48 px favicon.svg'den.
//   apple-touch-icon.png 180 piksel, köşesiz ve opak: iOS köşeleri kendisi yuvarlar
// favicon.svg'nin işareti deponun işaretiyle aynıdır (deponun src/__tests__/ui/appIcons.test.ts'i ve src/lib/brandMark.test.ts).
// Kullanım: node scripts/simgeler.mjs (deponun içinden: türetme yöntemi depodaki betikte; derleme bunu çalıştırmaz)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { tileIconSvg } from '../../../scripts/simge-turetme.mjs';

const PUBLIC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
const svg = readFileSync(path.join(PUBLIC, 'favicon.svg'));
const TILE = '#12151A';

const render = (size) =>
  size === 16 || size === 32
    ? sharp(Buffer.from(tileIconSvg(size))).png().toBuffer()
    : sharp(svg, { density: Math.ceil((72 * size) / 64) * 2 }).resize(size, size).png().toBuffer();

await sharp(svg, { density: 72 * 6 })
  .resize(180, 180)
  .flatten({ background: TILE })
  .png()
  .toFile(path.join(PUBLIC, 'apple-touch-icon.png'));

// ICO: 6 baytlık başlık, her boyut için 16 baytlık kayıt, ardından PNG'ler
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(render));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = 6 + 16 * images.length;
const entries = images.map((image, index) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(sizes[index], 0);
  entry.writeUInt8(sizes[index], 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(image.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += image.length;
  return entry;
});
writeFileSync(path.join(PUBLIC, 'favicon.ico'), Buffer.concat([header, ...entries, ...images]));
console.log('simgeler: favicon.ico, apple-touch-icon.png');
