import { describe, expect, it } from 'vitest';
import { resumir } from './tareasResumen';
import { resumenTxt } from '../scene/tag';
import type { Tarea } from './tareas';

const t = (id: number, fecha: string, estado: Tarea['estado'], extra: Partial<Tarea> = {}): Tarea =>
  ({ id, titulo: 'REPOSICIÓN', descripcion: null, fecha, hora: null, responsable: null, deposito: 'Depósito Central', estado, ...extra });

describe('resumen de tareas para el cartel del mapa', () => {
  const HOY = '2026-12-24';
  const rows = [
    t(1, HOY, 'Hecho'), t(2, HOY, 'Pendiente', { hora: '15:00', titulo: 'DESCARGA' }), t(3, HOY, 'Pendiente', { hora: '09:30', titulo: 'ARREGLO' }),
    t(4, HOY, 'En curso', { titulo: 'CARGA DE BASURA' }), t(5, '2026-12-20', 'Pendiente'), t(6, '2026-12-22', 'En curso'), t(7, '2026-12-22', 'Hecho'),
    t(8, '2026-12-26', 'Pendiente'), t(9, HOY, 'Pendiente', { deposito: 'Fábrica' }),
  ];
  it('cuenta las de hoy por estado y las anteriores sin terminar como atrasadas; ignora otros almacenes y días futuros', () => {
    const r = resumir(rows, 'Depósito Central', HOY);
    expect(r).toMatchObject({ hoy: 4, hechas: 1, enCurso: 1, pendientes: 2, atrasadas: 2 });
  });
  it('la próxima es la que está en curso; si no hay, la pendiente más temprana', () => {
    expect(resumir(rows, 'Depósito Central', HOY).proxima).toEqual({ titulo: 'CARGA DE BASURA', hora: null });
    const sinCurso = rows.filter(x => x.id !== 4);
    expect(resumir(sinCurso, 'Depósito Central', HOY).proxima).toEqual({ titulo: 'ARREGLO', hora: '09:30' });
  });
  it('sin tareas: todo en cero y sin próxima', () => {
    expect(resumir([], 'Fábrica', HOY)).toEqual({ hoy: 0, hechas: 0, enCurso: 0, pendientes: 0, atrasadas: 0, proxima: null });
  });
  it('texto para lectores de pantalla', () => {
    expect(resumenTxt(resumir(rows, 'Depósito Central', HOY))).toBe('4 tareas hoy, 1 hecha, 2 atrasadas');
    expect(resumenTxt(resumir([], 'Fábrica', HOY))).toBe('sin tareas hoy');
  });
});
