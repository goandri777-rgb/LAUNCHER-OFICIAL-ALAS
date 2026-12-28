/* Exportar e importar el plano del predio (23 dic 2026, integración al launcher). El plano se guarda en el navegador
 * por dirección web: lo armado en el HTML suelto o en localhost no aparece solo en el dominio de los módulos. Con un
 * archivo JSON se lleva de un lado al otro.
 *  - El archivo lleva una marca de formato y la versión; también se acepta el plano solo (sin la envoltura).
 *  - Al importar se revisa cada campo y se arma un plano nuevo con solo los campos conocidos: lo que sobra se descarta
 *    y lo que no tiene la forma esperada se rechaza con un mensaje que dice qué y dónde.
 *  - Esto revisa la FORMA. Si el plano tiene sentido en el predio (superposiciones, portones) lo dice planIssues al
 *    cargarlo en el editor, igual que con un plano dibujado a mano. */
import { CAM_SCOPES, type CamView, type CamViews } from '../scene/camView';
import type { PlanCross, PlanLamp, PlanProp, PlanSite, PropKind, SitePlan } from '../domain/types';

export const PLAN_FORMAT = 'waretrack-plano';
export const PLAN_VERSION = 1;
/** Un plano real pesa unos pocos KB; más de esto no es un plano. */
export const PLAN_MAX_BYTES = 512 * 1024;

const PROP_KINDS: PropKind[] = ['corporativo', 'fabrica', 'muralla', 'pasto', 'tanque', 'bobinas', 'camiones'];
const LIMIT = 100000; // medidas de escena: fuera de esto es un dato roto

/** Además del plano: con qué vista de cámara y qué luz abre el mapa. */
export type Light = 'auto' | 'dia' | 'atardecer' | 'noche';
export interface PlanExtras { views: CamViews; light: Light }
export type PlanRead = { ok: true; plan: SitePlan; extras?: PlanExtras } | { ok: false; error: string };

/** Texto del archivo a descargar. */
export function planToFile(plan: SitePlan, now = new Date(), extras?: PlanExtras): string {
  return JSON.stringify({ formato: PLAN_FORMAT, version: PLAN_VERSION, exportado: now.toISOString(), plano: plan, ...(extras ? { vistas: extras.views, luz: extras.light } : {}) }, null, 2);
}

const LIGHTS: Light[] = ['auto', 'dia', 'atardecer', 'noche'];
/** Una vista de cámara con números sanos, o null. */
export function readView(v: unknown): CamView | null {
  if (!isObj(v)) return null; const n = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LIMIT; const v3 = (x: unknown): x is [number, number, number] => Array.isArray(x) && x.length === 3 && x.every(n);
  if (!v3(v.t) || !v3(v.dir) || Math.hypot(...v.dir) < 1e-6 || v.dir[1] <= 0 || !n(v.zoom) || v.zoom <= 0 || !n(v.aw) || v.aw <= 0 || !n(v.ah) || v.ah <= 0) return null;
  return { t: v.t, dir: v.dir, zoom: v.zoom, aw: v.aw, ah: v.ah, ...(n(v.fov) && v.fov >= 10 && v.fov <= 60 ? { fov: v.fov } : {}) };
}
/** Vistas y luz leídas de un archivo o del servidor: lo que no sirve se descarta (queda la vista de fábrica). */
export function readExtras(views: unknown, light: unknown): PlanExtras {
  const out: CamViews = {}; if (isObj(views)) for (const k of CAM_SCOPES) { const v = readView(views[k]); if (v) out[k] = v; }
  return { views: out, light: LIGHTS.includes(light as Light) ? (light as Light) : 'auto' };
}

/** Nombre sugerido para el archivo: waretrack-plano-AAAA-MM-DD.json */
export function planFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `waretrack-plano-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

class Bad extends Error {}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, where: string, min = -LIMIT, max = LIMIT): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Bad(`${where}: tiene que ser un número${min === 0 ? ' positivo' : ''}.`);
  return v;
};
const optNum = (v: unknown, where: string, min?: number) => (v === undefined ? undefined : num(v, where, min));
const str = (v: unknown, where: string): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > 60) throw new Bad(`${where}: falta el identificador.`);
  return v;
};
const oneOf = <T extends string>(v: unknown, ok: readonly T[], where: string): T => {
  if (!ok.includes(v as T)) throw new Bad(`${where}: tiene que ser ${ok.map(x => `"${x}"`).join(' o ')}.`);
  return v as T;
};
const optBool = (v: unknown, where: string) => {
  if (v === undefined) return undefined;
  if (typeof v !== 'boolean') throw new Bad(`${where}: tiene que ser sí o no (true / false).`);
  return v;
};
const arr = (v: unknown, where: string, max: number): unknown[] => {
  if (!Array.isArray(v)) throw new Bad(`${where}: tiene que ser una lista.`);
  if (v.length > max) throw new Bad(`${where}: tiene demasiados elementos (${v.length}).`);
  return v;
};
/** Copia solo los campos con valor (sin "undefined" sueltos en el plano guardado). */
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function readSite(v: unknown, name: string): PlanSite {
  const w = `Depósito ${name}`;
  if (!isObj(v)) throw new Bad(`${w}: no tiene la forma de una ubicación.`);
  return clean<PlanSite>({
    x: num(v.x, `${w} · posición`),
    side: oneOf(v.side, ['arriba', 'abajo'] as const, `${w} · lado de la calle`),
    tower: v.tower === null || v.tower === undefined ? null : oneOf(v.tower, ['izq', 'der'] as const, `${w} · tanque`),
    street: v.street === undefined ? undefined : str(v.street, `${w} · calle`),
    at: optNum(v.at, `${w} · posición sobre la transversal`),
    cside: v.cside === undefined ? undefined : oneOf(v.cside, ['izq', 'der'] as const, `${w} · lado de la transversal`),
    gateX: optNum(v.gateX, `${w} · portón`),
    gate: v.gate === undefined ? undefined : oneOf(v.gate, ['izq'] as const, `${w} · portón`),
    head: optBool(v.head, `${w} · en la punta`),
  });
}

function readCross(v: unknown, i: number): PlanCross {
  const w = `Calle transversal ${i + 1}`;
  if (!isObj(v)) throw new Bad(`${w}: no tiene la forma de una calle.`);
  return clean<PlanCross>({ id: str(v.id, w), x: num(v.x, `${w} · posición`), up: num(v.up, `${w} · largo hacia arriba`, 0), down: num(v.down, `${w} · largo hacia abajo`, 0), round: optBool(v.round, `${w} · rotonda`) });
}

function readProp(v: unknown, i: number): PlanProp {
  const w = `Elemento ${i + 1}`;
  if (!isObj(v)) throw new Bad(`${w}: no tiene la forma de un elemento del predio.`);
  return clean<PlanProp>({
    id: str(v.id, w), kind: oneOf(v.kind, PROP_KINDS, `${w} · tipo`),
    x: num(v.x, `${w} · posición`), z: num(v.z, `${w} · posición`), w: num(v.w, `${w} · largo`, 0), d: num(v.d, `${w} · fondo`, 0),
    rot90: optBool(v.rot90, `${w} · girado`), flip: optBool(v.flip, `${w} · dado vuelta`),
    finish: v.finish === undefined ? undefined : oneOf(v.finish, ['gris'] as const, `${w} · terminación`),
    gateW: optNum(v.gateW, `${w} · ancho del portón`), gateDx: optNum(v.gateDx, `${w} · posición del portón`), gateH: optNum(v.gateH, `${w} · alto del portón`),
    level: optNum(v.level, `${w} · altura`),
  });
}

function readLamp(v: unknown, i: number): PlanLamp {
  const w = `Farol ${i + 1}`;
  if (!isObj(v)) throw new Bad(`${w}: no tiene la forma de un farol.`);
  return { id: str(v.id, w), x: num(v.x, `${w} · posición`), z: num(v.z, `${w} · posición`) };
}

/** Lee el texto de un archivo de plano. `warehouses` = ids de los depósitos del mapa (CEN, LSB): tienen que estar todos. */
export function planFromFile(text: string, warehouses: { id: string; name: string }[]): PlanRead {
  if (text.length > PLAN_MAX_BYTES) return { ok: false, error: 'El archivo es demasiado grande para ser un plano del predio.' };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'El archivo no es un JSON válido. Elegí un archivo exportado desde «Exportar plano».' }; }
  try {
    let extras: PlanExtras | undefined;
    if (isObj(raw) && 'formato' in raw) {
      if (raw.formato !== PLAN_FORMAT) throw new Bad('El archivo no es un plano de Waretrack.');
      if (typeof raw.version !== 'number' || raw.version > PLAN_VERSION) throw new Bad('El plano es de una versión más nueva de Waretrack: actualizá esta página y probá de nuevo.');
      if ('vistas' in raw || 'luz' in raw) extras = readExtras(raw.vistas, raw.luz);
      raw = raw.plano;
    }
    if (!isObj(raw)) throw new Bad('El archivo no tiene un plano adentro.');
    const road = raw.road;
    if (!isObj(road)) throw new Bad('Falta la calle principal.');
    const from = num(road.from, 'Calle principal · extremo izquierdo'), to = num(road.to, 'Calle principal · extremo derecho');
    if (to <= from) throw new Bad('Calle principal: el extremo derecho tiene que quedar a la derecha del izquierdo.');
    const lanes = road.lanes === undefined ? undefined : (oneOf(String(road.lanes), ['2', '4'] as const, 'Calle principal · carriles') === '4' ? 4 : 2);
    const cross = arr(raw.cross, 'Calles transversales', 40).map(readCross);
    const ids = new Set<string>(); for (const c of cross) { if (ids.has(c.id)) throw new Bad(`Hay dos calles transversales con el mismo identificador (${c.id}).`); ids.add(c.id); }
    if (!isObj(raw.sites)) throw new Bad('Faltan las ubicaciones de los depósitos.');
    const rs = raw.sites as Record<string, unknown>;
    const sites: Record<string, PlanSite> = {};
    for (const W of warehouses) {
      if (!(W.id in rs)) throw new Bad(`Falta la ubicación de ${W.name}.`);
      const s = readSite(rs[W.id], W.name);
      if (s.street && !ids.has(s.street)) throw new Bad(`${W.name} da a una calle transversal que no está en el plano.`);
      sites[W.id] = s;
    }
    const plan: SitePlan = { road: clean({ from, to, lanes }), cross, sites };
    if (raw.props !== undefined) plan.props = arr(raw.props, 'Elementos del predio', 200).map(readProp);
    if (raw.lamps !== undefined) plan.lamps = arr(raw.lamps, 'Faroles', 300).map(readLamp);
    return extras ? { ok: true, plan, extras } : { ok: true, plan };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}
