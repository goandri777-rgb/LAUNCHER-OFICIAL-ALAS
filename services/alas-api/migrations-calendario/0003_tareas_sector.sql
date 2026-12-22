-- Calendario de tareas: sector dentro del almacén Fábrica
-- (Depósito · Fábrica · Metalúrgica · Reclamos · Trabajo nocturno). NULL = sin sector.
ALTER TABLE tareas ADD COLUMN sector TEXT;
