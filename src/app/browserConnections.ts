import type { ExtensionConnection } from '../services/extensionLink/ExtensionLinkService';

/**
 * Ayarlar › Tarayıcı bağlantıları'nın satırları (masaüstü; ARAYUZ_KURALLARI.md 5.14, CHROME_EKLENTISI.md 6.6): bağlı
 * tarayıcılar tek tek, bağlı tarayıcı yokken "Eklentiyi kur". Liste henüz okunmamışken (src/ui/extensionClients.ts) satır
 * yerini tutan boş bir satır: tarayıcı bağlıyken "Eklentiyi kur" bir an görünüp kayboluyordu (23 Aralık 2026, inceleme
 * bulgusu).
 */
export type BrowserConnectionRows = { kind: 'loading' } | { kind: 'install' } | { kind: 'clients'; clients: ExtensionConnection[] };

export function browserConnectionRows(clients: ExtensionConnection[] | undefined): BrowserConnectionRows {
  if (clients === undefined) return { kind: 'loading' };
  return clients.length === 0 ? { kind: 'install' } : { kind: 'clients', clients };
}
