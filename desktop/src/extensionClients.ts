import { createHash, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import type { ExtensionClient } from '../../src/services/desktopLink/protocol';
import type { ExtensionConnection } from '../../src/services/extensionLink/ExtensionLinkService';

interface ApprovedClient {
  id: string;
  name: string;
  /** İstemci anahtarının SHA-256 özeti; anahtarın kendisi saklanmaz. */
  keyHash: string;
  approvedAt: number;
}

/**
 * Kullanıcının Mac'te onayladığı tarayıcı eklentileri. Dosya okunamazsa liste boş sayılır: tarayıcılar
 * yeniden eşleştirme ister, bozuk bir dosya kimseye kapı açmaz.
 */
export class ExtensionClients {
  private cache?: ApprovedClient[];

  constructor(private readonly file: string) {}

  async isApproved(client: ExtensionClient): Promise<boolean> {
    const approved = (await this.load()).find((entry) => entry.id === client.id);
    if (!approved) return false;
    const expected = Buffer.from(approved.keyHash, 'hex');
    const actual = Buffer.from(hashKey(client.key), 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  async approve(client: ExtensionClient): Promise<void> {
    const next = (await this.load()).filter((entry) => entry.id !== client.id);
    next.push({ id: client.id, name: client.name, keyHash: hashKey(client.key), approvedAt: Date.now() });
    await this.save(next);
  }

  /** Ayarlarda tek tek gösterilen onaylar, en yenisi önce; anahtarın özeti arayüze gitmez. */
  async list(): Promise<ExtensionConnection[]> {
    return (await this.load())
      .map(({ id, name, approvedAt }) => ({ id: String(id), name: String(name), approvedAt: Number(approvedAt) || 0 }))
      .sort((a, b) => b.approvedAt - a.approvedAt);
  }

  /** Tek bir tarayıcının onayını kaldırır: o eklenti yeniden eşleştirme ister, ötekiler etkilenmez. */
  async remove(id: unknown): Promise<void> {
    if (typeof id !== 'string') return;
    const clients = await this.load();
    const next = clients.filter((entry) => entry.id !== id);
    if (next.length !== clients.length) await this.save(next);
  }

  /** Bütün onaylar; yalnız bu cihazdaki kasa silinince (3.16). */
  async clear(): Promise<void> {
    await this.save([]);
  }

  private async load(): Promise<ApprovedClient[]> {
    if (!this.cache) {
      try {
        const parsed: unknown = JSON.parse(await fs.readFile(this.file, 'utf8'));
        this.cache = Array.isArray(parsed) ? (parsed as ApprovedClient[]) : [];
      } catch {
        this.cache = [];
      }
    }
    return this.cache;
  }

  private async save(clients: ApprovedClient[]): Promise<void> {
    const temp = `${this.file}.gecici`;
    await fs.writeFile(temp, JSON.stringify(clients, null, 2), { mode: 0o600 });
    await fs.rename(temp, this.file);
    this.cache = clients;
  }
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
