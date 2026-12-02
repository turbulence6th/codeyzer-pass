/** dns-packet'in kullandığımız kısmı (paket kendi tiplerini getirmez). */
declare module 'dns-packet' {
  export interface Question {
    name: string;
    type: string;
    class?: string;
  }

  export interface Answer {
    name: string;
    type: string;
    class?: string;
    ttl?: number;
    /** mDNS önbellek temizleme biti (RFC 6762 10.2) */
    flush?: boolean;
    data?: unknown;
  }

  export interface Packet {
    id?: number;
    type?: 'query' | 'response';
    flags?: number;
    questions?: Question[];
    answers?: Answer[];
    authorities?: Answer[];
    additionals?: Answer[];
  }

  export function encode(packet: Packet): Buffer;
  export function decode(buffer: Buffer): Packet;
  export const AUTHORITATIVE_ANSWER: number;
}
