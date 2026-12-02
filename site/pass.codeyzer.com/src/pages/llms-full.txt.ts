import type { APIRoute } from 'astro';
import { llmsFull } from '../lib/llms';

/** `/llms-full.txt`: SSS'nin, rehberlerin ve özelliklerin tam metni (İngilizce). Üretici ve gerekçe: `lib/llms.ts`. */
export const GET: APIRoute = () => new Response(llmsFull(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
