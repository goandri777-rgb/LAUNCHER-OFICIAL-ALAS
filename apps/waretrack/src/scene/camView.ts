import { useSyncExternalStore } from 'react';
import type { Scope } from '../domain/types';

/* Con qué vista abre el mapa. De mayor a menor prioridad:
 *  1. la que cada uno guardó para sí en Ajustes → Vista de inicio → "Usar esta vista solo para mí" (este navegador), una por alcance;
 *  2. la vista de todos: la fija un administrador en Ajustes → Vista de inicio (sale del servidor, ver data/predio.ts);
 *  3. la de fábrica: patio, isométrica o frontal. */

/** Una por alcance (vista general o cada depósito). aw/ah = área libre al guardar: en otra pantalla se escala el zoom para
 *  que se vea lo mismo. fov = lente en grados (sin dato, el de la vista de fábrica). v = 2: guardada desde el 24 dic 2026. */
export interface CamView { t: [number, number, number]; dir: [number, number, number]; zoom: number; aw: number; ah: number; fov?: number; v?: number }
/** De qué se puede fijar la vista: el mapa y la entrada a cada almacén. La Fábrica es un elemento del plano, no un depósito.
 *  La misma lista está en el servidor (services/alas-api/src/modules/waretrack.js). */
export const CAM_SCOPES = ['ALL', 'CEN', 'LSB', 'FAB'] as const;
export type CamScope = Scope | 'FAB';
export type CamViews = Partial<Record<string, CamView>>;

const KEY = 'waretrack-alas:camara';
const read = (): CamViews => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
let views = read();
const subs = new Set<() => void>(); const emit = () => subs.forEach(f => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const write = (v: CamViews) => { views = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* sin espacio: queda en memoria */ } emit(); };

/** Vista de fábrica: patio (23 dic 2026, imagen de referencia del usuario: cerca de los muelles, con camiones, montacargas y
 *  pallets en primer plano), isométrica (juego de estrategia, 23 dic 2026) o frontal (la que el usuario encuadró a mano el 9 dic). */
export type HomeView = 'patio' | 'iso' | 'frontal';
const VKEY = 'waretrack-alas:vista-2';
let homeView: HomeView = (() => { try { const v = localStorage.getItem(VKEY); return v === 'frontal' || v === 'iso' ? v : 'patio'; } catch { return 'patio'; } })();

/** La vista de todos y su versión. `picked` = versión con la que el usuario eligió otra vista con el botón: si un
 *  administrador guarda una nueva, se vuelve a abrir con la de todos. */
const PKEY = 'waretrack-alas:vista-elegida';
let shared: { views: CamViews; version: number } = { views: {}, version: 0 };
let picked = (() => { try { const v = localStorage.getItem(PKEY); return v === null ? -1 : +v; } catch { return -1; } })();
const pick = (n: number) => { picked = n; try { if (n < 0) localStorage.removeItem(PKEY); else localStorage.setItem(PKEY, String(n)); } catch { /* sin almacenamiento */ } };
export function setSharedViews(v: CamViews, version: number) { shared = { views: v, version }; emit(); }
const sharedAll = () => (shared.views.ALL && picked !== shared.version ? shared.views.ALL : undefined);

export function setHomeView(v: HomeView) { homeView = v; pick(shared.version); try { localStorage.setItem(VKEY, v); } catch { /* sin espacio */ } emit(); }
/** Vuelve a la vista de todos (después de haber recorrido las de fábrica con el botón). */
export function backToShared() { pick(-1); emit(); }
export const useHomeView = () => useSyncExternalStore(sub, () => homeView);
/** ¿El mapa está abriendo con la vista de todos? / ¿hay una? */
export const useOnShared = () => useSyncExternalStore(sub, () => !!sharedAll());
export const useHasShared = () => useSyncExternalStore(sub, () => !!shared.views.ALL);

export const saveCamView = (scope: string, v: CamView) => write({ ...views, [scope]: { ...v, v: 2 } });
export const forgetCamView = (scope: string) => { const next = { ...views }; delete next[scope]; write(next); };
export const useCamViews = () => useSyncExternalStore(sub, () => views);

/** Vista con la que abre un alcance, o undefined = la de fábrica. Una vista propia anterior al 24 dic 2026 no se aplica
 *  sobre la vista de patio (se guardó cuando el mapa abría de otra forma). */
export function startView(scope: string): CamView | undefined {
  const own = views[scope];
  if (own && (scope !== 'ALL' || own.v === 2 || homeView !== 'patio')) return own;
  return scope === 'ALL' ? sharedAll() : shared.views[scope];
}
export const useStartView = (scope: string) => useSyncExternalStore(sub, () => startView(scope));
