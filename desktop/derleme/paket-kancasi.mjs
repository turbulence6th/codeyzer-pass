// electron-builder'ın paketleme kancası (package.json › build.afterPack): electron-builder tek kanca kabul eder.
// - macOS: simgenin macOS 13–15 yedeği (simge.mjs › useFullLegacyIcns: actool'un eksik .icns'i yerine tam olanı); imzadan önce.
// - Windows: imzanın uygulama klasörünü bildirir (windows-imza.cjs: o klasördeki dosyalar tek imza sürecinde, 1 PIN).
// - Linux: paket adımı (linux/linux-paket.mjs).
import { createRequire } from 'node:module';
import path from 'node:path';
import linux from '../linux/linux-paket.mjs';
import { useFullLegacyIcns } from './simge.mjs';

// require: electron-builder'ın sign ve afterSign kancalarıyla aynı modül örneği (Node'un CommonJS önbelleği)
const windowsSigning = createRequire(import.meta.url)('./windows-imza.cjs');

export default async function afterPack(context) {
  if (context.electronPlatformName === 'darwin') useFullLegacyIcns(path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`));
  if (context.electronPlatformName === 'win32') windowsSigning.rememberAppOutDir(context.appOutDir);
  await linux(context);
}
