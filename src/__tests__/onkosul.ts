import { kemSupported } from '../core/crypto/kem';
import { dsaSupported } from '../core/crypto/dsa';

/**
 * Testler başlamadan: karma mühür ve karma imza testleri (AGENTS.md 3.14) gerçek ML-KEM-1024 ve ML-DSA-87'yle koşar;
 * WebCrypto'ya Node 24.7'de geldi. Eski Node'da (Win11'de 22.17 vardı) birkaç test anlaşılmaz hatalarla düşüyordu: burada
 * sebebiyle durulur.
 */
export default async function setup(): Promise<void> {
  if ((await kemSupported()) && (await dsaSupported())) return;
  throw new Error(
    `Testler Node 24.7 ve sonrasını ister (WebCrypto'da ML-KEM-1024 ve ML-DSA-87): bu Node ${process.version}. Node'u güncelle (package.json › engines).`
  );
}
