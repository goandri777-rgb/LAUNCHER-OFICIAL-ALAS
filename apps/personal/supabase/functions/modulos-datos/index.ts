// modulos-datos — puerta única a los datos de Horas FOX y Vacaciones.
//
// POST { action: 'login', sso }                        → { session, user }
// POST { action: 'load',  session, app }               → { data, version, updated_by, updated_at }
// POST { action: 'save',  session, app, data, version } → { ok, version } | 409 { conflict, version, data }
//
// · El token del launcher se valida con su Edge Function (verify-sso-token).
// · La sesión propia dura 10 h y se firma con MODULOS_SESSION_SECRET
//   (Supabase → Edge Functions → Secrets). Sin ese secreto no responde.
// · Las tablas solo se tocan con la service_role, que Supabase inyecta acá
//   adentro y nunca sale del servidor.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const VERIFY_URL = 'https://xkgumqztscqcwamtimuh.supabase.co/functions/v1/verify-sso-token';
// anon key PÚBLICA del proyecto del launcher (la misma que usan todos los módulos).
const VERIFY_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhrZ3VtcXp0c2NxY3dhbXRpbXVoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzMDc0MjEsImV4cCI6MjA5NTg4MzQyMX0.ncD9XUgR6VDhKiShPAwdNgp3tRoKWIlt4JFEq8audX8';
const SECRET = Deno.env.get('MODULOS_SESSION_SECRET') ?? '';
const APPS = ['fox', 'vacaciones', 'horarios'];
// Apps que solo puede leer/guardar el rol admin (aunque tenga otros permisos).
const ADMIN_APPS = ['horarios'];
const isAdmin = (r: unknown) => ['admin', 'administrador'].includes(String(r ?? '').toLowerCase());
// Permisos del launcher que habilitan estos datos (además del rol admin).
const PERMS = ['calendario', 'horas-fox', 'vacaciones'];
const SESSION_MS = 10 * 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s: string) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return atob(s); };
const hmacKey = () => crypto.subtle.importKey('raw', enc.encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function sign(payload: Record<string, unknown>) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(), enc.encode(body));
  return body + '.' + b64u(sig);
}
async function readSession(token: unknown): Promise<{ n: string; r: string; exp: number } | null> {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), Uint8Array.from(fromB64u(sig), c => c.charCodeAt(0)), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(decodeURIComponent(escape(fromB64u(body))));
    return Date.now() < p.exp ? p : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (SECRET.length < 32) return json({ error: 'Falta configurar MODULOS_SESSION_SECRET' }, 500);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'json' }, 400); }

  if (b.action === 'login') {
    const r = await fetch(VERIFY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: VERIFY_ANON, Authorization: 'Bearer ' + VERIFY_ANON }, body: JSON.stringify({ token: String(b.sso ?? '') }) });
    const v = await r.json().catch(() => ({}));
    if (!v.valid) return json({ error: 'Token del launcher inválido o vencido' }, 401);
    const p = v.payload ?? {};
    const role = String(p.role ?? '').toLowerCase();
    const perms: string[] = Array.isArray(p.permissions) ? p.permissions : [];
    if (role !== 'admin' && role !== 'administrador' && !PERMS.some(k => perms.includes(k))) return json({ error: 'Sin permiso para este módulo' }, 403);
    const user = { n: String(p.name ?? p.email ?? 'Usuario'), r: String(p.role ?? '') };
    return json({ session: await sign({ ...user, exp: Date.now() + SESSION_MS }), user: { name: user.n, role: user.r } });
  }

  const s = await readSession(b.session);
  if (!s) return json({ error: 'Sesión vencida: volvé a entrar desde el launcher' }, 401);
  const app = String(b.app ?? '');
  if (!APPS.includes(app)) return json({ error: 'app' }, 400);
  if (ADMIN_APPS.includes(app) && !isAdmin(s.r)) return json({ error: 'Solo el rol admin puede ver Horarios' }, 403);

  if (b.action === 'load') {
    const { data, error } = await sb.from('modulo_estado').select('data, version, updated_by, updated_at').eq('app', app).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    return json(data ?? { data: null, version: 0 });
  }

  if (b.action === 'save') {
    if (b.data === null || typeof b.data !== 'object') return json({ error: 'data' }, 400);
    if (JSON.stringify(b.data).length > MAX_BYTES) return json({ error: 'Datos demasiado grandes' }, 413);
    const { data, error } = await sb.rpc('modulo_guardar', { p_app: app, p_data: b.data, p_version: Number(b.version ?? 0), p_user: s.n });
    if (error) return json({ error: error.message }, 500);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.ok) return json({ conflict: true, version: row?.version ?? 0, data: row?.data ?? null, updated_by: row?.updated_by, updated_at: row?.updated_at }, 409);
    return json({ ok: true, version: row.version, updated_at: row.updated_at });
  }

  return json({ error: 'action' }, 400);
});
