/* Modelo de datos de WARETRACK ALAS.
 * Refleja el esquema de supabase/migrations/001_schema.sql (mismos nombres de entidades).
 * Todas las fechas son ISO (YYYY-MM-DD o ISO completo para timestamps). */

export type WarehouseId = 'CEN' | 'LSB';
export const WAREHOUSE_IDS: WarehouseId[] = ['CEN', 'LSB'];
export type Scope = 'ALL' | WarehouseId;

export interface ZoneLayout {
  id: string;
  warehouseId: WarehouseId;
  name: string;
  kind: 'rack' | 'piso' | 'muelle' | 'patio';
  /** Posición y tamaño en metros "de escena" (configurables, NO son medidas reales). */
  x: number; z: number; w: number; d: number;
  racks: number; positions: number; levels: number;
}

export interface WarehouseLayout {
  building: { w: number; d: number; h: number };
  docks: number;
  /** Ancho que ocupan los muelles sobre la fachada (sin dato: 84 % del ancho). Con un galpón más ancho que su fila de
   *  muelles, a los costados del frente queda lugar para pallets dentro del patio. */
  dockSpan?: number;
  /** Showroom pegado al edificio de este lado (1 derecha / -1 izquierda, coordenadas del predio). */
  showroom?: 1 | -1;
  /** Piso del depósito a nivel de andén (a la altura de la caja del camión): el edificio va sobre una base de hormigón. */
  dockLevel?: boolean;
  yard: { w: number; d: number };
  /** Posición del edificio dentro de la vista general ALAS */
  overview: { x: number; z: number };
  /** Estilo del galpón en el mapa 3D (según las fotos): moderno = todo blanco; clásico = zócalo de ladrillo,
   *  faja azul. Sin dato: Central moderno, Luque-Sanber clásico. */
  style?: 'moderno' | 'clasico';
}

/** Plano del predio para el mapa 3D (Configuración → Plano). Medidas de ESCENA, no reales.
 *  La calle principal corre en horizontal; los depósitos se apoyan de un lado o del otro, con el portón hacia ella. */
export type PlanSide = 'arriba' | 'abajo';
export interface PlanSite {
  /** centro del edificio sobre el eje de la calle principal */ x: number;
  /** de qué lado de la calle principal está (visto en el plano, de arriba) */ side: PlanSide;
  /** tanque de agua en la esquina delantera izquierda / derecha del predio (mirando desde la calle) */ tower: 'izq' | 'der' | null;
  /** Girado 90°: id de la calle transversal a la que da el portón. Sin dato = calle principal (usa x y side). */ street?: string;
  /** Sobre la transversal: centro del edificio medido desde el eje de la calle principal (negativo = tramo de arriba). */ at?: number;
  /** Sobre la transversal: a la izquierda o a la derecha de ella (visto en el plano). */ cside?: 'izq' | 'der';
  /** Posición del portón a lo largo del frente (x local: + derecha, − izquierda, mirando desde la calle). Tiene prioridad sobre gate. */ gateX?: number;
  /** Portón a la izquierda del frente (mirando el depósito desde su calle). Sin dato = a la derecha, como siempre. */ gate?: 'izq';
  /** En la punta del tramo (el de arriba si at < 0, el de abajo si at > 0): el portón mira de frente a la calle que llega. */ head?: boolean;
}
/** Elementos fijos del predio (no son depósitos): edificio corporativo, fábrica, muralla de ladrillo visto.
 *  La muralla se abre sola con un portón donde la cruza una calle. Medidas de escena. */
export type PropKind = 'corporativo' | 'fabrica' | 'muralla' | 'pasto' | 'tanque' | 'bobinas' | 'camiones';
export interface PlanProp {
  id: string; kind: PropKind; /** centro */ x: number; z: number;
  /** largo (a lo largo de x, o de z si va girado) y fondo; la muralla usa solo el largo */ w: number; d: number;
  /** girado 90° */ rot90?: boolean;
  /** frente hacia el lado opuesto (180° más); lo usa el almacén de fábrica para mirar a su calle */ flip?: boolean;
  /** muralla: terminación gris (revoque) en vez de ladrillo visto */ finish?: 'gris';
  /** muralla: portón a medida donde la cruza una calle. gateW = ancho de la abertura; gateDx = cuánto se corre del eje de la
   *  calle; gateH = alto de la hoja. Sin gateW va automático (cubre cualquier giro de un camión en el cruce). */ gateW?: number; gateDx?: number; gateH?: number;
  /** almacén de fábrica: altura del piso de la fábrica 2 (galpón en la subida) sobre la calle, en metros (sin dato: 5) */ level?: number;
}
export interface PlanCross {
  id: string; /** eje de la calle */ x: number; /** largo hacia arriba y hacia abajo de la calle principal (0 = no sigue) */ up: number; down: number;
  /** rotonda en el cruce con la calle principal */ round?: boolean;
}
export interface SitePlan {
  /** extremos de la calle principal: por ahí entran y salen los camiones del mapa; lanes 4 = avenida con cantero central */
  road: { from: number; to: number; lanes?: 2 | 4 };
  cross: PlanCross[];
  sites: Record<string, PlanSite>;
  /** edificios y muralla del predio (decorado: no los usan los camiones) */
  props?: PlanProp[];
  /** faroles de calle puestos a mano (10 dic 2026). Sin dato: van solos en cada esquina y punta de calle. El brazo mira
   *  solo a la calle más cercana. */
  lamps?: PlanLamp[];
}
export interface PlanLamp { id: string; /** base del poste */ x: number; z: number }

export interface Warehouse { id: WarehouseId; name: string; short: string; address: string; layout: WarehouseLayout }

export interface Location { id: string; warehouseId: WarehouseId; zoneId: string; code: string; rack: number; position: number; level: number }

export interface Category { id: string; name: string }

export interface Product {
  id: string; code: string; description: string; categoryId: string | null; uom: string;
  /** Precio de venta de referencia (opcional). Nunca se usa como costo. */
  price: number | null;
  /** Stock de seguridad en unidades (opcional; si falta se usa días de seguridad × demanda). */
  safetyStock: number | null;
  /** Días objetivo de cobertura propios del producto (opcional). */
  targetDays: number | null;
}

export interface CostEntry { productId: string; warehouseId: WarehouseId; date: string; qty: number; cost: number; source: string }

export interface Balance {
  id: string; warehouseId: WarehouseId; productId: string;
  /** null = pendiente de ubicación */
  locationId: string | null;
  qty: number; reserved: number; blocked: number;
}

export interface Snapshot { date: string; warehouseId: WarehouseId; productId: string; qty: number }

export type MovementType = 'importacion' | 'ajuste' | 'traslado_salida' | 'traslado_entrada' | 'diferencia' | 'averia' | 'reubicacion';
export interface Movement { id: string; date: string; type: MovementType; warehouseId: WarehouseId; productId: string; qty: number; ref: string; user: string; note?: string }

export interface ImportRecord {
  id: string; kind: 'inventario' | 'ventas'; date: string; fileName: string; user: string;
  mode: string; rows: number; applied: number; skipped: number; warnings: number; note: string;
}

export interface SalesDoc {
  id: string; number: string; date: string; warehouseId: WarehouseId | null;
  kind: 'venta' | 'devolucion'; status: 'valida' | 'anulada'; importId: string;
}
export interface SalesItem {
  docId: string; productId: string | null; code: string; qty: number;
  unitPrice: number; discount: number; net: number;
  /** Costo de venta total de la línea (si el archivo lo trae). */
  cost: number | null;
}

export type TransferStatus = 'pendiente' | 'preparacion' | 'listo' | 'despachado' | 'transito' | 'recepcion' | 'recibido' | 'finalizado' | 'diferencias' | 'cancelado';
export interface TransferItem { productId: string; qty: number; received: number | null; damaged: number | null }
export interface Transfer {
  id: string; number: string; origin: WarehouseId; dest: WarehouseId; date: string; status: TransferStatus;
  items: TransferItem[]; responsible: string; truckId: string | null; driver: string; notes: string;
  history: { status: TransferStatus; date: string; user: string; note?: string }[];
}

export type WorkStatus = 'pendiente' | 'asignado' | 'proceso' | 'finalizado' | 'cancelado';
export type Priority = 'baja' | 'media' | 'alta' | 'urgente';
export interface WorkOrder {
  id: string; number: string; date: string; warehouseId: WarehouseId; category: string; description: string;
  zoneId: string | null; responsibleId: string | null; assignedIds: string[]; priority: Priority;
  start: string | null; end: string | null; status: WorkStatus; notes: string;
}

export interface Employee { id: string; name: string; role: string; warehouseId: WarehouseId; team: string; status: 'activo' | 'licencia' | 'inactivo' }
export interface Truck { id: string; plate: string; carrier: string; driver: string; status: 'disponible' | 'en_muelle' | 'en_ruta' | 'mantenimiento'; warehouseId: WarehouseId; dock: number | null; operation: string }
/** Visita de un camión al patio, registrada a mano: llegó, en muelle, salió (horas ISO). */
export interface Visit { id: string; plate: string; carrier: string; wh: WarehouseId; op: 'carga' | 'descarga'; dock: number | null; arrived: string; docked: string | null; left: string | null }
export interface Forklift { id: string; code: string; responsibleId: string | null; status: 'operativo' | 'en_uso' | 'mantenimiento'; warehouseId: WarehouseId; zoneId: string | null; activity: string }

export type Role = 'admin' | 'gerencia' | 'encargado' | 'operador';
export interface User { id: string; name: string; role: Role; warehouses: WarehouseId[] }

export interface AuditLog { id: string; date: string; user: string; action: string; entity: string; detail: string }
export interface Notification { id: string; date: string; text: string; read: boolean }

export interface Thresholds {
  /** cobertura ≤ este valor → stock crítico */
  criticalDays: number;
  /** cobertura ≤ este valor → alta rotación */
  highDays: number;
  /** cobertura ≤ este valor → rotación normal (por encima, baja rotación) */
  normalDays: number;
  /** días objetivo de cobertura para el stock objetivo */
  targetDays: number;
  /** días de demanda usados como stock de seguridad cuando el producto no tiene uno propio */
  safetyDays: number;
  /** días mínimos de historial de ventas para poder clasificar */
  minHistoryDays: number;
}

export interface Settings extends Thresholds {
  currency: string;
  valuation: 'promedio' | 'ultimo';
  /** días por mes usados para el promedio mensual (30,4375 = 365,25 / 12) */
  monthDays: number;
  categoryOverrides: Record<string, Partial<Thresholds>>;
}

export interface Dataset {
  mode: 'demo' | 'real';
  updatedAt: string;
  warehouses: Warehouse[];
  zones: ZoneLayout[];
  locations: Location[];
  categories: Category[];
  products: Product[];
  costs: CostEntry[];
  balances: Balance[];
  snapshots: Snapshot[];
  movements: Movement[];
  imports: ImportRecord[];
  salesDocs: SalesDoc[];
  salesItems: SalesItem[];
  transfers: Transfer[];
  works: WorkOrder[];
  employees: Employee[];
  trucks: Truck[];
  forklifts: Forklift[];
  users: User[];
  currentUserId: string;
  audit: AuditLog[];
  notifications: Notification[];
  settings: Settings;
  /** Plano del predio (opcional: sin dato se usa la ubicación estándar). */
  plan?: SitePlan;
  /** Solo para el mapa, nunca se guarda acá: camiones registrados de verdad. Con esto los muelles dejan de simular. */
  visits?: Visit[]; /** versión de `visits` */ yardRev?: number;
}

export const WORK_CATEGORIES = [
  'Recepción de mercadería', 'Control de mercadería', 'Reposición', 'Traslado', 'Ordenamiento',
  'Arreglo y mantenimiento', 'Limpieza', 'Carga de basura', 'Retiro de basura', 'Preparación de pedidos',
  'Carga de camiones', 'Descarga de camiones', 'Otros trabajos',
];

export const TRANSFER_STATUS: Record<TransferStatus, string> = {
  pendiente: 'Pendiente', preparacion: 'En preparación', listo: 'Listo para despacho', despachado: 'Despachado',
  transito: 'En tránsito', recepcion: 'En recepción', recibido: 'Recibido', finalizado: 'Finalizado',
  diferencias: 'Con diferencias', cancelado: 'Cancelado',
};
export const WORK_STATUS: Record<WorkStatus, string> = { pendiente: 'Pendiente', asignado: 'Asignado', proceso: 'En proceso', finalizado: 'Finalizado', cancelado: 'Cancelado' };
export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador ALAS', gerencia: 'Gerencia de Logística', encargado: 'Encargado de depósito', operador: 'Operador' };
