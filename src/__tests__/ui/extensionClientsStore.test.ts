// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createClientsStore } from '../../ui/extensionClientsStore';
import type { ExtensionConnection } from '../../services/extensionLink/ExtensionLinkService';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const brave: ExtensionConnection = { id: 'brave', name: 'Brave', approvedAt: 1 };

describe('bağlı tarayıcıların listesi', () => {
  it('sonra başlayan okuma önce biterse eski okumanın listesi onu ezmez', async () => {
    // Tarayıcı onaylanırken: onaydan önce başlayan okuma (boş liste) onaydan sonrakinden geç dönüyordu, öneri geri geliyordu
    const answers = [deferred<ExtensionConnection[]>(), deferred<ExtensionConnection[]>()];
    let call = 0;
    const store = createClientsStore({ isSupported: () => true, clients: () => answers[call++].promise });
    const first = store.refresh();
    const second = store.refresh();
    answers[1].resolve([brave]);
    await second;
    answers[0].resolve([]);
    await first;
    expect(store.clients).toEqual([brave]);
  });

  it('okunamayan liste bilineni silmez, okunan liste dinleyicilere bildirilir', async () => {
    let fail = false;
    const store = createClientsStore({ isSupported: () => true, clients: async () => (fail ? Promise.reject(new Error('yok')) : [brave]) });
    let changes = 0;
    store.listeners.add(() => changes++);
    await store.refresh();
    fail = true;
    await store.refresh();
    expect(store.clients).toEqual([brave]);
    expect(changes).toBe(1);
  });
});

describe('bağlanmamış eklenti', () => {
  it('liste okunurken bağlanmamış eklentinin ulaşıp ulaşmadığı da okunur; okunamazsa ulaşmadı sayılır', async () => {
    let seen: boolean | Error = true;
    const store = createClientsStore({
      isSupported: () => true,
      clients: async () => [],
      unpairedSeen: async () => (seen instanceof Error ? Promise.reject(seen) : seen),
    });
    await store.refresh();
    expect(store.unpaired).toBe(true);
    seen = new Error('eski köprü');
    await store.refresh();
    expect(store.unpaired).toBe(false);
  });
});
