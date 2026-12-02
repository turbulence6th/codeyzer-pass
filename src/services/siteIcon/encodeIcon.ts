import { ICON_SIZE, isIconData, RawImage } from './SiteIconService';

const MIN_SOURCE_PIXELS = 8;
/** Uygulamanın koyu yüzeyi (src/ui/theme/tokens.ts › elevated): saydam simgelerin çoğu bunun üstünde durur. */
const DARK_TILE = { css: '#1D2127', luminance: 0.0137 };
/** Sadece koyu zeminde okunmayan (siyah, çok koyu) logolarda. */
const LIGHT_TILE = '#F2F4F7';
/** Bu kadarı dolu olan simge kare sayılır (apple-touch-icon gibi): kenardan kenara çizilir, zemin konmaz. */
const FULL_COVERAGE = 0.85;
/** Logonun koyu zeminle kontrastı bunun altındaysa açık zemine konur (WCAG kontrast oranı). */
const MIN_CONTRAST = 2.2;
/** Zemine konan logonun karedeki payı. */
const GLYPH_SCALE = 0.7;

/** Sığmazsa sırayla daha küçük boyut ve kalite denenir. */
const ATTEMPTS: Array<{ size: number; quality: number }> = [
  { size: ICON_SIZE, quality: 0.86 },
  { size: ICON_SIZE, quality: 0.72 },
  { size: 128, quality: 0.72 },
  { size: 96, quality: 0.6 },
];

/**
 * Ağdan gelen görseli 180 px kare simgeye çevirir (WebP; Safari WebP yazamaz, orada JPEG). Zemin simgenin içine işlenir,
 * böylece uygulamada, Chrome eklentisinde ve alan içi listede aynı görünür: dolu kare simge kenardan kenara, saydam
 * zeminli simge logonun rengine göre koyu zemine (koyu temada okunmayan siyah logolar açık zemine). Görsel her zaman
 * yeniden çizilir: SVG ve içine gömülü veri geçmez. Çok küçük (izleme pikseli) ya da tamamen saydam görsel simge
 * sayılmaz. Uygulamada, eklentinin açılır penceresinde ve arka plan çalışanında çalışır.
 */
export async function encodeIcon(image: RawImage): Promise<string | undefined> {
  const source = await decode(image);
  if (!source || source.width < MIN_SOURCE_PIXELS || source.height < MIN_SOURCE_PIXELS) return undefined;
  const look = inspect(source);
  if (!look) return undefined;
  for (const { size, quality } of ATTEMPTS) {
    const canvas = canvasOf(size);
    const context = contextOf(canvas);
    if (!context) return undefined;
    // Zemin her zaman dolu: WebP ve JPEG'de saydam köşe (yuvarlak köşeli simgeler) siyaha dönmesin
    const light = !look.full && contrast(look.luminance, DARK_TILE.luminance) < MIN_CONTRAST;
    context.fillStyle = light ? LIGHT_TILE : DARK_TILE.css;
    context.fillRect(0, 0, size, size);
    if (look.full) {
      // Kare olmayan dolu görsel ortalanıp kareyi doldurur (kenarlardan kırpılır)
      draw(context, source, size, Math.max(size / source.width, size / source.height));
    } else {
      draw(context, source, size, Math.min((size * GLYPH_SCALE) / source.width, (size * GLYPH_SCALE) / source.height));
    }
    const url = await encoded(canvas, quality);
    if (isIconData(url)) return url;
  }
  return undefined;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function contextOf(canvas: HTMLCanvasElement | OffscreenCanvas): Context | null {
  const context = canvas.getContext('2d') as Context | null;
  if (context) {
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
  }
  return context;
}

function draw(context: Context, source: Drawable, size: number, scale: number): void {
  const width = source.width * scale;
  const height = source.height * scale;
  context.drawImage(source, (size - width) / 2, (size - height) / 2, width, height);
}

/** Simge kendi başına çizilip incelenir: ne kadarı dolu, görünen kısmın ortalama parlaklığı; boşsa undefined. */
function inspect(source: Drawable): { full: boolean; luminance: number } | undefined {
  const canvas = canvasOf(ICON_SIZE);
  const context = contextOf(canvas);
  if (!context) return undefined;
  draw(context, source, ICON_SIZE, Math.min(ICON_SIZE / source.width, ICON_SIZE / source.height));
  const pixels = context.getImageData(0, 0, ICON_SIZE, ICON_SIZE).data;
  let opaque = 0;
  let visible = 0;
  let light = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const alpha = pixels[index + 3];
    if (alpha > 200) opaque++;
    if (alpha > 128) {
      visible++;
      light += luminanceOf(pixels[index], pixels[index + 1], pixels[index + 2]);
    }
  }
  if (visible === 0) return undefined;
  return { full: opaque / (pixels.length / 4) >= FULL_COVERAGE, luminance: light / visible };
}

/** Göreli parlaklık (WCAG). */
function luminanceOf(red: number, green: number, blue: number): number {
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

type Drawable = ImageBitmap | HTMLImageElement;

async function decode(image: RawImage): Promise<Drawable | undefined> {
  const bytes = base64ToBytes(image.data);
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(new Blob([bytes], { type: image.type }));
    } catch {
      // .ico gibi bazı türleri createImageBitmap çözemeyebilir; sayfada <img> denenir
    }
  }
  if (typeof Image === 'undefined') return undefined;
  const element = new Image();
  element.src = `data:${image.type};base64,${image.data}`;
  try {
    await element.decode();
    return element;
  } catch {
    return undefined;
  }
}

function canvasOf(size: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/** WebP; tarayıcı WebP yazamıyorsa (Safari istenen türü değil PNG verir) JPEG. */
async function encoded(canvas: HTMLCanvasElement | OffscreenCanvas, quality: number): Promise<string> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    // TypeScript'in DOM tanımlarında convertToBlob eksik; Chromium ve Safari 16.4+ destekler
    const convert = (type: string) =>
      (canvas as unknown as { convertToBlob(options: { type: string; quality: number }): Promise<Blob> }).convertToBlob({ type, quality });
    let blob = await convert('image/webp');
    if (blob.type !== 'image/webp') blob = await convert('image/jpeg');
    return `data:${blob.type};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
  }
  const element = canvas as HTMLCanvasElement;
  const webp = element.toDataURL('image/webp', quality);
  return webp.startsWith('data:image/webp') ? webp : element.toDataURL('image/jpeg', quality);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}
