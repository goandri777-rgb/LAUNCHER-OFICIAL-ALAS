import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const TOKEN_ISSUER = 'alas-launcher'
const TOKEN_AUDIENCE = 'alas-modules'
const MAX_TOKEN_TTL_MS = 60 * 60 * 1000
const CLOCK_SKEW_MS = 30 * 1000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function fromBase64url(value: string): string {
  let padded = value.replace(/-/g, '+').replace(/_/g, '/')
  while (padded.length % 4) padded += '='
  return atob(padded)
}

async function currentAccess(userId: string, adminClient: ReturnType<typeof createClient>) {
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('username,full_name,role,is_active,is_blocked')
    .eq('id', userId)
    .maybeSingle()

  if (profileError || !profile || profile.is_active !== true || profile.is_blocked === true) return null

  const { data: modules, error: modulesError } = await adminClient
    .from('modules')
    .select('id,key,is_active,is_blocked,sort_order')
    .order('sort_order')

  if (modulesError || !Array.isArray(modules)) return null

  const usableModules = modules.filter((module: {
    key: string
    is_active: boolean
    is_blocked: boolean
  }) => module.is_active && !module.is_blocked && !['acuses', 'recepcion'].includes(module.key))

  let permissions: string[]
  if (profile.role === 'calendario' || profile.role === 'acuses') {
    permissions = usableModules
      .filter((module: { key: string }) => module.key === 'calendario')
      .map((module: { key: string }) => module.key)
  } else if (profile.role === 'proveedor-bg') {
    // Personal de la empresa BG: solo Control de Estibadores BG.
    permissions = usableModules
      .filter((module: { key: string }) => module.key === 'estibadores-bg')
      .map((module: { key: string }) => module.key)
  } else {
    const { data: grants, error: grantsError } = await adminClient
      .from('permissions')
      .select('module_id')
      .eq('user_id', userId)

    if (grantsError || !Array.isArray(grants)) return null
    const grantedIds = new Set(grants.map((grant: { module_id: string }) => grant.module_id))
    permissions = usableModules
      .filter((module: { id: string }) => grantedIds.has(module.id))
      .map((module: { key: string }) => module.key)
  }

  return {
    name: profile.full_name || profile.username || 'Usuario',
    role: profile.role,
    permissions,
  }
}

async function verifyToken(
  token: string,
  secret: string,
  adminClient: ReturnType<typeof createClient>,
): Promise<Record<string, unknown> | null> {
  if (!token || token.length > 32768 || !secret) return null

  const dot = token.lastIndexOf('.')
  if (dot < 1) return null

  const payloadBase64 = token.slice(0, dot)
  const signatureBase64 = token.slice(dot + 1)

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    const signatureBytes = Uint8Array.from(
      fromBase64url(signatureBase64),
      (character) => character.charCodeAt(0),
    )
    const signatureIsValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      new TextEncoder().encode(payloadBase64),
    )
    if (!signatureIsValid) return null

    const payloadBytes = Uint8Array.from(
      fromBase64url(payloadBase64),
      (character) => character.charCodeAt(0),
    )
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as Record<string, unknown>
    const now = Date.now()
    const issuedAt = Number(payload.iat)
    const expiresAt = Number(payload.exp)
    const userId = String(payload.userId ?? '')

    if (
      payload.iss !== TOKEN_ISSUER
      || payload.aud !== TOKEN_AUDIENCE
      || !userId
      || !Number.isFinite(issuedAt)
      || !Number.isFinite(expiresAt)
      || issuedAt > now + CLOCK_SKEW_MS
      || expiresAt <= now
      || expiresAt - issuedAt > MAX_TOKEN_TTL_MS
    ) {
      return null
    }

    const access = await currentAccess(userId, adminClient)
    if (!access) return null

    // Roles y permisos se leen de nuevo desde la base. Una cuenta bloqueada o
    // un permiso revocado dejan de autorizarse aunque el token aún no venza.
    return {
      userId,
      name: access.name,
      email: String(payload.email ?? ''),
      role: access.role,
      permissions: access.permissions,
      iss: TOKEN_ISSUER,
      aud: TOKEN_AUDIENCE,
      jti: String(payload.jti ?? ''),
      iat: issuedAt,
      exp: expiresAt,
    }
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { valid: false })

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const secret = Deno.env.get('SSO_SECRET') ?? ''
  if (
    !supabaseUrl
    || !serviceRoleKey
    || new TextEncoder().encode(secret).length < 32
  ) {
    return json(503, { valid: false })
  }

  try {
    const body = await req.json()
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const payload = await verifyToken(String(body?.token ?? ''), secret, adminClient)
    return payload ? json(200, { valid: true, payload }) : json(200, { valid: false })
  } catch {
    return json(400, { valid: false })
  }
})
