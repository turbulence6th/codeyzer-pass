// Yedek açıcıyı uygulamanın paketine koyan Vite eklentisi (YEDEK_VE_KURTARMA.md 3.13). Kaynak depodaki MIT lisanslı
// yedek-acici/yedek-acici.html'dir: derleme onu dist/'in köküne olduğu gibi kopyalar (masaüstü, iPhone ve Android aynı
// dist/'i taşır), geliştirme sunucusu aynı baytları verir. Uygulama dosyayı okuyup kullanıcının seçtiği yere yazar
// (src/app/backupOpener.ts); açıcı uygulamada çalıştırılmaz. Kopya depoya girmez, her derlemede kaynaktan alınır.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const OPENER_SOURCE = fileURLToPath(new URL('../../yedek-acici/yedek-acici.html', import.meta.url));
/** Paketteki adı: src/app/backupOpener.ts › BACKUP_OPENER_FILE (paket.test.mjs ikisini karşılaştırır). */
export const OPENER_FILE = 'yedek-acici.html';

export function backupOpenerPlugin() {
  return {
    name: 'codeyzer-yedek-acici',
    configureServer(server) {
      server.middlewares.use(`/${OPENER_FILE}`, (_request, response) => {
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.end(readFileSync(OPENER_SOURCE));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: OPENER_FILE, source: readFileSync(OPENER_SOURCE) });
    },
  };
}
