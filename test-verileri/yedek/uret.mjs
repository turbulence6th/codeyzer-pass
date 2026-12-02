// Örnek şifreli yedeği üretir: node test-verileri/yedek/uret.mjs
//
// Yedek dosyasının biçimi (YEDEK_VE_KURTARMA.md 3.13) burada node:crypto ile, uygulamanın (src/core/backup.ts, WebCrypto)
// ve yedek açıcının (yedek-acici/yedek-acici.html) kodundan bağımsız yazılır: ikisi de ornek-yedek.json'u açabilmeli,
// biçimden kayan taraf hemen kırmızı olur (TEST_STRATEJISI.md 9.5). Parola, tur sayısı, yedeğin anı, cihazı ve kayıtları
// ornek.json'da. Yeniden çalıştırmak yeni tuz ve IV üretir: şifreli metin değişir, testler yine geçmelidir.
import { createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const ornek = JSON.parse(readFileSync(new URL('./ornek.json', import.meta.url), 'utf8'));

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

// Anahtarları sıralı, boşluksuz JSON: başlığın AAD'si böyle yazılır
const canonical = (value) =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value !== null && typeof value === 'object'
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
          .join(',')}}`
      : JSON.stringify(value);

const salt = randomBytes(16);
const iv = randomBytes(12);
const kdf = { name: 'PBKDF2-SHA-256', iterations: ornek.iterations, salt: b64url(salt) };
const key = pbkdf2Sync(Buffer.from(ornek.password.normalize('NFC'), 'utf8'), salt, kdf.iterations, 32, 'sha256');
const contents = { createdAt: ornek.createdAt, device: ornek.device, records: ornek.records };

const cipher = createCipheriv('aes-256-gcm', key, iv);
cipher.setAAD(Buffer.from(canonical(['codeyzer-yedek-v1', 'codeyzer-pass-yedek', 1, kdf]), 'utf8'));
const body = Buffer.concat([cipher.update(JSON.stringify(contents), 'utf8'), cipher.final(), cipher.getAuthTag()]);

const file = { format: 'codeyzer-pass-yedek', v: 1, kdf, iv: b64url(iv), ciphertext: b64url(body) };
writeFileSync(new URL('./ornek-yedek.json', import.meta.url), `${JSON.stringify(file, null, 2)}\n`);
console.log(`ornek-yedek.json: ${contents.records.length} kayıt, ${kdf.iterations} tur`);
