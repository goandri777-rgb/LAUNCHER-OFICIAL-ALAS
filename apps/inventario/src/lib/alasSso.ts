import type { Role } from '@/types';
import { appPathname } from '@/lib/basePath';

/**
 * Sesión del launcher ALAS.
 *
 * La verifica alas-client.js (cargado por index.html desde alas-api): toma el
 * ?alas_token=, lo valida contra el servidor, lo renueva y, si vence, se lo
 * pide al launcher. Acá solo se lee el resultado con window.Alas.user().
 */
export interface AlasSsoPayload {
  userId: string;
  name: string;
  email?: string;
  role: string;
  permissions: string[];
  iat?: number;
  exp: number;
}

export type SessionSource = 'launcher' | 'demo';

const SESSION_KEY = 'alas.sso.session';
const CURRENT_USER_KEY = 'alas.current_user';
const LEGACY_USER_KEY = 'acuse.currentUser';
const DEFAULT_LAUNCHER_URL = 'https://launcher-oficial-alas.vercel.app';

export const MODULE_KEY = import.meta.env.VITE_ALAS_MODULE_KEY ?? 'inventario';
export const LAUNCHER_URL = import.meta.env.VITE_LAUNCHER_URL ?? DEFAULT_LAUNCHER_URL;

/**
 * Launcher al que se vuelve: el que abrió el módulo según alas-client.js
 * (padre del iframe o el último usado; ver data-launcher en index.html) y,
 * si alas-client.js no cargó, VITE_LAUNCHER_URL o el launcher nuevo.
 */
export function launcherUrl(): string {
  const fromClient = typeof window !== 'undefined' ? window.Alas?.launcherUrl?.() : '';
  return fromClient || LAUNCHER_URL;
}

function currentModuleKey(): string {
  if (typeof window === 'undefined') return MODULE_KEY;
  // Sin la subcarpeta: en /modulos/inventario/acuses lo que cuenta es /acuses.
  const ruta = appPathname();
  if (ruta.startsWith('/acuses')) return 'acuses';
  if (ruta.startsWith('/calendario')) return 'calendario';
  if (ruta.startsWith('/inventario')) return 'inventario';
  return MODULE_KEY;
}

export function requireAlasSso(): boolean {
  const configured = import.meta.env.VITE_REQUIRE_ALAS_SSO;
  if (configured === 'true') return true;
  if (configured === 'false') return false;
  return import.meta.env.PROD;
}

function asString(value: unknown): string {
  return String(value ?? '').trim();
}

function normalizePayload(value: unknown): AlasSsoPayload | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const userId = asString(raw.userId);
  const name = asString(raw.name || raw.email);
  const role = asString(raw.role || 'operador');
  const exp = Number(raw.exp || 0);
  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.map((item) => asString(item)).filter(Boolean)
    : [];

  if (!userId || !name || !Number.isFinite(exp) || Date.now() > exp) return null;

  return {
    userId,
    name,
    email: asString(raw.email) || undefined,
    role,
    permissions,
    iat: Number.isFinite(Number(raw.iat)) ? Number(raw.iat) : undefined,
    exp,
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function saveAlasSession(payload: AlasSsoPayload): void {
  const storage = safeStorage();
  if (!storage) return;
  // alas-client.js ya guarda alas.sso.session y alas.current_user; acá se suma
  // la clave vieja que todavía leen las vistas de Acuses.
  storage.setItem(CURRENT_USER_KEY, JSON.stringify({ name: payload.name, role: payload.role }));
  storage.setItem(LEGACY_USER_KEY, payload.name);
}

export function clearAlasSession(): void {
  const storage = safeStorage();
  if (!storage) return;

  storage.removeItem(SESSION_KEY);
  storage.removeItem(CURRENT_USER_KEY);
  storage.removeItem(LEGACY_USER_KEY);
}

/** Espera a alas-client.js y devuelve el usuario del token (o null). */
export async function resolveAlasSession(): Promise<AlasSsoPayload | null> {
  const alas = typeof window !== 'undefined' ? window.Alas : undefined;
  if (!alas) return null;
  const ok = await alas.ready;
  if (!ok) return null;
  const payload = normalizePayload(alas.user());
  if (payload) saveAlasSession(payload);
  return payload;
}

const UNIFIED_KEYS = ['inventario', 'calendario', 'acuses'];

export function hasModulePermission(payload: AlasSsoPayload, moduleKey = currentModuleKey()): boolean {
  const role = asString(payload.role).toLowerCase();
  // Los roles exclusivos ya fueron autorizados por el Launcher para su único
  // módulo. Las rutas internas los redirigen si intentan abrir otra sección.
  if (role === 'calendario' || role === 'acuses') return true;
  if (payload.permissions.includes(moduleKey)) return true;
  // App unificada: entrando por la raíz alcanza con tener habilitado cualquiera
  // de los botones del launcher que hoy abren estos apartados.
  return moduleKey === MODULE_KEY && UNIFIED_KEYS.some((k) => payload.permissions.includes(k));
}

export function buildLauncherUrl(): string {
  const next = `${window.location.pathname}${window.location.search}`;
  const url = new URL(launcherUrl(), window.location.origin);
  if (next && next !== '/') url.searchParams.set('next', next);
  return url.toString();
}

export function goToLauncher(): void {
  window.location.assign(buildLauncherUrl());
}

/** Cierra la sesión del módulo (token incluido) y vuelve al launcher. */
export function logoutAlas(): void {
  clearAlasSession();
  if (window.Alas) window.Alas.logout();
  else goToLauncher();
}

// Mismo criterio que appRole() en services/alas-api/src/data/modules/calendario-rpc.js:
// el servidor recalcula el rol interno con esta tabla (no confía en el cliente).
export function mapSsoRole(value: unknown): Role {
  const role = asString(value).toLowerCase();
  if (role === 'admin' || role === 'administrador') return 'ADMIN';
  if (role === 'calendario') return 'CALENDARIO';
  if (role === 'acuses') return 'ACUSES';
  if (role === 'supervisor' || role === 'jefe_logistica') return 'SUPERVISOR_RECEPCION';
  if (role === 'compras') return 'COMPRAS';
  if (role === 'auditor' || role === 'invitado') return 'AUDITOR';
  return 'OPERADOR_RECEPCION';
}
