import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const TOKEN_TTL_MS = 60 * 60 * 1000
const TOKEN_ISSUER = 'alas-launcher'
const TOKEN_AUDIENCE = 'alas-modules'

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

async function signToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const payloadBase64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadBase64))
  return `${payloadBase64}.${toBase64Url(new Uint8Array(signature))}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { ok: false, reason: 'Método no permitido' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const secret = Deno.env.get('SSO_SECRET') ?? ''
  if (!supabaseUrl || !anonKey || new TextEncoder().encode(secret).length < 32) {
    return json(500, { ok: false, reason: 'El servicio SSO no está configurado' })
  }

  const authorization = req.headers.get('Authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(authorization)) {
    return json(401, { ok: false, reason: 'Iniciá sesión para abrir este módulo' })
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: authData, error: authError } = await userClient.auth.getUser()
  if (authError || !authData.user) {
    return json(401, { ok: false, reason: 'La sesión venció. Iniciá sesión nuevamente.' })
  }

  let moduleKey: string
  try {
    const body = await req.json()
    moduleKey = String(body?.moduleKey ?? '').trim()
  } catch {
    return json(400, { ok: false, reason: 'Solicitud inválida' })
  }
  if (!/^[a-z0-9._-]{2,64}$/.test(moduleKey)) {
    return json(400, { ok: false, reason: 'Módulo inválido' })
  }

  const [profileResult, allowedResult, openResult] = await Promise.all([
    userClient.from('profiles')
      .select('username,full_name,role,is_active,is_blocked')
      .eq('id', authData.user.id)
      .single(),
    userClient.rpc('get_allowed_modules'),
    userClient.rpc('open_module', { p_module_key: moduleKey }),
  ])

  const profile = profileResult.data
  if (profileResult.error || !profile || !profile.is_active || profile.is_blocked) {
    return json(403, { ok: false, reason: 'La cuenta no está habilitada para abrir módulos' })
  }
  if (allowedResult.error || !Array.isArray(allowedResult.data)) {
    return json(503, { ok: false, reason: 'No se pudieron comprobar tus permisos. Intentá de nuevo.' })
  }

  const permissions = allowedResult.data
    .filter((module: { key?: unknown; is_active?: unknown; is_blocked?: unknown }) => (
      module.is_active === true && module.is_blocked !== true && typeof module.key === 'string'
    ))
    .map((module: { key: string }) => module.key)
  if (!permissions.includes(moduleKey) || openResult.error || !openResult.data?.url) {
    return json(403, { ok: false, reason: openResult.data?.reason || 'No tenés permiso para abrir este módulo' })
  }

  let destination: URL
  try {
    destination = new URL(String(openResult.data.url))
  } catch {
    return json(503, { ok: false, reason: 'La dirección del módulo no es válida' })
  }
  if (destination.protocol !== 'https:') {
    return json(503, { ok: false, reason: 'El módulo no tiene una dirección HTTPS segura' })
  }

  const issuedAt = Date.now()
  const payload = {
    userId: authData.user.id,
    name: profile.full_name || profile.username || authData.user.email || 'Usuario',
    email: authData.user.email ?? '',
    role: profile.role,
    permissions,
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    jti: crypto.randomUUID(),
    iat: issuedAt,
    exp: issuedAt + TOKEN_TTL_MS,
  }

  try {
    const token = await signToken(payload, secret)
    return json(200, { ok: true, url: destination.toString(), token })
  } catch {
    return json(500, { ok: false, reason: 'No se pudo preparar el acceso al módulo' })
  }
})
