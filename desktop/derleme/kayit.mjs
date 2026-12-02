// macOS uygulama kayıtları (LaunchServices). Xcode ürettiği, Finder ve Spotlight gördüğü uygulamaları sisteme kaydeder;
// silinen bir kopyanın kaydı kalırsa macOS içindeki otomatik doldurma uzantısını olmayan yerden açmaya çalışabilir.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** Klasördeki uygulamaların kaydını siler (uzantıları da sistemin listesinden çıkar). */
export function unregisterApps(folder) {
  if (!existsSync(folder)) return;
  const apps = execFileSync('find', [folder, '-name', '*.app', '-type', 'd', '-prune']).toString().split('\n').filter(Boolean);
  for (const app of apps) {
    // Kayıtlı olmayan uygulamada lsregister hata verir; derlemeyi durdurmaz
    try {
      execFileSync(LSREGISTER, ['-u', app], { stdio: 'ignore' });
    } catch {}
  }
}
