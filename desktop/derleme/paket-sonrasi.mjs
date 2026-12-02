// electron-builder DMG'yi ürettikten sonra paket klasöründeki uygulama kopyası kaydıyla birlikte silinir: kalsaydı macOS
// içindeki otomatik doldurma uzantısını ikinci bir sağlayıcı olarak görürdü. Kurulum DMG'den yapılır.
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unregisterApps } from './kayit.mjs';

if (process.platform === 'darwin') {
  const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'paket', 'mac-arm64');
  unregisterApps(app);
  rmSync(app, { recursive: true, force: true });
}
