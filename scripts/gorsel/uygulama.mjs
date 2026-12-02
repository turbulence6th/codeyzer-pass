// Uygulamanın arayüzü, görsel betikleri için: Vite'ın geliştirme sunucusu (?arayuz= önizlemesi ve ?profil= sekmeleri yalnız
// geliştirmede çalışır, AGENTS.md 10.6). Boş bir portta açılır, iş bitince kapanır; kullanıcının açık tuttuğu `npm start`'a
// (3000) dokunmaz. Açık bir sunucu kullanılacaksa adresi verilir (--adres http://127.0.0.1:3000).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort } from './cdp.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function startApp({ address } = {}) {
  if (address) return { url: address.replace(/\/$/, ''), close: async () => {} };
  const { createServer } = await import('vite');
  const port = await freePort();
  const server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.mts'),
    logLevel: 'warn',
    clearScreen: false,
    server: { host: '127.0.0.1', port, strictPort: true, open: false },
  });
  await server.listen();
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}
