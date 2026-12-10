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

