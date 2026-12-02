// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { CapacitorCodeLinkService } from '../../services/codeLink/codeLinkServiceFactory';

const app = vi.hoisted(() => ({
  launch: undefined as string | undefined,
  listener: undefined as ((event: { url: string }) => void) | undefined,
  removed: 0,
}));

vi.mock('@capacitor/app', () => ({
  App: {
    getLaunchUrl: async () => (app.launch ? { url: app.launch } : undefined),
    addListener: async (_event: string, listener: (event: { url: string }) => void) => {
      app.listener = listener;
      return { remove: async () => void app.removed++ };
    },
  },
}));


describe('iOS doğrulama kodu kurulum bağlantısı', () => {
  it('uygulama bağlantıyla açıldıysa bağlantı bir kez verilmeli; sonrakiler ve aktarma kodu gelmeli, ilgisizler gelmemeli', async () => {
    app.launch = 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXP&issuer=GitHub';
    const gelen: string[] = [];

    const stop = new CapacitorCodeLinkService().subscribe((url) => gelen.push(url));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Açılış bağlantısı saklanan olay olarak da gelir
    app.listener?.({ url: app.launch });
    app.listener?.({ url: 'codeyzer-pass://ac' });
    app.listener?.({ url: 'OTPAUTH-MIGRATION://offline?data=CjEKCkhlbGxvId6tvu8' });

    expect(gelen).toEqual([app.launch, 'OTPAUTH-MIGRATION://offline?data=CjEKCkhlbGxvId6tvu8']);

    stop();
    await new Promise((resolve) => setTimeout(resolve, 0));
    app.listener?.({ url: 'otpauth://totp/Yeni?secret=JBSWY3DPEHPK3PXP' });
    expect(gelen).toHaveLength(2);
    expect(app.removed).toBe(1);
  });
});
