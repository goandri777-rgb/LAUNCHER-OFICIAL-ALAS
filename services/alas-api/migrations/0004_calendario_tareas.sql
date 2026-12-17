-- El botón "calendario" del launcher ahora abre solo el Calendario de tareas
-- de los depósitos (Acuses, Incidencias e Inventario quedan en "inventario").
-- Solo se renombra si conserva el nombre original (no pisa uno puesto a mano).
UPDATE modules SET name = 'Calendario de tareas'
 WHERE key = 'calendario' AND name = 'Calendario · Incidencias · Acuses';
