// Hash de contraseñas (PBKDF2-SHA256) y firma HMAC de tokens, solo con WebCrypto.

const enc = new TextEncoder()
const dec = new TextDecoder()

// Cloudflare Workers admite como máximo 100 000 iteraciones de PBKDF2.
export const PBKDF2_ITERATIONS = 100_000

export function toBase64Url(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function fromBase64Url(value) {
  let s = String(value).replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  const bin = atob(s)
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return new Uint8Array(bits)
}

// Formato: pbkdf2_sha256$<iteraciones>$<salt b64url>$<hash b64url>
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false
  const iterations = Number(parts[1])
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > PBKDF2_ITERATIONS) return false
  const hash = await pbkdf2(password, fromBase64Url(parts[2]), iterations)
  return timingSafeEqual(hash, fromBase64Url(parts[3]))
}

// Hash con sal falsa para igualar tiempos cuando el usuario no existe.
export const DUMMY_HASH = 'pbkdf2_sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

async function hmacKey(secret, usage) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}

// Token compacto "<payload b64url>.<firma b64url>". Es el mismo formato que
// emitía la Edge Function issue-sso-token, así los módulos no cambian su lógica.
export async function signToken(payload, secret) {
  const body = toBase64Url(enc.encode(JSON.stringify(payload)))
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(sig))}`
}

export async function verifyTokenSignature(token, secret) {
  if (typeof token !== 'string' || token.length > 8192) return null
  const dot = token.lastIndexOf('.')
  if (dot < 1) return null
  const body = token.slice(0, dot)
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), fromBase64Url(token.slice(dot + 1)), enc.encode(body))
    if (!ok) return null
    return JSON.parse(dec.decode(fromBase64Url(body)))
  } catch {
    return null
  }
}

export function assertSecret(name, value) {
  if (!value || enc.encode(value).length < 32) {
    throw new Error(`Falta el secreto ${name} (mínimo 32 bytes). Configuralo con: wrangler secret put ${name}`)
  }
}
