// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPendingTurnOff, ChromeBrowserAutofillSettingsService, savedPasswordsUrl } from '../../services/browserAutofill/ChromeBrowserAutofillSettingsService';

type Setting = { value: boolean; levelOfControl: chrome.types.LevelOfControl };

/** chrome.privacy'nin bir ayarı: set eklentiye bağlar, clear kullanıcının kendi değerine döndürür. */
function fakeSetting(own = true) {
  const state: { own: boolean; current: Setting } = { own, current: { value: own, levelOfControl: 'controllable_by_this_extension' } };
  return {
    state,
    get: vi.fn(async () => ({ ...state.current })),
    set: vi.fn(async ({ value }: { value: boolean }) => {
      if (state.current.levelOfControl === 'controllable_by_this_extension' || state.current.levelOfControl === 'controlled_by_this_extension') {
        state.current = { value, levelOfControl: 'controlled_by_this_extension' };
      }
    }),
    clear: vi.fn(async () => {
      if (state.current.levelOfControl === 'controlled_by_this_extension') state.current = { value: state.own, levelOfControl: 'controllable_by_this_extension' };
    }),
  };
}

describe('tarayıcının kendi doldurma özellikleri (Chrome)', () => {
  let granted: boolean;
  let local: Record<string, unknown>;
  let passwords: ReturnType<typeof fakeSetting>;
  let formHistory: ReturnType<typeof fakeSetting>;
  const request = vi.fn();
  const create = vi.fn();

  beforeEach(() => {
    granted = false;
    local = {};
    passwords = fakeSetting();
    formHistory = fakeSetting();
    request.mockReset().mockImplementation(async () => (granted = true));
    create.mockReset().mockResolvedValue({});
    const privacy = { services: { passwordSavingEnabled: passwords, autofillAddressEnabled: formHistory } };
    vi.stubGlobal('chrome', {
      permissions: { contains: async () => granted, request },
      // İzin yokken Chrome'da chrome.privacy tanımlı değildir
      get privacy() {
        if (!granted) throw new Error('chrome.privacy izinsiz okunmamalı');
        return privacy;
      },
      storage: {
        local: {
          get: async (key: string) => ({ [key]: local[key] }),
          set: async (items: Record<string, unknown>) => void Object.assign(local, items),
          remove: async (key: string) => void delete local[key],
        },
      },
      tabs: { create },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const service = () => new ChromeBrowserAutofillSettingsService();

  it('izin verilmeden ayarlar okunmaz; kart gösterilir', async () => {
    expect(await service().status()).toEqual({ features: { parolalar: 'bilinmiyor', 'form-gecmisi': 'bilinmiyor' }, dismissed: false });
  });

  it('izin kullanıcının dokunuşunda hemen istenir, verilince sadece istenen özellik kapanır', async () => {
    const result = service().turnOff('parolalar');
    // Araya bekleme girmeden: Chrome kullanıcının dokunuşu sürerken ister
    expect(request).toHaveBeenCalledWith({ permissions: ['privacy'] });
    expect(await result).toBe('kapali');
    expect(passwords.set).toHaveBeenCalledWith({ value: false });
    expect(formHistory.set).not.toHaveBeenCalled();
    expect(await service().status()).toEqual({ features: { parolalar: 'kapali', 'form-gecmisi': 'acik' }, dismissed: false });

    expect(await service().turnOff('form-gecmisi')).toBe('kapali');
    expect(formHistory.state.current).toEqual({ value: false, levelOfControl: 'controlled_by_this_extension' });
    expect(local).toEqual({});
  });

  it('açılır pencere izin penceresiyle kapanırsa istenen özelliği arka plan kapatır (öbürüne dokunmaz)', async () => {
    // Açılır pencere izin istendiği an kapandı: kendi işini bitiremedi
    request.mockImplementationOnce(() => new Promise(() => undefined));
    void service().turnOff('form-gecmisi');
    await vi.waitFor(() => expect(local['codeyzer.tarayici-ayari.kapatilacak']).toBe('form-gecmisi'));
    granted = true;
    await applyPendingTurnOff();
    expect(formHistory.state.current.value).toBe(false);
    expect(passwords.set).not.toHaveBeenCalled();
    expect(local).toEqual({});
    // İstek yokken izin verilirse bir şey kapatılmaz
    await applyPendingTurnOff();
    expect(passwords.set).not.toHaveBeenCalled();
  });

  it('izin reddedilirse bir şey değişmez', async () => {
    request.mockResolvedValueOnce(false);
    expect(await service().turnOff('parolalar')).toBe('bilinmiyor');
    expect(passwords.set).not.toHaveBeenCalled();
    expect(local).toEqual({});
  });

  it('kullanıcı kendisi kapattıysa dokunulmaz; başka eklenti ya da kuruluş ilkesi açık tutuyorsa değiştirilmez', async () => {
    granted = true;
    passwords.state.current = { value: false, levelOfControl: 'controllable_by_this_extension' };
    expect(await service().turnOff('parolalar')).toBe('kapali');
    expect(passwords.set).not.toHaveBeenCalled();

    for (const levelOfControl of ['controlled_by_other_extensions', 'not_controllable'] as const) {
      formHistory.state.current = { value: true, levelOfControl };
      expect(await service().turnOff('form-gecmisi')).toBe('kilitli');
      expect(formHistory.set).not.toHaveBeenCalled();
    }
  });

  it('ayarlardan geri açılır: denetim tarayıcıya bırakılır; tarayıcının kendi ayarı da kapalıysa açık yazılır', async () => {
    expect(await service().turnOn('parolalar')).toBe('bilinmiyor');
    expect(passwords.clear).not.toHaveBeenCalled();

    // Kullanıcının kendi ayarı açık: denetim bırakılır, bir şey yazılmaz
    await service().turnOff('parolalar');
    expect(await service().turnOn('parolalar')).toBe('acik');
    expect(passwords.clear).toHaveBeenCalledWith({});
    expect(passwords.state.current.levelOfControl).toBe('controllable_by_this_extension');

    // Kullanıcı önceden tarayıcıdan kapatmış: anahtar dediğini yapar
    formHistory.state.own = false;
    formHistory.state.current = { value: false, levelOfControl: 'controllable_by_this_extension' };
    expect(await service().turnOn('form-gecmisi')).toBe('acik');
    expect(formHistory.set).toHaveBeenLastCalledWith({ value: true });

    // Kuruluş ilkesi kapalı tutuyor: değiştirilemez
    passwords.state.current = { value: false, levelOfControl: 'not_controllable' };
    passwords.set.mockClear();
    expect(await service().turnOn('parolalar')).toBe('kapali');
    expect(passwords.set).not.toHaveBeenCalled();
  });

  it('kapatılan kart bir daha gösterilmez; kayıtlı parolalar tarayıcının kendi sayfasında açılır', async () => {
    await service().dismiss();
    expect((await service().status()).dismissed).toBe(true);
    await service().openSaved();
    expect(create).toHaveBeenCalledWith({ url: expect.stringMatching(/^chrome:\/\//) });
  });

  it("kayıtlı parolalar: Chrome ve Brave'de parola yöneticisinin sayfası, Edge ve Opera'da ayarlardaki sayfası", () => {
    const base = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
    // Brave kendini Chrome diye tanıtır
    expect(savedPasswordsUrl(base)).toBe('chrome://password-manager/passwords');
    expect(savedPasswordsUrl(`${base} Edg/156.0.0.0`)).toBe('chrome://settings/passwords');
    expect(savedPasswordsUrl(`${base} OPR/139.0.0.0`)).toBe('chrome://settings/passwords');
  });
});
