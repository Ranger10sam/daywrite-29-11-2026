import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function env(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new HttpError(503, 'Service configuration is incomplete.');
  return value;
}
export function adminClient() {
  return createClient(env('SUPABASE_URL'), namedPlatformKey('SUPABASE_SECRET_KEYS') || env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
function namedPlatformKey(name:string):string|undefined {
 const raw=Deno.env.get(name);if(!raw)return undefined;
 try{const value=JSON.parse(raw);return Object.values(value).find((key):key is string=>typeof key==='string'&&key.length>0);}
 catch{throw new HttpError(503,'Platform API key configuration is invalid.');}
}
export async function authenticated(request: Request) {
  const authorization = request.headers.get('Authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) throw new HttpError(401, 'Sign in to continue.');
  const token = authorization.slice(7);
  const client = createClient(env('SUPABASE_URL'), Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || namedPlatformKey('SUPABASE_PUBLISHABLE_KEYS') || env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Please sign in again.');
  return { client, user: data.user, token };
}
export async function readJson(request: Request, maxBytes = 65536): Promise<unknown> {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new HttpError(415, 'JSON is required.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'A request body is required.');
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) { await reader.cancel(); throw new HttpError(413, 'Request is too large.'); }
    chunks.push(value);
  }
  const content = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { content.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)); }
  catch { throw new HttpError(400, 'Request contains invalid JSON.'); }
}
function headers(request: Request): Headers {
  const result = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin' });
  const origin = request.headers.get('Origin');
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://formabit.in').split(',').map(x => x.trim());
  if (origin && allowed.includes(origin)) result.set('Access-Control-Allow-Origin', origin);
  result.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info, x-daywrite-usage');
  result.set('Access-Control-Expose-Headers', 'x-daywrite-usage');
  result.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  return result;
}
export function handler(action: (request: Request, responseHeaders: Headers) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    const h = headers(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: h });
    try { return Response.json(await action(request, h), { headers: h }); }
    catch (error) {
      if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status, headers: h });
      if (error instanceof z.ZodError) return Response.json({ error: 'The supplied data is invalid.' }, { status: 400, headers: h });
      // No raw provider, SQL or journal content is written to logs or responses.
      console.error(JSON.stringify({ event: 'request_failed', type: error instanceof Error ? error.name : 'unknown' }));
      return Response.json({ error: 'The service could not complete this request. Your saved data is unchanged.' }, { status: 503, headers: h });
    }
  };
}
