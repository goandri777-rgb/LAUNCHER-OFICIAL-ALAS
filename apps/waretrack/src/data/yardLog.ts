/* Registro de camiones: se guarda aparte del DEMO y de los datos reales, en este navegador. Las pestañas de la misma PC
 * se enteran solas de los cambios (una para registrar, otra con el mapa en una pantalla). */
import { create } from 'zustand';
import type { Visit } from '../domain/types';
import { readVisits } from '../domain/visits';
import { ROUTES_ON, useStore } from './store';

const KEY = 'waretrack-alas:camiones', MAX = 5000;
interface Saved { live: boolean; visits: Visit[] }
const read = (): Saved => { try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return { live: d?.live === true && ROUTES_ON.includes('camiones'), /* sección quitada: lo guardado no se borra ni se usa */ visits: readVisits(d?.visits) }; } catch { return { live: false, visits: [] }; } };
interface State extends Saved { /** sube con cada cambio: el mapa ignora versiones viejas */ rev: number; act: (fn: (l: Visit[]) => Visit[], ok?: string) => boolean; setLive: (on: boolean) => void }
export const useYardLog = create<State>((set, get) => {
  const save = (d: Saved) => { localStorage.setItem(KEY, JSON.stringify(d)); set({ ...d, rev: get().rev + 1 }); };
  return { ...read(), rev: 1,
    act(fn, ok) {
      const say = useStore.getState().notify;
      // se parte de lo guardado, no de la memoria: otra pestaña pudo registrar algo recién
      let next: Saved; try { const cur = read(); const l = fn(cur.visits); next = { live: cur.live || (!cur.visits.length && l.length > 0), visits: l.slice(0, MAX) }; } catch (e) { say((e as Error).message, 'err'); return false; }
      try { save(next); } catch (e) { console.error('No se pudo guardar', e); say('No se pudo guardar en este navegador: el camión no quedó registrado', 'err'); return false; }
      if (ok) say(ok); return true;
    },
    setLive(on) { try { save({ ...read(), live: on }); } catch { useStore.getState().notify('No se pudo guardar el cambio en este navegador', 'err'); } },
  };
});
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) useYardLog.setState(s => ({ ...read(), rev: s.rev + 1 })); });
