import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { collectInputs, inlineFieldOf, isPasswordField, isSignupPassword, isUsernameStep } from '../../contentScript/fields';
import { testVisible } from './testVisible';

// Gerçek sitelerin taramasından (CHROME_EKLENTISI.md 6.2 › Gerçek sitelerde tarama, 23 Aralık 2026) küçültülmüş sayfa
// örnekleri: yalnız alan bulmayı etkileyen öğeler ve nitelikler, sitenin metni ve markası olmadan. Her örnekte beklenen
// karar kutunun üstünde yazar:
//   data-beklenen: "kullanici" (simge), "kullanici?" (giriş olduğu kesin değil: simge ancak sitede hesap varsa),
//                  "parola", "kod" (doğrulama kodu kipi), "yok" (simge yok, sayfa taranmaz ya da kutu seçilmez)
//   data-kayit:    "evet" ya da "hayir": parola kutusu kayıt ya da parola belirleme kutusu mu (isSignupPassword)
//   data-adim:     "evet" ya da "hayir": parolasız gönderimde kullanıcı adı adımı diye yakalanır mı (isUsernameStep)

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'siteler');
const read = (name: string) => readFileSync(path.join(folder, name), 'utf8');
const fixtures = readdirSync(folder)
  .filter((name) => name.endsWith('.html'))
  .sort();
const options = { isVisible: testVisible };

function decision(input: HTMLInputElement): string {
  const field = inlineFieldOf(input, options);
  if (!field) return 'yok';
  if (field.mode === 'kod') return 'kod';
  if (isPasswordField(input)) return 'parola';
  return field.unconfirmed ? 'kullanici?' : 'kullanici';
}

const label = (input: HTMLInputElement, index: number) => `#${index} ${input.outerHTML.slice(0, 140)}`;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('gerçek sitelerden küçültülmüş örnekler', () => {
  it('örnek klasörü boş değil ve her örnekte beklenen bir karar var', () => {
    expect(fixtures.length).toBeGreaterThan(0);
    for (const name of fixtures) expect(read(name), name).toContain('data-beklenen=');
  });

  for (const name of fixtures) {
    it(name.replace(/\.html$/, ''), () => {
      document.body.innerHTML = read(name);
      const inputs = collectInputs(document);
      inputs.forEach((input, index) => {
        const expected = input.dataset.beklenen;
        if (expected) expect(decision(input), label(input, index)).toBe(expected);
        const signup = input.dataset.kayit;
        if (signup) expect(isSignupPassword(input, options), `kayıt ${label(input, index)}`).toBe(signup === 'evet');
        const step = input.dataset.adim;
        if (step) expect(isUsernameStep(input, undefined, testVisible), `adım ${label(input, index)}`).toBe(step === 'evet');
      });
    });
  }
});
