import { afterEach, describe, expect, it } from 'vitest';
import { terminadasAbajo, SIN_FILTROS, SIN_SECTOR, almacenBloqueado, codigoPermitido, sitiosPermitidos, soloPermitidos, cambiarEstado, createTarea, deleteTarea, isoLocal, limpiarDatos, updateTarea, validarTarea, type DatosTarea, demoTareas, diaSiguiente, filtrarTareas, listTareas, mesDe, moverMes, pasarAlDia, misAlmacenes, ordenar, semanaDe, sumarDias, versionTareas, type Tarea } from './tareas';

type Api = (path: string, options?: { method?: string; body?: any }) => Promise<{ status: number; ok: boolean; data: any }>;
const g = globalThis as any;
const conApi = (api: Api) => { g.window = { Alas: { api } }; };
afterEach(() => { delete g.window; });

describe('fechas', () => {
  it('la semana va de lunes a domingo', () => {
    expect(semanaDe('2026-12-23')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    expect(semanaDe('2026-12-27')[0]).toBe('2026-12-21');
    expect(semanaDe('2026-12-28')[0]).toBe('2026-12-28');
  });
  it('el mes entero, también febrero bisiesto, y pasar de mes cruzando el año', () => {
    const d = mesDe('2026-12-24'); expect([d.length, d[0], d[30]]).toEqual([31, '2026-12-01', '2026-12-31']);
    expect(mesDe('2028-02-10').length).toBe(29);
    expect([moverMes('2026-12', 1), moverMes('2026-01', -1)]).toEqual(['2027-01', '2025-12']);
  });
  it('no terminada: al día siguiente; si está atrasada, a mañana', () => {
    expect(diaSiguiente('2026-12-24', '2026-12-24')).toBe('2026-12-25');
    expect(diaSiguiente('2026-12-10', '2026-12-24')).toBe('2026-12-25');
    expect(diaSiguiente('2026-12-31', '2026-12-24')).toBe('2027-01-01');
  });
  it('suma días cruzando mes y año', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('orden', () => {
  it('día, después orden, después hora (sin hora al final)', () => {
    const t = (id: number, fecha: string, orden: number | null, hora: string | null) =>
      ({ id, titulo: String(id), descripcion: null, fecha, hora, responsable: null, deposito: 'Fábrica', estado: 'Pendiente', orden }) as Tarea;
    const r = ordenar([t(1, '2026-12-22', 2, '08:00'), t(2, '2026-12-21', null, null), t(3, '2026-12-21', null, '07:00'), t(4, '2026-12-22', 1, '18:00')]);
    expect(r.map(x => x.id)).toEqual([3, 2, 4, 1]);
  });
});

describe('sin plataforma: demostración', () => {
  it('tareas inventadas alrededor de hoy, filtradas por almacén; en Fábrica, siempre con sector', async () => {
    const todas = demoTareas(new Date(2026, 11, 23));
    expect(todas.every(t => t.fecha >= '2026-12-02' && t.fecha <= '2027-01-13' && t.id < 0)).toBe(true);
    expect(new Set(todas.map(t => t.id)).size).toBe(todas.length);
    expect(todas.every(t => (t.deposito === 'Fábrica') === !!t.sector)).toBe(true);
    for (const d of ['Depósito Central', 'Depósito Luque Sanber', 'Fábrica']) expect(todas.filter(t => t.deposito === d && t.fecha === '2026-12-23').length).toBeGreaterThan(2);
    const hoy = new Date();
    const sem = semanaDe(`${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`);
    const r = await listTareas(sem[0], sem[6], 'Fábrica');
    expect(r.origen).toBe('demo');
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every(t => t.deposito === 'Fábrica')).toBe(true);
    expect(await misAlmacenes()).toEqual(['Depósito Central', 'Depósito Luque Sanber', 'Fábrica']);
    expect(await versionTareas()).toBeNull();
  });
});

describe('con la plataforma', () => {
  it('pide solo lectura de tareas del Calendario, con fechas y almacén', async () => {
    const calls: { path: string; body: any }[] = [];
    conApi(async (path, o) => {
      calls.push({ path, body: o?.body });
      return { status: 200, ok: true, data: { ok: true, data: [
        { id: 7, titulo: 'B', descripcion: ' ', fecha: '2026-12-22', hora: '09:00:00', responsable: '', deposito: 'Depósito Central', estado: 'raro', orden: null },
        { id: 8, titulo: 'A', descripcion: 'nota', fecha: '2026-12-21', hora: null, responsable: 'X', deposito: 'Depósito Central', estado: 'Hecho', orden: 0 },
        { id: 9, fecha: 'rota' },
      ] } };
    });
    const r = await listTareas('2026-12-21', '2026-12-27', 'Depósito Central');
    expect(calls[0].path).toBe('/data/calendario/tareas');
    expect(calls[0].body.op).toBe('select');
    expect(calls[0].body.filters).toEqual([
      { col: 'fecha', op: 'gte', value: '2026-12-21' },
      { col: 'fecha', op: 'lte', value: '2026-12-27' },
      { col: 'deposito', op: 'eq', value: 'Depósito Central' },
    ]);
    expect(r.origen).toBe('plataforma');
    expect(r.rows.map(t => t.id)).toEqual([8, 7]);
    expect(r.rows[1]).toMatchObject({ descripcion: null, hora: '09:00', responsable: null, estado: 'Pendiente' });
  });
  it('403 = sin permiso del Calendario (no es un error ni "sin tareas")', async () => {
    conApi(async () => ({ status: 403, ok: false, data: { ok: false, reason: 'No tenés permiso para este módulo' } }));
    const r = await listTareas('2026-12-21', '2026-12-27');
    expect(r).toMatchObject({ sinPermiso: true, error: null, rows: [] });
    expect(await misAlmacenes()).toEqual([]);
  });
  it('otro error se informa', async () => {
    conApi(async () => ({ status: 500, ok: false, data: { ok: false, reason: 'Falla' } }));
    expect((await listTareas('2026-12-21', '2026-12-27')).error).toBe('Falla');
    conApi(async () => { throw new Error('red'); });
    expect((await listTareas('2026-12-21', '2026-12-27')).error).toBe('Sin conexión con el servidor.');
  });
  it('almacenes habilitados y contador de cambios', async () => {
    conApi(async (path) => path.startsWith('/rpc/calendario/mis_almacenes')
      ? { status: 200, ok: true, data: { ok: true, data: { permitidos: ['Fábrica'], restringido: true } } }
      : { status: 200, ok: true, data: { ok: true, data: { version: 4 } } });
    expect(await misAlmacenes()).toEqual(['Fábrica']);
    expect(await versionTareas()).toBe(4);
  });
});

describe('filtros como en el Calendario', () => {
  const t = (id: number, x: Partial<Tarea>) => ({ id, titulo: 'T' + id, descripcion: null, fecha: '2026-12-21', hora: null, responsable: null, deposito: 'Fábrica', estado: 'Pendiente', ...x }) as Tarea;
  const rows = [t(1, { titulo: 'Recepción', responsable: 'Ana', sector: 'Metalúrgica' }), t(2, { estado: 'Hecho', responsable: 'Beto', descripcion: 'revisar camión' }), t(3, { estado: 'En curso', sector: null })];
  it('búsqueda sin tildes en título, responsable y anotación', () => {
    expect(filtrarTareas(rows, { ...SIN_FILTROS, q: 'recepcion' }).map(x => x.id)).toEqual([1]);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, q: 'CAMION' }).map(x => x.id)).toEqual([2]);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, q: 'beto' }).map(x => x.id)).toEqual([2]);
  });
  it('estado, responsable y sector (con "sin sector")', () => {
    expect(filtrarTareas(rows, { ...SIN_FILTROS, estado: 'Hecho' }).map(x => x.id)).toEqual([2]);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, estado: 'Hecho' }, true).length).toBe(3);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, responsable: 'Ana' }).map(x => x.id)).toEqual([1]);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, sector: 'Metalúrgica' }).map(x => x.id)).toEqual([1]);
    expect(filtrarTareas(rows, { ...SIN_FILTROS, sector: SIN_SECTOR }).map(x => x.id)).toEqual([2, 3]);
  });
});

describe('almacenes bloqueados en el mapa', () => {
  it('con solo Fábrica: entra a Fábrica y no a los demás ni a "otros almacenes"', () => {
    const a = ['Fábrica'];
    expect(almacenBloqueado(a, 'FAB')).toBe(false);
    expect(almacenBloqueado(a, 'CEN')).toBe(true);
    expect(almacenBloqueado(a, 'LSB')).toBe(true);
    expect(almacenBloqueado(a, 'OTROS')).toBe(true);
  });
  it('sin restricción, sin saberlo todavía o sin Calendario de tareas: entra a todos', () => {
    for (const a of [['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'], null, []]) {
      expect(['CEN', 'LSB', 'FAB', 'OTROS'].some(s => almacenBloqueado(a, s as 'CEN'))).toBe(false);
    }
  });
});

describe('escribir tareas (sección Calendario)', () => {
  const base: DatosTarea = { titulo: 'DESCARGA', descripcion: null, fecha: '2026-12-23', hora: null, responsable: null, deposito: 'Depósito Central', sector: null, estado: 'Pendiente' };
  it('valida como el formulario del Calendario', () => {
    expect(validarTarea(base)).toBeNull();
    expect(validarTarea({ ...base, titulo: ' ' })).toMatch(/tipo/);
    expect(validarTarea({ ...base, titulo: 'OTROS' })).toMatch(/OTROS/);
    expect(validarTarea({ ...base, titulo: 'otros', descripcion: 'Mover estantería' })).toBeNull();
    expect(validarTarea({ ...base, fecha: '' })).toMatch(/fecha/);
    expect(validarTarea({ ...base, deposito: 'Fábrica' })).toMatch(/sector/);
    expect(validarTarea({ ...base, deposito: 'Fábrica', sector: 'Metalúrgica' })).toBeNull();
  });
  it('limpia espacios y deja el sector solo en Fábrica', () => {
    expect(limpiarDatos({ ...base, titulo: ' ARREGLO ', descripcion: '  ', responsable: ' Responsable A ', sector: 'Depósito' }))
      .toEqual({ ...base, titulo: 'ARREGLO', descripcion: null, responsable: 'Responsable A', sector: null });
  });
  it('sin plataforma cambia solo la lista de demostración', async () => {
    const hoy = isoLocal(new Date());
    const c = await createTarea({ ...base, fecha: hoy, responsable: 'Responsable Z' });
    expect(c.ok).toBe(true);
    const t = c.ok ? c.tarea! : null!;
    expect(t.id).toBeLessThan(0);
    expect((await listTareas(hoy, hoy, 'Depósito Central')).rows.some(x => x.id === t.id)).toBe(true);
    expect((await cambiarEstado(t, 'Hecho')).ok).toBe(true);
    expect(demoTareas().find(x => x.id === t.id)?.estado).toBe('Hecho');
    expect((await deleteTarea(t)).ok).toBe(true);
    expect(demoTareas().some(x => x.id === t.id)).toBe(false);
    expect((await deleteTarea(t)).ok).toBe(false);
  });
  it('con plataforma manda insert, update y delete por id, sin usuario (lo pone el servidor)', async () => {
    const calls: any[] = [];
    const fila = { id: 7, titulo: 'DESCARGA', fecha: '2026-12-23', deposito: 'Depósito Central', estado: 'Pendiente', orden: 3, hora: '08:00' };
    conApi(async (path, o) => { calls.push({ path, body: o?.body }); return { status: 200, ok: true, data: { ok: true, data: o?.body.op === 'delete' ? [{ id: 7 }] : [fila] } }; });
    const c = await createTarea({ ...base, usuario: 'Otro' } as DatosTarea);
    expect(c.ok && c.tarea?.id).toBe(7);
    expect(calls[0].path).toBe('/data/calendario/tareas');
    expect(calls[0].body).toMatchObject({ op: 'insert', returning: true });
    expect(calls[0].body.values).not.toHaveProperty('usuario');
    const antes: Tarea = { ...fila, descripcion: null, responsable: null, estado: 'Pendiente' } as Tarea;
    await updateTarea(antes, { ...base, hora: '08:00' });
    expect(calls[1].body).toMatchObject({ op: 'update', filters: [{ col: 'id', op: 'eq', value: 7 }] });
    expect(calls[1].body.values).not.toHaveProperty('orden');
    expect(calls[1].body.values.hora).toBe('08:00');
    await updateTarea(antes, { ...base, fecha: '2026-12-24' });
    expect(calls[2].body.values.orden).toBeNull();
    await cambiarEstado(antes, 'Hecho');
    expect(calls[3].body.values).toEqual({ estado: 'Hecho' });
    expect((await deleteTarea(antes)).ok).toBe(true);
    expect(calls[4].body).toMatchObject({ op: 'delete', filters: [{ col: 'id', op: 'eq', value: 7 }] });
    await pasarAlDia(antes, '2026-12-24');
    expect(calls[5].body).toMatchObject({ op: 'update', filters: [{ col: 'id', op: 'eq', value: 7 }] });
    expect(calls[5].body.values).toEqual({ fecha: '2026-12-24', estado: 'Pendiente', orden: null });
  });
  it('errores: permiso, tarea que ya no está y sin conexión', async () => {
    const t = { id: 9, titulo: 'DESCARGA', fecha: '2026-12-23', deposito: 'Depósito Central', estado: 'Pendiente' } as Tarea;
    conApi(async () => ({ status: 403, ok: false, data: { ok: false, reason: 'No tenés habilitado «Fábrica»' } }));
    expect(await createTarea({ ...base, deposito: 'Fábrica', sector: 'Notas' })).toEqual({ ok: false, error: 'No tenés habilitado «Fábrica»' });
    conApi(async () => ({ status: 200, ok: true, data: { ok: true, data: [] } }));
    const r = await cambiarEstado(t, 'Hecho');
    expect(r.ok).toBe(false); expect(!r.ok && r.error).toMatch(/ya no está/);
    conApi(async () => { throw new Error('red'); });
    expect(await deleteTarea(t)).toEqual({ ok: false, error: 'Sin conexión con el servidor.' });
    expect((await createTarea({ ...base, titulo: '' })).ok).toBe(false);
  });
});

describe('Stock y Reportes por almacén habilitado', () => {
  it('sin restricción no filtra; con restricción, solo esos almacenes y nunca "otros"', () => {
    expect(sitiosPermitidos(null)).toBeNull();
    expect(sitiosPermitidos([])).toBeNull();
    expect(sitiosPermitidos(['Depósito Central', 'Depósito Luque Sanber', 'Fábrica'])).toBeNull();
    expect(sitiosPermitidos(['Fábrica'])).toEqual(['FAB']);
    expect(sitiosPermitidos(['Fábrica', 'Depósito Central'])).toEqual(['CEN', 'FAB']);
    expect(codigoPermitido('LDAL', null)).toBe(true);
    expect(codigoPermitido('LDFA', ['FAB'])).toBe(true);
    expect(codigoPermitido('LDAL', ['FAB'])).toBe(false);
    expect(codigoPermitido('LF01', ['FAB'])).toBe(false);
  });
  it('filtra las filas de una planilla sin tocar el resto', () => {
    const snap = { fileName: 'x.xlsx', rows: [{ c: 'LDAL' }, { c: 'LDFA' }, { c: 'LF01' }] };
    expect(soloPermitidos(snap, null, r => r.c)).toBe(snap);
    expect(soloPermitidos<typeof snap>(null, ['FAB'], r => r.c)).toBeNull();
    expect(soloPermitidos(snap, ['FAB'], r => r.c)).toEqual({ fileName: 'x.xlsx', rows: [{ c: 'LDFA' }] });
    expect(snap.rows).toHaveLength(3);
  });
});

describe('lista del día', () => {
  it('las terminadas van al final y el resto conserva su orden', () => {
    const base = demoTareas(new Date(2026, 11, 24))[0]; const l = (['Hecho', 'Pendiente', 'Hecho', 'En curso'] as const).map((estado, i) => ({ ...base, id: i + 1, estado }));
    expect(terminadasAbajo(l).map(x => x.id)).toEqual([2, 4, 1, 3]); expect(l.map(x => x.id)).toEqual([1, 2, 3, 4]);
  });
});
