import { UserError } from '../../core/errors';

/** Görüntünün pikselleri: satır satır RGBA (canvas'ın getImageData'sı gibi). */
export interface QrPixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Okunacak en büyük görüntü: 5K ekranın tamamının ekran görüntüsü (5120 × 2880, 14,7 milyon piksel) küçültülmeden sığar.
 * Daha büyüğü oranı korunarak küçültülür: bellekte RGBA dört bayttır, okuyucu piksel başına bir de gri ton tutar.
 */
export const MAX_QR_IMAGE_PIXELS = 16_000_000;

/** Görüntünün okunacağı boyut: sınırın altındaysa kendisi, değilse oranı korunarak sınıra küçültülmüşü. */
export function decodeSize(width: number, height: number): { width: number; height: number } {
  if (width * height <= MAX_QR_IMAGE_PIXELS) return { width, height };
  const scale = Math.sqrt(MAX_QR_IMAGE_PIXELS / (width * height));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/**
 * Çözülmesine izin verilen en büyük kaynak görüntü: tarayıcı görüntüyü küçültmeden önce tam boyutta çözebilir (RGBA, piksel
 * başına dört bayt: 64 milyon piksel 256 MB). Üç 4K ekranın tamamının ekran görüntüsü (25 milyon piksel) sığar. Dosyası
 * küçük ama pikseli çok görüntü (40000 × 40000 PNG birkaç KB olabilir) çözülmeden reddedilir: pano ve dosya bayt sınırı
 * pikseli sınırlamaz.
 */
export const MAX_SOURCE_IMAGE_PIXELS = 64_000_000;

/**
 * PNG ya da JPEG'in başından genişlik ve yükseklik (görüntü çözülmeden); tanınmayan ya da yarım başta undefined. JPEG'de
 * EXIF yönü 90° döndürme isterse (5–8; telefonla dik çekilen fotoğraf) boyut gösterildiği gibi verilir: tarayıcının
 * çözücüsü yönü uygular (imageOrientation: 'from-image'), boyut sensörünkü kalsaydı görüntü küçültülürken orantısız
 * gerilirdi (25 Aralık 2026 incelemesi).
 */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const valid = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : undefined);
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (PNG.every((byte, index) => bytes[index] === byte)) {
    // İmzadan sonra ilk bölüm IHDR: uzunluk (4), ad (4), genişlik (4), yükseklik (4)
    if (bytes.length < 24 || String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') return undefined;
    return valid(view.getUint32(16), view.getUint32(20));
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  let rotated = false;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return undefined;
    const marker = bytes[offset + 1];
    // Dolgu baytı
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    // Uzunluksuz işaretler (RST, TEM)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2;
      continue;
    }
    const length = view.getUint16(offset + 2);
    if (length < 2) return undefined;
    // APP1 EXIF: yön (0x0112) 5–8 ise genişlik ve yükseklik yer değiştirir
    if (marker === 0xe1 && offset + 4 + length - 2 <= bytes.length) {
      const orientation = exifOrientation(bytes.subarray(offset + 4, offset + 2 + length));
      if (orientation !== undefined) rotated = orientation >= 5 && orientation <= 8;
    }
    // SOF0–SOF15 (DHT C4, JPG C8, DAC CC değil): uzunluk (2), hassasiyet (1), yükseklik (2), genişlik (2)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (offset + 9 > bytes.length) return undefined;
      const width = view.getUint16(offset + 7);
      const height = view.getUint16(offset + 5);
      return rotated ? valid(height, width) : valid(width, height);
    }
    // Görüntü verisi başladı ya da bitti: boyut yok
    if (marker === 0xda || marker === 0xd9) return undefined;
    offset += 2 + length;
  }
  return undefined;
}

/** EXIF bölümünün (APP1'in verisi: "Exif\0\0" ve TIFF) yön etiketi; yoksa ya da bozuksa undefined. */
function exifOrientation(segment: Uint8Array): number | undefined {
  if (segment.length < 14 || String.fromCharCode(...segment.subarray(0, 6)) !== 'Exif\0\0') return undefined;
  const tiff = new DataView(segment.buffer, segment.byteOffset + 6, segment.byteLength - 6);
  const order = tiff.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return undefined;
  const little = order === 0x4949;
  if (tiff.getUint16(2, little) !== 42) return undefined;
  const ifd = tiff.getUint32(4, little);
  if (ifd + 2 > tiff.byteLength) return undefined;
  const count = tiff.getUint16(ifd, little);
  for (let index = 0; index < count; index++) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > tiff.byteLength) return undefined;
    if (tiff.getUint16(entry, little) === 0x0112) return tiff.getUint16(entry + 8, little);
  }
  return undefined;
}

/**
 * Kaynak görüntünün başından (imageSize) çözülecek boyut: tanınmayan biçim okunamaz, piksel sınırını (MAX_SOURCE_IMAGE_PIXELS)
 * aşan görüntü çözülmeden reddedilir, büyük görüntü okunacak boyuta küçültülür (decodeSize).
 */
export function sourceDecodeSize(header: Uint8Array): { width: number; height: number } {
  const size = imageSize(header);
  if (!size) throw new UserError('Görüntü okunamadı.');
  if (size.width * size.height > MAX_SOURCE_IMAGE_PIXELS) throw new UserError('Görüntü çok büyük. QR kodunun çevresini seçerek daha küçük bir ekran görüntüsü al.');
  return decodeSize(size.width, size.height);
}

/**
 * Görüntüdeki QR'ın içeriği; QR yoksa boş liste. jsQR (Apache 2.0, saf JavaScript, ağ kodu yok): bilgisayarda görselden
 * okuyan tek yol (DOGRULAMA_KODLARI.md 3.10). Paket ilk okumada yüklenir (ayrı parça): uygulamanın açılışını büyütmez.
 * Koyu zeminde açık renkli QR da denenir.
 */
export async function decodeQrPixels({ data, width, height }: QrPixels): Promise<string[]> {
  const { default: jsQR } = await import('jsqr');
  const code = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  return code?.data ? [code.data] : [];
}
