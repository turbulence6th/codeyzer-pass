import { useEffect, useSyncExternalStore } from 'react';
import type { ExtensionConnection, ExtensionLinkService } from '../services/extensionLink/ExtensionLinkService';
import { createClientsStore, type ClientsStore } from './extensionClientsStore';
import { usePlatform } from './AppContext';

/**
 * Eklentisi bağlı tarayıcılar (masaüstü; CHROME_EKLENTISI.md 6.6), arayüzün her yerinde aynı liste: Ayarlar › Tarayıcı
 * bağlantıları, İlk adımlar ve kasa ekranının eklenti şeridi (ARAYUZ_KURALLARI.md 5.14). Liste açılışta, pencere öne
 * gelince (eklentiyi kurup tarayıcıdan dönülür), bir tarayıcı onaylanınca ve kaldırılınca yeniden okunur.
 */
const stores = new WeakMap<ExtensionLinkService, ClientsStore>();

function storeOf(service: ExtensionLinkService): ClientsStore {
  let store = stores.get(service);
  if (!store) {
    store = createClientsStore(service);
    stores.set(service, store);
  }
  return store;
}

export interface ExtensionClientsView {
  /** Bu cihaz eklentiye hizmet veriyor mu (ExtensionLinkService.isSupported). */
  supported: boolean;
  clients: ExtensionConnection[] | undefined;
  /** Bağlanmamış bir eklenti masaüstüne ulaştı: eklenti kurulu ama bağlı değil (ClientsStore.unpaired). */
  unpaired: boolean;
  /** Eklenti köprüsü var ve bağlı tarayıcı yok (liste okunmuşsa). */
  missing: boolean;
  refresh(): Promise<void>;
}

export function useExtensionClients(): ExtensionClientsView {
  const { extensionLink } = usePlatform();
  const store = storeOf(extensionLink);
  const supported = extensionLink.isSupported();
  const clients = useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () => store.clients
  );

  useEffect(() => {
    if (!supported) return;
    void store.refresh();
    const onFocus = () => void store.refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [store, supported]);

  return { supported, clients, unpaired: store.unpaired, missing: supported && clients !== undefined && clients.length === 0, refresh: store.refresh };
}

/** Bir tarayıcı onaylandı: ana süreç onayı kaydedince liste yeniden okunur (kayıt cevaptan hemen sonra yazılır). */
export function refreshExtensionClientsSoon(service: ExtensionLinkService): void {
  const store = storeOf(service);
  for (const delay of [300, 1500]) setTimeout(() => void store.refresh(), delay);
}
