import { bytesToHex, hexToBytes } from '../encoding';
import { IdentityError } from '../errors';

/**
 * P-256 açık anahtarının sıkıştırılmış hali (SEC 1, 2.3.3): 65 baytlık ham nokta (04 · x · y) yerine 33 bayt
 * (02/03 · x). Eşleştirme QR'ı küçülsün diye. WebCrypto sıkıştırılmış noktayı her tarayıcıda içe almaz; açarken
 * y eğri denkleminden hesaplanır (p ≡ 3 mod 4 olduğu için karekök tek üs alma).
 */
const P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
const ZERO = BigInt(0);
const ONE = BigInt(1);
const THREE = BigInt(3);
const SQRT_EXPONENT = (P + ONE) / BigInt(4);
const COORDINATE_BYTES = 32;

export function compressP256Point(raw: Uint8Array): Uint8Array {
  if (raw.length !== 1 + 2 * COORDINATE_BYTES || raw[0] !== 0x04) {
    throw new IdentityError('Açık anahtar ham P-256 noktası değil.');
  }
  const compressed = new Uint8Array(1 + COORDINATE_BYTES);
  compressed[0] = 0x02 | (raw[raw.length - 1] & 1);
  compressed.set(raw.subarray(1, 1 + COORDINATE_BYTES), 1);
  return compressed;
}

export function decompressP256Point(compressed: Uint8Array): Uint8Array {
  if (compressed.length !== 1 + COORDINATE_BYTES || (compressed[0] !== 0x02 && compressed[0] !== 0x03)) {
    throw new IdentityError('Sıkıştırılmış P-256 noktası değil.');
  }
  const x = BigInt('0x' + bytesToHex(compressed.subarray(1)));
  if (x >= P) throw new IdentityError('Nokta eğri üzerinde değil.');
  // y² = x³ − 3x + b
  const ySquared = (((x * x) % P) * x - THREE * x + B) % P;
  const rhs = ySquared < ZERO ? ySquared + P : ySquared;
  let y = modPow(rhs, SQRT_EXPONENT, P);
  if ((y * y) % P !== rhs) throw new IdentityError('Nokta eğri üzerinde değil.');
  if ((y & ONE) !== BigInt(compressed[0] & 1)) y = P - y;
  const raw = new Uint8Array(1 + 2 * COORDINATE_BYTES);
  raw[0] = 0x04;
  raw.set(compressed.subarray(1), 1);
  raw.set(hexToBytes(y.toString(16).padStart(COORDINATE_BYTES * 2, '0')), 1 + COORDINATE_BYTES);
  return raw;
}

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = ONE;
  let square = base % modulus;
  for (let rest = exponent; rest > ZERO; rest >>= ONE) {
    if (rest & ONE) result = (result * square) % modulus;
    square = (square * square) % modulus;
  }
  return result;
}
