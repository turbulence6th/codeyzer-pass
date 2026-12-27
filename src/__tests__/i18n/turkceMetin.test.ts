// @vitest-environment node
/**
 * Türkçe metin katalogdan geçmeden kullanıcıya gitmez (AGENTS.md 16.6; Codeyzer Screen'in `turkishTextGate`'i). Türkçe
 * harfli her dizginin ve JSX metninin değeri nereye akıyor, ona bakılır:
 *  - **anahtar**: `t`, `tCount`, `place.t`, `UserError` gibi çağrıların anahtar argümanı ya da türü `MsgId` olan yer;
 *  - **geliştirici**: `console.*`, `debugLog` (yalnız geliştirme derlemesinde `console.debug`'a yazar), `Error` ve çekirdeğin teknik hataları (kullanıcı görmez: `messageOf` genel ileti gösterir);
 *  - **etkisiz**: karşılaştırma, `case`, nesne anahtarı, tür;
 *  - gerisi **sızıntı**: ya katalogdan geçir ya da ALLOW'a gerekçesiyle ekle.
 * JSX'te harf taşıyan her metin (Türkçe harfi olmasa da: "Parola", "Kaydet") sızıntıdır.
 *
 * Sınır: dizgi Türkçe harfiyle tanınır; özel harfsiz Türkçe dizgi ("Kaydet") ancak JSX'te ya da bilinen bir metin
 * özniteliğinde (label, title, placeholder...) yakalanır. Birinci savunma türdür: `t()` kataloğa girmemiş metni derlemez.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
const ROOTS = ['src', 'desktop/src'];
const TR = /[çğıöşüÇĞİÖŞÜ]/;
const LETTERS = /\p{L}{2,}/u;

/** Taranmayanlar: testler, katalogların kendisi, başka sitelerin alan sözcükleri (eşleştirme deseni, gösterilmez). */
const SKIP = new Set(['src/__tests__', 'src/i18n/en.ts', 'src/contentScript/keywords']);

/** Çağrı adı → anahtar argümanlarının konumu. Aynı çağrının parametre nesnesindeki dizgi sızıntıdır (değer çevrilmez). */
const KEY_ARGS: Readonly<Record<string, readonly number[]>> = {
  t: [0],
  tx: [0],
  translate: [1],
  tCount: [1, 2],
  'place.t': [0, 1],
  UserError: [0],
  PairingError: [0],
  BackupFormatError: [0],
  BackupPasswordError: [0],
  OtpFormatError: [0],
  OtpOneTimeCodeError: [0],
  SecretAccessDeniedError: [0],
  SecretLostError: [0],
  LinkError: [0],
  AuthUnavailableError: [0],
  AuthFailedError: [0],
  AuthKeyLostError: [0],
  asUserError: [1],
  driveAccountError: [0],
  errorReply: [0],
  errorReplyOf: [1],
};

/** Yalnız bir dosyada anahtar alan çağrılar (aynı ad başka dosyada düz metin alabilir); parametrelerinin türü `MsgId`. */
const FILE_KEY_ARGS: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> = {
  'desktop/src/linux/polkit.ts': { helperFailure: [1] },
  'desktop/src/windows/windowsHello.ts': { failure: [1] },
  'src/app/joinVault.ts': { findInviter: [3] },
};

/**
 * Çevrilmeyen değerler: alan adı, paket adı ve adres, dilden bağımsız. Yer tutucular örnek olduğunu söyler ("ör. Trendyol")
 * ve katalogdan geçer (ARAYUZ_KURALLARI.md 5.7; ui/placeholders.test.ts).
 */
const NEUTRAL = /^([a-z0-9-]+(\.[a-z0-9-]+)+|[a-z][a-z0-9+.-]*:\/\/\S*)$/;

/** Kullanıcının görmediği çıktı: geliştirici günlüğü (`debugLog` yalnız geliştirme derlemesinde `console.debug`'a yazar) ve teknik hatalar (çekirdeğin iç hataları, `messageOf` göstermez). */
const DEV_CALLEES =
  /^(console\.(log|info|warn|error|debug)|native\.log|debugLog|Error|TypeError|RangeError|ClockDriftError|DecryptionError|IdentityError|EnvelopeError|UntrustedDeviceError|SyncProtocolError|PairingFaultError)$/;

/** Bilinçli istisnalar: `dosya` ya da `dosya|dizginin başı` → gerekçe. Satır numarası kullanılmaz (kayar). */
const ALLOW: Readonly<Record<string, string>> = {
  'src/inline/ui.ts|Codeyzer Pass ğüşıöç': 'yazı tipinin yüklenmesini bekleyen örnek metin (document.fonts.load), gösterilmez',
  'src/i18n/index.ts|Türkçe': 'dil seçicide her dil kendi adıyla görünür, çevrilmez',
  'src/services/cloudPost/DriveCloudPostService.ts|Google Drive isteği reddetti': "Drive isteğinin teknik hatası: messageOf göstermez, günlüğe gider",
  'src/ui/components/Logo.tsx': 'marka (Codeyzer Pass yazısı), çevrilmez',
  'desktop/src/nativeHost.ts': 'Chrome köprüsünün başlatıcı betiğindeki yorum ve köprü bildiriminin açıklaması: kullanıcıya gösterilmez',
  'desktop/src/linux/memoryProtection.ts': 'Linux süreçlerinin bellek korumasının günlük satırı (main.ts console.log ile yazar): kullanıcıya gösterilmez',
};

type Verdict = 'key' | 'typed' | 'dev' | 'inert' | `leak:${string}`;

function calleeName(expression: ts.Expression): string {
  if (ts.isIdentifier(expression)) return expression.text;
  if (expression.kind === ts.SyntaxKind.ThisKeyword) return 'this';
  if (ts.isPropertyAccessExpression(expression)) {
    const left = calleeName(expression.expression);
    return left ? `${left}.${expression.name.text}` : expression.name.text;
  }
  if (ts.isNonNullExpression(expression) || ts.isParenthesizedExpression(expression)) return calleeName(expression.expression);
  return '';
}

/** Tür `MsgId` içeriyor mu; aynı dosyada tanımlı bir tür adına bir kez iner. */
function typeMentionsMsgId(type: ts.TypeNode | undefined, file: ts.SourceFile): boolean {
  if (!type) return false;
  const text = type.getText(file);
  if (/\bMsgId\b/.test(text)) return true;
  for (const match of text.matchAll(/\b[A-Z]\w*\b/g)) {
    const declaration = file.statements.find(
      (statement) => (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name.text === match[0],
    );
    if (declaration && /\bMsgId\b/.test(declaration.getText(file))) return true;
  }
  return false;
}

function enclosingFunction(node: ts.Node): ts.SignatureDeclaration | undefined {
  for (let parent = node.parent; parent; parent = parent.parent) if (ts.isFunctionLike(parent)) return parent;
  return undefined;
}

const PASS_THROUGH = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken]);
const COMPARE = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

/** Dizginin değeri nereye akıyor: yukarı doğru tırmanır, ilk anlamlı bağlamda karar verir. */
export function classify(literal: ts.Node, file: ts.SourceFile, path = ''): Verdict {
  let child: ts.Node = literal;
  for (let parent = literal.parent; parent; child = parent, parent = parent.parent) {
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
      if (parent.expression === child) return 'leak:callee';
      const callee = calleeName(parent.expression);
      const args: readonly ts.Node[] = parent.arguments ?? [];
      const index = args.indexOf(child);
      if ((KEY_ARGS[callee] ?? FILE_KEY_ARGS[path]?.[callee])?.includes(index)) return 'key';
      if (DEV_CALLEES.test(callee)) return 'dev';
      return `leak:${callee || '?'}(#${index})`;
    }
    if (ts.isJsxAttribute(parent)) return `leak:${parent.name.getText(file)}=`;
    if (ts.isJsxExpression(parent) || ts.isJsxElement(parent) || ts.isJsxFragment(parent)) return 'leak:jsx';
    if (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent) || ts.isParameter(parent)) {
      return typeMentionsMsgId(parent.type, file) ? 'typed' : `leak:${parent.name.getText(file)}`;
    }
    if (ts.isReturnStatement(parent)) return typeMentionsMsgId(enclosingFunction(parent)?.type, file) ? 'typed' : 'leak:return';
    if (ts.isArrowFunction(parent) && parent.body === child) return typeMentionsMsgId(parent.type, file) ? 'typed' : 'leak:arrow';
    if (ts.isLiteralTypeNode(parent) || ts.isCaseClause(parent) || ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return 'inert';
    if ((ts.isPropertyAssignment(parent) || ts.isPropertyAccessExpression(parent)) && parent.name === child) return 'inert';
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) return 'inert';
    if (ts.isBinaryExpression(parent)) {
      if (COMPARE.has(parent.operatorToken.kind)) return 'inert';
      if (PASS_THROUGH.has(parent.operatorToken.kind)) continue;
      return `leak:${ts.SyntaxKind[parent.operatorToken.kind]}`;
    }
    if (ts.isConditionalExpression(parent)) {
      if (parent.condition === child) return 'inert';
      continue;
    }
    if (ts.isSatisfiesExpression(parent)) {
      if (/\bMsgId\b/.test(parent.type.getText(file))) return 'typed';
      continue;
    }
    if (
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isTemplateSpan(parent) ||
      ts.isTemplateExpression(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isObjectLiteralExpression(parent) ||
      ts.isArrayLiteralExpression(parent) ||
      ts.isSpreadElement(parent) ||
      (ts.isElementAccessExpression(parent) && parent.expression === child)
    ) {
      continue;
    }
    return `leak:${ts.SyntaxKind[parent.kind]}`;
  }
  return 'leak:?';
}

interface Hit {
  file: string;
  line: number;
  text: string;
  verdict: Verdict;
}

function scanSource(name: string, source: string): Hit[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: Hit[] = [];
  const add = (node: ts.Node, text: string, verdict: Verdict) =>
    hits.push({ file: name, line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, text, verdict });
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      if (LETTERS.test(node.text)) add(node, node.text.trim(), 'leak:jsx-metni');
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) &&
      (TR.test(node.text) || (ts.isJsxAttribute(node.parent) && TEXT_ATTRIBUTES.has(node.parent.name.getText(file)) && LETTERS.test(node.text)))
    ) {
      if (!NEUTRAL.test(node.text)) add(node, node.text, classify(node, file, name));
    }
    node.forEachChild(visit);
  };
  visit(file);
  return hits;
}

/** Kullanıcıya görünen JSX öznitelikleri: Türkçe harfi olmasa da harf taşıyorsa sızıntıdır. */
const TEXT_ATTRIBUTES = new Set(['label', 'title', 'placeholder', 'aria-label', 'alt', 'confirmLabel', 'message', 'detail', 'helperText', 'tooltip']);

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const absolute = join(dir, name);
    const path = relative(ROOT, absolute).split(sep).join('/');
    if (SKIP.has(path)) continue;
    if (statSync(absolute).isDirectory()) walk(absolute, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name)) out.push(path);
  }
}

function allowed(hit: Hit): boolean {
  return Object.keys(ALLOW).some((key) => {
    const [file, prefix] = key.split('|');
    return file === hit.file && (prefix === undefined || hit.text.trimStart().startsWith(prefix));
  });
}

describe('Türkçe metin katalogdan geçmeden kullanıcıya gitmez', () => {
  it('sınıflandırıcı: anahtar, türlü, geliştirici, etkisiz ve sızıntı ayrımı (örnek kaynakla)', () => {
    const source = [
      "t('anahtar çeviri');",
      "t('ayar {v}', { v: on ? 'açık' : 'kapalı' });",
      "throw new UserError('kullanıcı hatası');",
      "console.warn(`geliştirici çıktısı ${a}`);",
      "throw new SyncProtocolError('iç hata');",
      "debugLog('eş düştü', shortId(id));",
      "const m: MsgId = ({ a: 'birinci seçenek' })[k];",
      "if (x === 'karşılaştırma') {}",
      "const s: string = 'düz metin';",
      "notify(`${n} kayıt eklendi`);",
    ].join('\n');
    const verdicts = scanSource('ornek.ts', source).map((hit) => `${hit.text}=${hit.verdict.split(':')[0]}`);
    expect(verdicts).toEqual([
      'anahtar çeviri=key',
      'açık=leak',
      'kapalı=leak',
      'kullanıcı hatası=key',
      'geliştirici çıktısı =dev',
      'iç hata=dev',
      'eş düştü=dev',
      'birinci seçenek=typed',
      'karşılaştırma=inert',
      'düz metin=leak',
      ' kayıt eklendi=leak',
    ]);
    const jsx = scanSource('ornek.tsx', 'const a = <Button title="Kaydet">Parola {t(\'çevrili\')}</Button>;').map((hit) => `${hit.text}=${hit.verdict.split(':')[0]}`);
    expect(jsx).toEqual(['Kaydet=leak', 'Parola=leak', 'çevrili=key']);
  });

  it('src ve desktop/src: sızıntı yok (ya katalogdan geçir ya ALLOW a gerekçesiyle ekle)', () => {
    const files: string[] = [];
    for (const root of ROOTS) walk(join(ROOT, root), files);
    const hits = files.flatMap((file) => scanSource(file, readFileSync(join(ROOT, file), 'utf8')));
    // Tarama kırılırsa yalancı yeşil olmasın: ağaçta yüzlerce anahtar ve geliştirici çıktısı var
    expect(files.length).toBeGreaterThan(150);
    expect(hits.filter((hit) => hit.verdict === 'key').length).toBeGreaterThan(150);
    expect(hits.filter((hit) => hit.verdict === 'dev').length).toBeGreaterThan(20);
    const leaks = hits
      .filter((hit) => hit.verdict.startsWith('leak') && !allowed(hit))
      .map((hit) => `${hit.file}:${hit.line} [${hit.verdict}] ${hit.text.replace(/\s+/g, ' ').slice(0, 90)}`);
    expect(leaks, `katalog dışı Türkçe metin (${leaks.length}):\n${leaks.join('\n')}`).toEqual([]);
    // Ölü istisna kalmasın: her ALLOW girişi en az bir dizgiyi karşılamalı
    expect(Object.keys(ALLOW).filter((key) => !hits.some((hit) => allowed(hit) && (key.includes('|') ? hit.text.trimStart().startsWith(key.split('|')[1]) : true) && hit.file === key.split('|')[0]))).toEqual([]);
  });
});
