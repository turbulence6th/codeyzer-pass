/**
 * İkili plist (bplist00): iPhone simülatörünün Web Denetçisi soketi (webinspectord_sim) iletileri bu biçimde alır ve verir
 * (iphone.ts). Yazılan türler: sözlük, dizi, metin, tamsayı, gerçek sayı, mantıksal, veri (Buffer), null. Okunan türler
 * bunlara ek olarak tarih ve UID. Biçim: başlık, nesneler, nesnelerin konum tablosu, 32 baytlık son ek (konum ve başvuru
 * genişliği, nesne sayısı, kök, tablonun yeri).
 */
export type PlistValue = string | number | boolean | Buffer | Date | null | PlistValue[] | { [key: string]: PlistValue };

const HEADER = 'bplist00';
/** 2001-01-01 ile 1970-01-01 arası saniye (plist tarihi 2001'den sayılır). */
const EPOCH_2001 = 978_307_200;

function uint(value: number, size: number): Buffer {
  const bytes = Buffer.alloc(size);
  let rest = value;
  for (let index = size - 1; index >= 0; index--) {
    bytes[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return bytes;
}

function integer(value: number): Buffer {
  if (value >= 0 && value < 2 ** 8) return Buffer.from([0x10, value]);
  if (value >= 0 && value < 2 ** 16) return Buffer.concat([Buffer.from([0x11]), uint(value, 2)]);
  if (value >= 0 && value < 2 ** 32) return Buffer.concat([Buffer.from([0x12]), uint(value, 4)]);
  const bytes = Buffer.alloc(9);
  bytes[0] = 0x13;
  bytes.writeBigInt64BE(BigInt(value), 1);
  return bytes;
}

/** Tür baytı ve uzunluk: 15'ten kısa uzunluk baytın içinde, uzunu ardından tamsayı nesnesi olarak. */
function marker(type: number, length: number): Buffer {
  return length < 15 ? Buffer.from([type | length]) : Buffer.concat([Buffer.from([type | 0x0f]), integer(length)]);
}

function scalar(value: Exclude<PlistValue, PlistValue[] | { [key: string]: PlistValue }>): Buffer {
  if (value === null) return Buffer.from([0x00]);
  if (typeof value === 'boolean') return Buffer.from([value ? 0x09 : 0x08]);
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return integer(value);
    const bytes = Buffer.alloc(9);
    bytes[0] = 0x23;
    bytes.writeDoubleBE(value, 1);
    return bytes;
  }
  if (Buffer.isBuffer(value)) return Buffer.concat([marker(0x40, value.length), value]);
  if (value instanceof Date) {
    const bytes = Buffer.alloc(9);
    bytes[0] = 0x33;
    bytes.writeDoubleBE(value.getTime() / 1000 - EPOCH_2001, 1);
    return bytes;
  }
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(value)) return Buffer.concat([marker(0x50, value.length), Buffer.from(value, 'latin1')]);
  const utf16 = Buffer.from(value, 'utf16le').swap16();
  return Buffer.concat([marker(0x60, utf16.length / 2), utf16]);
}

export function encodePlist(root: PlistValue): Buffer {
  // Her nesne bir sırada; kapsayıcının çocuk başvuruları başvuru genişliği bilinince yazılır
  const objects: Array<(refSize: number) => Buffer> = [];
  const add = (value: PlistValue): number => {
    const index = objects.length;
    objects.push(() => Buffer.alloc(0));
    if (Array.isArray(value)) {
      const refs = value.map(add);
      objects[index] = (refSize) => Buffer.concat([marker(0xa0, refs.length), ...refs.map((ref) => uint(ref, refSize))]);
    } else if (value !== null && typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date)) {
      const keys = Object.keys(value);
      const keyRefs = keys.map((key) => add(key));
      const valueRefs = keys.map((key) => add(value[key]!));
      objects[index] = (refSize) => Buffer.concat([marker(0xd0, keys.length), ...[...keyRefs, ...valueRefs].map((ref) => uint(ref, refSize))]);
    } else {
      const bytes = scalar(value);
      objects[index] = () => bytes;
    }
    return index;
  };
  add(root);
  const refSize = objects.length < 2 ** 8 ? 1 : objects.length < 2 ** 16 ? 2 : 4;
  const parts: Buffer[] = [Buffer.from(HEADER, 'latin1')];
  const offsets: number[] = [];
  let position = HEADER.length;
  for (const make of objects) {
    const bytes = make(refSize);
    offsets.push(position);
    parts.push(bytes);
    position += bytes.length;
  }
  const offsetSize = position < 2 ** 8 ? 1 : position < 2 ** 16 ? 2 : 4;
  parts.push(...offsets.map((offset) => uint(offset, offsetSize)));
  const trailer = Buffer.alloc(32);
  trailer[6] = offsetSize;
  trailer[7] = refSize;
  trailer.writeBigUInt64BE(BigInt(objects.length), 8);
  trailer.writeBigUInt64BE(BigInt(0), 16);
  trailer.writeBigUInt64BE(BigInt(position), 24);
  parts.push(trailer);
  return Buffer.concat(parts);
}

export function decodePlist(buffer: Buffer): PlistValue {
  if (buffer.subarray(0, HEADER.length).toString('latin1') !== HEADER) throw new Error('İkili plist değil (bplist00 yok)');
  const trailer = buffer.subarray(buffer.length - 32);
  const offsetSize = trailer[6]!;
  const refSize = trailer[7]!;
  const top = Number(trailer.readBigUInt64BE(16));
  const table = Number(trailer.readBigUInt64BE(24));
  const readUint = (position: number, size: number) => {
    let value = 0;
    for (let index = 0; index < size; index++) value = value * 256 + buffer[position + index]!;
    return value;
  };
  const read = (index: number, depth: number): PlistValue => {
    if (depth > 64) throw new Error('plist çok derin');
    let position = readUint(table + index * offsetSize, offsetSize);
    const type = buffer[position]! >> 4;
    const info = buffer[position]! & 0x0f;
    // Uzunluk 15 ve üstüyse ardından gelen tamsayı nesnesindedir; veri o nesneden sonra başlar
    const length = () => {
      if (info !== 0x0f) return info;
      const size = 1 << (buffer[position + 1]! & 0x0f);
      const value = readUint(position + 2, size);
      position += 1 + size;
      return value;
    };
    const ref = (slot: number) => readUint(position + 1 + slot * refSize, refSize);
    switch (type) {
      case 0x0:
        return info === 0x08 ? false : info === 0x09 ? true : null;
      case 0x1:
        return info === 3 ? Number(buffer.readBigInt64BE(position + 1)) : readUint(position + 1, 1 << info);
      case 0x2:
        return info === 2 ? buffer.readFloatBE(position + 1) : buffer.readDoubleBE(position + 1);
      case 0x3:
        return new Date((buffer.readDoubleBE(position + 1) + EPOCH_2001) * 1000);
      case 0x4: {
        const size = length();
        return Buffer.from(buffer.subarray(position + 1, position + 1 + size));
      }
      case 0x5: {
        const size = length();
        return buffer.subarray(position + 1, position + 1 + size).toString('latin1');
      }
      case 0x6: {
        const size = length();
        return Buffer.from(buffer.subarray(position + 1, position + 1 + size * 2)).swap16().toString('utf16le');
      }
      case 0x8:
        return readUint(position + 1, info + 1);
      case 0xa: {
        const size = length();
        return Array.from({ length: size }, (_, slot) => read(ref(slot), depth + 1));
      }
      case 0xd: {
        const size = length();
        const result: { [key: string]: PlistValue } = {};
        for (let slot = 0; slot < size; slot++) result[String(read(ref(slot), depth + 1))] = read(ref(size + slot), depth + 1);
        return result;
      }
      default:
        throw new Error(`Bilinmeyen plist türü: 0x${buffer[position]!.toString(16)}`);
    }
  };
  return read(top, 0);
}
