// Taşıma: çalışma klasöründeki görselleri mağaza aracının (magaza/ekran-goruntuleri/, AGENTS.md 10.7) ve sitenin
// (site/pass.codeyzer.com/src/assets/urun/, public/og/) okuduğu yere kopyalar. Görsel üretimi oraya hiç yazmaz; bu adım
// ayrıdır ve açıktır: varsayılanı PROVA (ne kopyalanacağını ve silineceğini yazar), --commit uygular.
//   Mağaza klasörleri: çıktıda bulunan her klasörün görselleri çıktıdakilerle DEĞİŞİR (adı değişen eski görsel kalsaydı
//   mağazaya fazladan ya da yanlış görsel giderdi); çıktıda olmayan dil, tür ve klasöre dokunulmaz.
//   Site: yalnız üretilen dosyalar yazılır, hiçbir şey silinmez (iPhone'un kilit ekranı gibi simülatörden gelen görseller
//   yerinde kalır). Eşleşme görsellerindeki güvenlik kodu her çekimde değişir: sitenin metinlerinde o görsellerin alt metni
//   (pairingMacAlt, pairingIphoneAlt) yeni kodla güncellenir.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const IMAGE = /\.(png|jpe?g|webp)$/i;

/** Taşıma hedefleri (çalışma klasörüne ve depo köküne göre). prune: hedef klasördeki eski görseller silinir. */
export const TARGETS = {
  magaza: [{ from: 'magaza', to: 'magaza/ekran-goruntuleri', prune: true }],
  site: [
    { from: 'site/urun', to: 'site/pass.codeyzer.com/src/assets/urun', prune: false },
    { from: 'site/og', to: 'site/pass.codeyzer.com/public/og', prune: false },
  ],
};

const images = (dir) => (existsSync(dir) ? readdirSync(dir).filter((name) => IMAGE.test(name) && !name.startsWith('.')).sort() : []);
const subdirs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((name) => !name.startsWith('.') && statSync(path.join(dir, name)).isDirectory()).sort() : []);

/** Klasör klasör plan: { copy: [[kaynak, hedef]], remove: [dosya] } (saf okuma; dosyaya dokunmaz). */
export function movePlan(source, target, { prune }) {
  const plan = { copy: [], remove: [] };
  const walk = (from, to) => {
    const files = images(from);
    for (const name of files) plan.copy.push([path.join(from, name), path.join(to, name)]);
    if (prune && files.length) for (const name of images(to)) if (!files.includes(name)) plan.remove.push(path.join(to, name));
    for (const dir of subdirs(from)) walk(path.join(from, dir), path.join(to, dir));
  };
  walk(source, target);
  return plan;
}

/** Sitenin metninde eşleşme görsellerinin alt metnindeki güvenlik kodu (123 456) yeni kodla; değişmezse null. */
export function updatePairingAlts(text, code) {
  if (!/^\d{3} \d{3}$/.test(code ?? '')) return null;
  const next = text.replace(/^(\s*pairing(?:Mac|Iphone)Alt: '.*?)\d{3} \d{3}(.*)$/gm, `$1${code}$2`);
  return next === text ? null : next;
}

/**
 * Sitenin metinlerinde değişecek alt metinler: çekimin güvenlik kodu (site/bilgi.json) dilin metnini değiştiriyorsa
 * { lang, file, code, next } (saf okuma; taşıma ve inceleme sayfası ortak kullanır).
 */
export function pairingTextPlan({ root, work }) {
  const infoFile = path.join(work, 'site/bilgi.json');
  const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
  const out = [];
  for (const [lang, code] of Object.entries(info.kod ?? {})) {
    const file = path.join(root, `site/pass.codeyzer.com/src/content/${lang}.ts`);
    if (!existsSync(file)) continue;
    const next = updatePairingAlts(readFileSync(file, 'utf8'), code);
    if (next) out.push({ lang, file, code, next });
  }
  return out;
}

/**
 * Taşıma: what 'magaza' | 'site' | 'hepsi'. commit yoksa PROVA (yalnız rapor). Dönüş rapor satırları.
 * root: depo kökü, work: çalışma klasörü.
 */
export function move({ root, work, what = 'hepsi', commit = false }) {
  const groups = what === 'hepsi' ? ['magaza', 'site'] : [what];
  for (const group of groups) if (!TARGETS[group]) throw new Error(`bilinmeyen taşıma: ${group} (magaza, site ya da hepsi)`);
  const lines = [];
  let changes = 0;
  for (const group of groups) {
    for (const { from, to, prune } of TARGETS[group]) {
      const plan = movePlan(path.join(work, from), path.join(root, to), { prune });
      for (const [source, dest] of plan.copy) {
        const same = existsSync(dest) && readFileSync(dest).equals(readFileSync(source));
        if (same) continue;
        lines.push(`  ${existsSync(dest) ? 'değişir' : 'yeni'}  ${path.relative(root, dest)}`);
        changes++;
        if (commit) {
          mkdirSync(path.dirname(dest), { recursive: true });
          copyFileSync(source, dest);
        }
      }
      for (const file of plan.remove) {
        lines.push(`  silinir ${path.relative(root, file)}`);
        changes++;
        if (commit) rmSync(file);
      }
    }
    if (group === 'site') {
      for (const { file, code, next } of pairingTextPlan({ root, work })) {
        lines.push(`  metin   ${path.relative(root, file)}: eşleşme görsellerinin alt metninde güvenlik kodu ${code}`);
        changes++;
        if (commit) writeFileSync(file, next);
      }
    }
  }
  lines.unshift(changes ? `${changes} değişiklik${commit ? ' uygulandı' : ''}:` : 'Değişiklik yok.');
  if (!commit && changes) lines.push('PROVA: hiçbir şey kopyalanmadı. Uygulamak için aynı komutu --commit ile çalıştır.');
  return lines;
}
