// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { decodeQrPixels, decodeSize, imageSize, MAX_QR_IMAGE_PIXELS, MAX_SOURCE_IMAGE_PIXELS, sourceDecodeSize } from '../../services/qrScanner/qrImageDecoder';
import { DesktopQrScannerService } from '../../services/qrScanner/DesktopQrScannerService';
import type { DesktopOs } from '../../services/desktop/desktopBridge';
import type { ClipboardClearResult, QrScannerService } from '../../services/qrScanner/QrScannerService';
import { qrResmi } from '../qrResimleri';

/**
 * Bilgisayarda QR görselden okunur (kamera yok; DOGRULAMA_KODLARI.md 3.10, PLATFORM_SERVISLERI.md 4): jsQR, görüntü
 * arayüz sürecinde, bellekte işlenir. Görüntünün pikselleri okuduktan sonra sıfırlanır, pano içeriği saklanmaz.
 */
const SITE = 'otpauth://totp/GitHub:ali%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub';

describe('decodeQrPixels', () => {
  it('QR görüntüsündeki bağlantıyı okur', async () => {
    expect(await decodeQrPixels(qrResmi(SITE))).toEqual([SITE]);
  });

  it('ekran görüntüsünün bir köşesindeki QR da okunur', async () => {
    const image = qrResmi(SITE, { width: 1600, height: 1000, x: 900, y: 420, scale: 5, background: 'grey' });
    expect(await decodeQrPixels(image)).toEqual([SITE]);
  });

  it('koyu zeminde açık renkli QR (koyu temalı site) okunur', async () => {
    expect(await decodeQrPixels(qrResmi(SITE, { invert: true }))).toEqual([SITE]);
  });

  it('QR olmayan görüntüde boş liste döner', async () => {
    const empty = { data: new Uint8ClampedArray(200 * 200 * 4).fill(255), width: 200, height: 200 };
    expect(await decodeQrPixels(empty)).toEqual([]);
  });
});

describe('decodeSize', () => {
  it('sınırın altındaki görüntü olduğu gibi okunur', () => {
    expect(decodeSize(2560, 1600)).toEqual({ width: 2560, height: 1600 });
    // 5K ekranın tamamı (Retina iMac) küçültülmez
    expect(decodeSize(5120, 2880)).toEqual({ width: 5120, height: 2880 });
  });

  it('çok büyük görüntü oranı korunarak sınıra küçültülür', () => {
    const { width, height } = decodeSize(12000, 8000);
    expect(width * height).toBeLessThanOrEqual(MAX_QR_IMAGE_PIXELS);
    expect(Math.abs(width / height - 1.5)).toBeLessThan(0.01);
  });
});

const kopru = (os: DesktopOs, png: Uint8Array | null = null, cleared: ClipboardClearResult = 'cleared') => ({
  os,
  clipboard: { readImage: vi.fn(async () => png), clearImage: vi.fn(async () => cleared) },
});

describe('DesktopQrScannerService', () => {
  it('kamera açmaz; görselden ve panodan okur', async () => {
    const scanner: QrScannerService = new DesktopQrScannerService(kopru('windows'), async () => qrResmi(SITE));
    expect(await scanner.isSupported()).toBe(false);
    await expect(scanner.scan({ signal: new AbortController().signal })).rejects.toThrow();
    expect(await scanner.canReadImages()).toBe(true);
    expect(await scanner.canReadClipboard()).toBe(true);
  });

  it('seçilen görüntüyü okur ve piksellerini sıfırlar', async () => {
    const image = qrResmi(SITE);
    const scanner = new DesktopQrScannerService(kopru('macos'), async () => image);
    expect(await scanner.readImage(new Blob([new Uint8Array([1])]))).toEqual([SITE]);
    expect(image.data.every((value) => value === 0)).toBe(true);
  });

  it('panodaki görseli okur; panoda görsel yoksa null döner', async () => {
    const toPixels = vi.fn(async (_image: Blob) => qrResmi(SITE));
    const bos = new DesktopQrScannerService(kopru('linux', null), toPixels);
    expect(await bos.readClipboardImage()).toBeNull();
    expect(toPixels).not.toHaveBeenCalled();

    const dolu = new DesktopQrScannerService(kopru('linux', new Uint8Array([137, 80, 78, 71])), toPixels);
    expect(await dolu.readClipboardImage()).toEqual([SITE]);
    expect(toPixels.mock.calls[0][0].type).toBe('image/png');
  });

  it('ekran görüntüsünün nasıl alınacağını her sistemin kendi kısayoluyla söyler', () => {
    const tips = (['macos', 'windows', 'linux'] as const).map((os) => new DesktopQrScannerService(kopru(os), async () => qrResmi(SITE)).screenshotTip());
    expect(tips[0]).toContain('⌃⇧⌘4');
    expect(tips[1]).toContain('Windows + Shift + S');
    expect(tips[2]).toContain('Print Screen');
    expect(new Set(tips).size).toBe(3);
  });

  it('panodaki görseli ancak kullanıcı isteyince ve ana süreç aracılığıyla temizler; sonucu döner', async () => {
    const bridge = kopru('macos', null, 'remained');
    const scanner = new DesktopQrScannerService(bridge, async () => qrResmi(SITE));
    expect(await scanner.clearClipboardImage()).toBe('remained');
    expect(bridge.clipboard.clearImage).toHaveBeenCalledTimes(1);
  });
});

/** PNG'nin başı: imza ve IHDR (genişlik, yükseklik). */
function pngBasi(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

/** JPEG'in başı: SOI, bir EXIF (APP1) bölümü, dolgu baytı ve SOF2 (aşamalı) bölümü. */
function jpegBasi(width: number, height: number): Uint8Array {
  const app1 = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  const sof = [0xff, 0xff, 0xc2, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app1, ...sof]);
}

/** JPEG'in başı: SOI, yönü yazan EXIF (APP1, TIFF IFD0'da 0x0112) ve SOF0 bölümü. */
function jpegYonluBasi(width: number, height: number, orientation: number, littleEndian: boolean): Uint8Array {
  const tiff = new Uint8Array(8 + 2 + 12 + 4);
  const view = new DataView(tiff.buffer);
  tiff.set(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]);
  view.setUint16(2, 42, littleEndian);
  view.setUint32(4, 8, littleEndian);
  view.setUint16(8, 1, littleEndian);
  view.setUint16(10, 0x0112, littleEndian);
  view.setUint16(12, 3, littleEndian);
  view.setUint32(14, 1, littleEndian);
  view.setUint16(18, orientation, littleEndian);
  const length = 2 + 6 + tiff.length;
  const app1 = [0xff, 0xe1, length >> 8, length & 0xff, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app1, ...sof]);
}

describe('telefonla çekilen JPEG: EXIF yönü (25 Aralık 2026 incelemesi)', () => {
  it('90° döndürülmüş fotoğrafın (yön 5–8) boyutu gösterildiği gibi okunur: çözücü yönü uygular, boyut ona uymalı', () => {
    expect(imageSize(jpegYonluBasi(4032, 3024, 6, true))).toEqual({ width: 3024, height: 4032 });
    expect(imageSize(jpegYonluBasi(4032, 3024, 8, false))).toEqual({ width: 3024, height: 4032 });
    expect(imageSize(jpegYonluBasi(4032, 3024, 1, true))).toEqual({ width: 4032, height: 3024 });
    expect(imageSize(jpegYonluBasi(4032, 3024, 3, false))).toEqual({ width: 4032, height: 3024 });
  });

  it('görüntü tarayıcının çözücüsüne yönüyle çözdürülür', () => {
    const source = readFileSync(path.join(__dirname, '..', '..', 'services', 'qrScanner', 'DesktopQrScannerService.ts'), 'utf8');
    expect(source).toContain("imageOrientation: 'from-image'");
  });
});

describe('görüntünün boyutu çözmeden önce (inceleme bulgusu: küçük dosyalı dev görüntü)', () => {
  it('PNG ve JPEG başından genişlik ve yükseklik okunur', () => {
    expect(imageSize(pngBasi(1600, 1000))).toEqual({ width: 1600, height: 1000 });
    expect(imageSize(jpegBasi(3024, 1964))).toEqual({ width: 3024, height: 1964 });
  });

  it('tanınmayan ya da yarım baş boyut vermez', () => {
    expect(imageSize(new Uint8Array([71, 73, 70, 56, 57, 97]))).toBeUndefined();
    expect(imageSize(pngBasi(10, 10).slice(0, 20))).toBeUndefined();
    expect(imageSize(jpegBasi(10, 10).slice(0, 14))).toBeUndefined();
    expect(imageSize(pngBasi(0, 10))).toBeUndefined();
  });

  it('çözülecek boyut: büyük ekran görüntüsü okunur boyuta küçültülerek çözülür', () => {
    expect(sourceDecodeSize(pngBasi(5120, 2880))).toEqual({ width: 5120, height: 2880 });
    const { width, height } = sourceDecodeSize(pngBasi(7680, 4320));
    expect(width * height).toBeLessThanOrEqual(MAX_QR_IMAGE_PIXELS);
  });

  it('piksel sayısı sınırı aşan görüntü (40000 × 40000 PNG birkaç KB olabilir) çözülmeden reddedilir; tanınmayan biçim de', () => {
    expect(40_000 * 40_000).toBeGreaterThan(MAX_SOURCE_IMAGE_PIXELS);
    expect(() => sourceDecodeSize(pngBasi(40_000, 40_000))).toThrow('Görüntü çok büyük.');
    expect(() => sourceDecodeSize(new Uint8Array([1, 2, 3]))).toThrow('Görüntü okunamadı.');
  });
});
