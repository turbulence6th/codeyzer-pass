// @vitest-environment node
// Uygulamanın paketindeki yedek açıcı (YEDEK_VE_KURTARMA.md 3.13): derleme onu depodaki yedek-acici/yedek-acici.html'den
// kopyalar, uygulama paketteki dosyayı okuyup kullanıcının seçtiği yere yazar. Kopya kaynakla bayt bayt aynı olmalı.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_OPENER_FILE } from '../../src/app/backupOpener';
import viteConfig from '../../vite.config.mts';
import { backupOpenerPlugin, OPENER_FILE, OPENER_SOURCE } from './paket.mjs';

const source = readFileSync(new URL('../../yedek-acici/yedek-acici.html', import.meta.url));

describe('paketteki yedek açıcı', () => {
  it('kaynağı depodaki açıcı; uygulamanın okuduğu adla pakete girer', () => {
    expect(readFileSync(OPENER_SOURCE).equals(source)).toBe(true);
    expect(OPENER_FILE).toBe(BACKUP_OPENER_FILE);
  });

  it('derleme açıcıyı kaynakla bayt bayt aynı kopyalar', () => {
    const emitted = [];
    backupOpenerPlugin().generateBundle.call({ emitFile: (file) => emitted.push(file) });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ type: 'asset', fileName: BACKUP_OPENER_FILE });
    expect(Buffer.from(emitted[0].source).equals(source)).toBe(true);
  });

  it('geliştirme sunucusu da aynı baytları verir', () => {
    let handler;
    backupOpenerPlugin().configureServer({ middlewares: { use: (route, handle) => route === `/${BACKUP_OPENER_FILE}` && (handler = handle) } });
    const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(body) { this.body = body; } };
    handler({}, response);
    expect(response.headers['Content-Type']).toBe('text/html; charset=utf-8');
    expect(Buffer.from(response.body).equals(source)).toBe(true);
  });

  it('uygulamanın Vite derlemesinde eklenti var', () => {
    expect(viteConfig.plugins.flat().some((plugin) => plugin?.name === 'codeyzer-yedek-acici')).toBe(true);
  });
});
