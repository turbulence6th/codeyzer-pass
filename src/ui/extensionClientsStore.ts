import type { ExtensionConnection, ExtensionLinkService } from '../services/extensionLink/ExtensionLinkService';

/** Bağlı tarayıcıların listesi (extensionClients.ts), React'siz. */
export interface ClientsStore {
  /** Henüz okunmadıysa ya da okunamadıysa undefined: öneri çıkmaz. */
  clients: ExtensionConnection[] | undefined;
  /** Bağlanmamış bir eklenti masaüstüne ulaştı (ExtensionLinkService.unpairedSeen): eklenti kurulu, bağlı değil. */
  unpaired: boolean;
  listeners: Set<() => void>;
  refresh(): Promise<void>;
}

/**
 * Okumalar sırayla uygulanır: sonra başlayan okumanın listesi önce gelirse, önceki okumanın sonradan dönen (eski) listesi
 * onu ezmez. Tarayıcı onaylanırken onaydan önce başlayan okuma (pencere öne geldi) onaydan sonrakinden geç dönebilir,
 * eklenti önerisi geri gelirdi (25 Aralık 2026, inceleme bulgusu).
 */
export function createClientsStore(service: Pick<ExtensionLinkService, 'isSupported' | 'clients'> & Partial<Pick<ExtensionLinkService, 'unpairedSeen'>>): ClientsStore {
  let started = 0;
  let applied = 0;
  const store: ClientsStore = {
    clients: undefined,
    unpaired: false,
    listeners: new Set(),
    async refresh() {
      if (!service.isSupported()) return;
      const order = ++started;
      // Önceki ana süreç unpairedSeen'i bilmez (eklenti:eslesmemis yok): ulaşmadı sayılır, şerit kurmayı söyler
      const [clients, unpaired] = await Promise.all([
        service.clients().catch(() => undefined),
        (service.unpairedSeen?.() ?? Promise.resolve(false)).catch(() => false),
      ]);
      if (clients === undefined || order < applied) return;
      applied = order;
      store.clients = clients;
      store.unpaired = unpaired === true;
      store.listeners.forEach((listener) => listener());
    },
  };
  return store;
}
