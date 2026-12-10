import { useSyncExternalStore } from 'react';

/** Vista de inicio guardada por el usuario con el botón "Guardar vista", una por alcance (vista general o cada depósito).
 *  Es una preferencia de este navegador (localStorage), no un dato del negocio. aw/ah = área libre al guardar: en otra
 *  pantalla se escala el zoom para que se vea lo mismo. */
export interface CamView { t: [number, number, number]; dir: [number, number, number]; zoom: number; aw: number; ah: number }

const KEY = 'waretrack-alas:camara';
const read = (): Record<string, CamView> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
let views = read();
const subs = new Set<() => void>();
const write = (v: Record<string, CamView>) => { views = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* sin espacio: queda en memoria */ } subs.forEach(f => f()); };

export const saveCamView = (scope: string, v: CamView) => write({ ...views, [scope]: v });
export const forgetCamView = (scope: string) => { const next = { ...views }; delete next[scope]; write(next); };
export const useCamViews = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => views);

/** Deriva en reposo (cámara cinematográfica, 10 dic 2026): tras IDLE_S sin tocar nada la vista general gira muy lento
 *  de ida y vuelta (±DRIFT_A rad, período DRIFT_T s). Solo si la escena ya se dibuja sola (simulación en marcha). */
export const IDLE_S = 9, DRIFT_A = 0.05, DRIFT_T = 46;
export const driftAt = (t: number) => (t <= 0 ? 0 : DRIFT_A * Math.sin((2 * Math.PI * t) / DRIFT_T) * Math.min(1, t / 6)); // entra suave
/** Arco del vuelo: cuánto se aleja la cámara a mitad de camino según lo lejos que va (en vistas: recorrido / ancho visible). */
export const arcOf = (travel: number, view: number) => Math.min(0.38, Math.max(0, (travel / Math.max(1, view) - 0.6) * 0.22));
