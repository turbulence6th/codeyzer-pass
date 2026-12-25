// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { ExtensionApproval, ExtensionLinkService } from '../../services/extensionLink/ExtensionLinkService';
import { SecretAccessDeniedError } from '../../services/secretStore/SecretStore';
import { t } from '../../i18n/locale';
import { testPlatform } from './appTestHelpers';

/**
 * Yeni tarayıcının onayı (CHROME_EKLENTISI.md 6.6; kullanıcının kararı, 25 Aralık 2026): onaylanan tarayıcı sonradan bütün
 * kasaya erişir (yeni cihaz eklemek gibi), onay kimliği yeniden doğrular, kasa kilitliyken de açıkken de. Ret sormaz.
 */
const SEBEP = 'Yeni tarayıcıyı bağlamak için kimliğini doğrula';

type Handler = Parameters<ExtensionLinkService['onApproval']>[0];

/** Masaüstü köprüsünün taklidi: uygulamanın kurduğu onay işleyicisine istek verir, cevabı ve süre dolmasını izler. */
function tarayiciKoprusu() {
  let handler: Handler;
  const link: Pick<ExtensionLinkService, 'resetClients' | 'onApproval'> = {
    resetClients: async () => undefined,
    onApproval: (next) => {
      handler = next;
    },
  };
  const iste = (approval: ExtensionApproval) => {
    if (!handler) throw new Error('Onay işleyicisi kurulmadı.');
    const ended: Array<() => void> = [];
    let cevap: boolean | undefined;
    void handler(approval, (listener) => ended.push(listener)).then((answer) => {
      cevap = answer;
    });
    return { cevap: () => cevap, sureDoldu: () => ended.forEach((listener) => listener()) };
  };
  return { link, iste };
}

const acik: VaultApp[] = [];

async function kur(kasa: 'acik' | 'kilitli' | 'yok' = 'acik') {
  const test = testPlatform();
  const kopru = tarayiciKoprusu();
  test.platform.extensionLink = kopru.link;
  const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  if (kasa !== 'yok') await app.createVault('Mac');
  if (kasa === 'kilitli') app.lock();
  test.secrets.reasons.length = 0;
  return { app, secrets: test.secrets, iste: kopru.iste };
}

const bekle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

describe('VaultApp - yeni tarayıcının onayı', () => {
  it('istek durumda görünmeli: tarayıcının adı ve kod', async () => {
    const { app, iste } = await kur();
    iste({ name: 'Chrome', code: '123456' });
    expect(app.getState().extensionApproval).toEqual({ name: 'Chrome', code: '123456' });
  });

  it('doğrulama reddedilirse onaylanmamalı, istek beklemeye devam etmeli', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });

    secrets.deny = true;
    await expect(app.approveExtension()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    await bekle();

    expect(secrets.reasons).toEqual([t(SEBEP)]);
    expect(istek.cevap()).toBeUndefined();
    expect(app.getState().extensionApproval).toEqual({ name: 'Chrome', code: '123456' });
  });

  it('doğrulama tutarsa onaylanmalı ve istek kapanmalı', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });

    await expect(app.approveExtension()).resolves.toBe(true);
    await bekle();

    expect(secrets.reasons).toEqual([t(SEBEP)]);
    expect(istek.cevap()).toBe(true);
    expect(app.getState().extensionApproval).toBeUndefined();
  });

  it('reddedilen doğrulamadan sonra yeniden onaylanabilmeli', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });
    secrets.deny = true;
    await expect(app.approveExtension()).rejects.toBeInstanceOf(SecretAccessDeniedError);

    secrets.deny = false;
    await expect(app.approveExtension()).resolves.toBe(true);
    await bekle();

    expect(secrets.reasons).toEqual([t(SEBEP), t(SEBEP)]);
    expect(istek.cevap()).toBe(true);
  });

  it('ret kimlik sormamalı', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });

    app.rejectExtension();
    await bekle();

    expect(secrets.reasons).toEqual([]);
    expect(istek.cevap()).toBe(false);
    expect(app.getState().extensionApproval).toBeUndefined();
  });

  it('kasa kilitliyken de kimlik sorulmalı ve kasa kilitli kalmalı', async () => {
    const { app, secrets, iste } = await kur('kilitli');
    const istek = iste({ name: 'Chrome', code: '123456' });

    secrets.deny = true;
    await expect(app.approveExtension()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    await bekle();
    expect(istek.cevap()).toBeUndefined();

    secrets.deny = false;
    await expect(app.approveExtension()).resolves.toBe(true);
    await bekle();

    expect(secrets.reasons).toEqual([t(SEBEP), t(SEBEP)]);
    expect(istek.cevap()).toBe(true);
    expect(app.getState().phase).toBe('locked');
  });

  it('kasa yokken kimlik sorulmadan onaylanmalı: doğrulanacak anahtar yok, kasada bir şey yok (ilk kullanım)', async () => {
    const { app, secrets, iste } = await kur('yok');
    const istek = iste({ name: 'Chrome', code: '123456' });

    await expect(app.approveExtension()).resolves.toBe(true);
    await bekle();

    expect(app.getState().phase).toBe('setup');
    expect(secrets.reasons).toEqual([]);
    expect(istek.cevap()).toBe(true);
  });

  it('art arda iki basış tek doğrulama penceresi açmalı', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });
    let birak!: () => void;
    secrets.hold = new Promise((resolve) => (birak = resolve));

    const ilk = app.approveExtension();
    const ikinci = app.approveExtension();
    birak();

    await expect(Promise.all([ilk, ikinci])).resolves.toEqual([true, true]);
    await bekle();
    expect(secrets.reasons).toEqual([t(SEBEP)]);
    expect(istek.cevap()).toBe(true);
  });

  it('süresi dolan istek kapanmalı; sonradan onaylamak kimlik sormamalı', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });

    istek.sureDoldu();
    expect(app.getState().extensionApproval).toBeUndefined();

    await expect(app.approveExtension()).resolves.toBe(false);
    expect(secrets.reasons).toEqual([]);
  });

  it('doğrulama sürerken reddedilen ya da süresi dolan istek onaylanmamalı', async () => {
    const { app, secrets, iste } = await kur();
    const istek = iste({ name: 'Chrome', code: '123456' });
    let birak!: () => void;
    secrets.hold = new Promise((resolve) => (birak = resolve));

    const onay = app.approveExtension();
    await bekle();
    app.rejectExtension();
    birak();

    await expect(onay).resolves.toBe(false);
    await bekle();
    expect(istek.cevap()).toBe(false);

    // Süresi dolan
    const ikinci = iste({ name: 'Brave', code: '654321' });
    secrets.hold = new Promise((resolve) => (birak = resolve));
    const onay2 = app.approveExtension();
    await bekle();
    ikinci.sureDoldu();
    birak();

    await expect(onay2).resolves.toBe(false);
    await bekle();
    expect(ikinci.cevap()).toBe(false);
  });

  it('doğrulama sürerken yeni istek gelirse eski onay yenisini onaylamamalı', async () => {
    const { app, secrets, iste } = await kur();
    const eski = iste({ name: 'Chrome', code: '123456' });
    let birak!: () => void;
    secrets.hold = new Promise((resolve) => (birak = resolve));

    const onay = app.approveExtension();
    await bekle();
    const yeni = iste({ name: 'Brave', code: '654321' });
    birak();

    await expect(onay).resolves.toBe(false);
    await bekle();
    expect(eski.cevap()).toBe(false);
    expect(yeni.cevap()).toBeUndefined();
    expect(app.getState().extensionApproval).toEqual({ name: 'Brave', code: '654321' });
  });
});
