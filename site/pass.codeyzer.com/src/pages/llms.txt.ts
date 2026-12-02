import type { APIRoute } from 'astro';
import { llmsIndex } from '../lib/llms';

/** `/llms.txt`: yapay zekâ asistanları için site özeti (llmstxt.org). Üretici ve gerekçe: `lib/llms.ts`. */
export const GET: APIRoute = () => new Response(llmsIndex(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
