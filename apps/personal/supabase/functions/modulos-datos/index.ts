// modulos-datos — puerta única a los datos del Módulo Personal
// (Vacaciones, Estibadores FOX, Estibadores BG y Horarios Fábrica).
//
// POST { action: 'login', sso }                         → { session, user: { name, role, apps, parte } }
// POST { action: 'load',  session, app }                → { data, version, updated_by, updated_at }
// POST { action: 'save',  session, app, data, version }  → { ok, version } | 409 { conflict, version, data }
// POST { action: 'bg',    session, op, args }            → resultado de bg_api() | 400 { error }
//
// · El token del launcher se valida con su Edge Function (verify-sso-token).
// · La sesión propia dura 10 h, se firma con MODULOS_SESSION_SECRET y lleva
//   las apps habilitadas y la parte (alas | bg): cada pedido se autoriza por app.
// · Las tablas solo se tocan con la service_role, que Supabase inyecta acá
//   adentro y nunca sale del servidor.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const VERIFY_URL = 'https://xkgumqztscqcwamtimuh.supabase.co/functions/v1/verify-sso-token';
// anon key PÚBLICA del proyecto del launcher (la misma que usan todos los módulos).
const VERIFY_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhrZ3VtcXp0c2NxY3dhbXRpbXVoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzMDc0MjEsImV4cCI6MjA5NTg4MzQyMX0.ncD9XUgR6VDhKiShPAwdNgp3tRoKWIlt4JFEq8audX8';
const SECRET = Deno.env.get('MODULOS_SESSION_SECRET') ?? '';
// Apps cuyo estado es un JSON entero (load/save). Estibadores BG usa tablas propias (action 'bg').
const BLOB_APPS = ['fox', 'vacaciones', 'horarios'];
const SESSION_MS = 10 * 60 * 60 * 1000;

// <acceso> — sin dependencias: lo prueba tools/ (node) copiando este bloque.
type Parte = 'alas' | 'bg';
const esAdmin = (r: unknown) => ['admin', 'administrador'].includes(String(r ?? '').toLowerCase());
// Rol del launcher para el personal de la empresa BG: entra SOLO a Estibadores BG.
const ROL_BG = 'proveedor-bg';
// Qué apps abre cada usuario según su rol y los permisos (módulos) del launcher.
export function acceso(role: unknown, permissions: unknown): { apps: string[]; parte: Parte } | null {
  const r = String(role ?? '').toLowerCase();
  const perms = Array.isArray(permissions) ? permissions.map(String) : [];
  if (r === ROL_BG) return perms.includes('estibadores-bg') ? { apps: ['bg'], parte: 'bg' } : null;
  if (esAdmin(r)) return { apps: ['vacaciones', 'fox', 'bg', 'horarios'], parte: 'alas' };
  const apps: string[] = [];
  // Botón del launcher del Módulo Personal (key histórica 'calendario') y permisos viejos.
  if (['calendario', 'horas-fox', 'vacaciones'].some(k => perms.includes(k))) apps.push('vacaciones', 'fox');
  if (perms.includes('estibadores-bg')) apps.push('bg');
  return apps.length ? { apps, parte: 'alas' } : null;
}
// Sesiones emitidas antes de este cambio (no traen apps): lo mismo que habilitaban entonces.
export function accesoLegado(role: unknown): { apps: string[]; parte: Parte } {
  return { apps: esAdmin(role) ? ['vacaciones', 'fox', 'horarios'] : ['vacaciones', 'fox'], parte: 'alas' };
}
// </acceso>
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
type Sesion = { n: string; r: string; exp: number; a: string[]; p: Parte };
async function readSession(token: unknown): Promise<Sesion | null> {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), Uint8Array.from(fromB64u(sig), c => c.charCodeAt(0)), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(decodeURIComponent(escape(fromB64u(body))));
    if (!(Date.now() < p.exp)) return null;
    if (!Array.isArray(p.a)) { const l = accesoLegado(p.r); p.a = l.apps; p.p = l.parte; }
    return p;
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
    const acc = acceso(p.role, p.permissions);
    if (!acc) return json({ error: 'Sin permiso para este módulo' }, 403);
    const user = { n: String(p.name ?? p.email ?? 'Usuario'), r: String(p.role ?? '') };
    return json({
      session: await sign({ ...user, a: acc.apps, p: acc.parte, exp: Date.now() + SESSION_MS }),
      user: { name: user.n, role: user.r, apps: acc.apps, parte: acc.parte },
    });
  }

  const s = await readSession(b.session);
  if (!s) return json({ error: 'Sesión vencida: volvé a entrar desde el launcher' }, 401);

  // Estibadores BG: todas las reglas (quién envía, quién controla, cierres) viven en bg_api().
  if (b.action === 'bg') {
    if (!s.a.includes('bg')) return json({ error: 'Sin permiso para Estibadores BG' }, 403);
    const args = b.args ?? {};
    if (typeof args !== 'object' || Array.isArray(args)) return json({ error: 'args' }, 400);
    if (JSON.stringify(args).length > 200_000) return json({ error: 'Pedido demasiado grande' }, 413);
    const { data, error } = await sb.rpc('bg_api', { p_parte: s.p, p_usuario: s.n, p_op: String(b.op ?? ''), p_args: args });
    // P0001 = regla de negocio (mensaje pensado para el usuario); 22xxx = dato con formato inválido.
    if (error) return json({ error: error.code === 'P0001' ? error.message : /^22/.test(error.code ?? '') ? 'Dato inválido' : 'Error del servidor' }, error.code === 'P0001' || /^22/.test(error.code ?? '') ? 400 : 500);
    return json({ ok: true, data });
  }

  const app = String(b.app ?? '');
  if (!BLOB_APPS.includes(app)) return json({ error: 'app' }, 400);
  if (!s.a.includes(app)) return json({ error: 'Sin permiso para esta sección' }, 403);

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
