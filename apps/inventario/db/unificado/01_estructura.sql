-- ============================================================================
--  ALAS · APP UNIFICADA (Inventario + Incidencias de Recepción + Acuses + Calendario)
--  PASO 1 de 2 — ESTRUCTURA. Correr en el proyecto Supabase de INVENTARIO
--  (ref ztzmhkjvfoutoprtttha) → SQL Editor → Run. Una sola vez.
--
--  · NO toca las tablas de Inventario (mercaderias, usos_internos, uso_items,
--    uso_auditoria, casos_ceco, ceco_dic, inventarios, inventario_items):
--    los nombres no se repiten y la seguridad se aplica tabla por tabla.
--  · Sin datos de ejemplo: los datos reales llegan en el PASO 2 (migración).
--  · Generado desde los archivos sueltos de db/ (mismo orden en que se
--    instalaron en el proyecto anterior fdcumrdbnrjpbfbrxqiw).
-- ============================================================================


-- ############################################################################
-- ## 01 · Incidencias · esquema, roles, permisos y RPC
-- ############################################################################

-- ============================================================================
--  INCIDENCIAS DE RECEPCIÓN — Esquema Supabase / PostgreSQL
--  Correr UNA vez en: Supabase → SQL Editor (proyecto dedicado de Incidencias).
--  Modelo: SSO del Launcher + anon key en el cliente; TODA escritura pasa por
--  RPCs SECURITY DEFINER que validan permisos (jamás la clave de servicio en el front).
--  Idempotente donde es posible (IF NOT EXISTS / CREATE OR REPLACE).
-- ============================================================================

create extension if not exists "pgcrypto";  -- gen_random_uuid()

-- ============================================================================
-- 1. LOOKUPS
-- ============================================================================

-- Motivos de incidencia (extensible sin migración: basta insertar filas)
create table if not exists incident_reasons (
  code   text primary key,
  label  text not null,
  color  text,
  active boolean not null default true,
  sort   int not null default 100
);

insert into incident_reasons (code, label, color, sort) values
  ('SOBRANTE',                 'Sobrante',                 '#2563eb', 1),
  ('FALTANTE',                 'Faltante',                 '#dc2626', 2),
  ('AVERIADO',                 'Averiado',                 '#ea580c', 3),
  ('PRODUCTO_INCORRECTO',      'Producto incorrecto',      null, 10),
  ('EMBALAJE_DANADO',          'Embalaje dañado',          null, 11),
  ('LOTE_INCORRECTO',          'Lote incorrecto',          null, 12),
  ('VENCIMIENTO',              'Vencimiento',              null, 13),
  ('DOCUMENTACION_INCORRECTA', 'Documentación incorrecta', null, 14),
  ('DIFERENCIA_PRECIO',        'Diferencia de precio',     null, 15),
  ('ERROR_PROVEEDOR',          'Error de proveedor',       null, 16),
  ('MERCADERIA_RECHAZADA',     'Mercadería rechazada',     null, 17),
  ('SIN_FACTURA',              'Sin factura',              null, 18),
  ('OTRO',                     'Otro',                     null, 99)
on conflict (code) do nothing;

-- Estados válidos (ligados al workflow; los cambios se validan en RPC)
create table if not exists incident_statuses (
  code  text primary key,
  label text not null,
  sort  int not null default 100
);
insert into incident_statuses (code, label, sort) values
  ('BORRADOR','Borrador',1), ('PENDIENTE','Pendiente',2), ('EN_REVISION','En revisión',3),
  ('VERIFICADO','Verificado',4), ('EN_RESOLUCION','En resolución',5), ('TERMINADO','Terminado',6),
  ('RECHAZADO','Rechazado',7), ('ANULADO','Anulado',8), ('BLOQUEADO','Bloqueado',9)
on conflict (code) do nothing;

-- ============================================================================
-- 2. RBAC
-- ============================================================================
create table if not exists roles (
  code  text primary key,
  label text not null
);
insert into roles (code, label) values
  ('ADMIN','Administrador'),
  ('JEFE_LOGISTICA','Jefe de Logística'),
  ('SUPERVISOR_RECEPCION','Supervisor de Recepción'),
  ('OPERADOR_RECEPCION','Operador de Recepción'),
  ('COMPRAS','Compras'),
  ('AUDITOR','Auditor'),
  ('CALENDARIO','Calendario tareas'),
  ('ACUSES','Acuses')
on conflict (code) do nothing;

create table if not exists permissions (
  code text primary key
);
insert into permissions (code) values
  ('incident.create'),('incident.read'),('incident.update'),('incident.delete'),
  ('incident.verify'),('incident.resolve'),('incident.close'),('incident.reopen'),
  ('incident.assign'),('incident.comment'),('evidence.upload'),('evidence.delete'),
  ('report.view'),('report.export'),('audit.view'),('configuration.manage')
on conflict (code) do nothing;

create table if not exists role_permissions (
  role_code       text not null references roles(code) on delete cascade,
  permission_code text not null references permissions(code) on delete cascade,
  primary key (role_code, permission_code)
);

-- Matriz de permisos (espejo de src/config/constants.ts)
insert into role_permissions (role_code, permission_code)
select 'ADMIN', code from permissions
on conflict do nothing;

insert into role_permissions (role_code, permission_code) values
  ('JEFE_LOGISTICA','incident.read'),('JEFE_LOGISTICA','incident.update'),
  ('JEFE_LOGISTICA','incident.verify'),('JEFE_LOGISTICA','incident.resolve'),
  ('JEFE_LOGISTICA','incident.close'),('JEFE_LOGISTICA','incident.reopen'),
  ('JEFE_LOGISTICA','incident.assign'),('JEFE_LOGISTICA','incident.comment'),
  ('JEFE_LOGISTICA','evidence.upload'),('JEFE_LOGISTICA','report.view'),
  ('JEFE_LOGISTICA','report.export'),('JEFE_LOGISTICA','audit.view'),

  ('SUPERVISOR_RECEPCION','incident.create'),('SUPERVISOR_RECEPCION','incident.read'),
  ('SUPERVISOR_RECEPCION','incident.update'),('SUPERVISOR_RECEPCION','incident.verify'),
  ('SUPERVISOR_RECEPCION','incident.assign'),('SUPERVISOR_RECEPCION','incident.comment'),
  ('SUPERVISOR_RECEPCION','evidence.upload'),('SUPERVISOR_RECEPCION','report.view'),

  ('OPERADOR_RECEPCION','incident.create'),('OPERADOR_RECEPCION','incident.read'),
  ('OPERADOR_RECEPCION','incident.comment'),('OPERADOR_RECEPCION','evidence.upload'),

  ('COMPRAS','incident.read'),('COMPRAS','incident.comment'),('COMPRAS','report.view'),

  ('AUDITOR','incident.read'),('AUDITOR','report.view'),
  ('AUDITOR','report.export'),('AUDITOR','audit.view')
on conflict do nothing;

-- ============================================================================
-- 3. USUARIOS + CATÁLOGOS
-- ============================================================================
create table if not exists users (
  id         uuid primary key default gen_random_uuid(),
  auth_uid   uuid unique,                 -- mapeo opcional a Supabase Auth
  nombre     text not null,
  rol        text not null references roles(code),
  activo     boolean not null default true,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists suppliers (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  ruc        text,
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_suppliers_nombre on suppliers using gin (to_tsvector('spanish', nombre));

create table if not exists products (
  id          uuid primary key default gen_random_uuid(),
  codigo      text not null unique,
  descripcion text not null,
  ean         text,
  sku         text,
  um          text not null default 'UN',
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists idx_products_codigo on products (codigo);
create index if not exists idx_products_search on products using gin (to_tsvector('spanish', codigo || ' ' || descripcion));

create table if not exists warehouses (
  id     uuid primary key default gen_random_uuid(),
  nombre text not null,
  codigo text,
  activo boolean not null default true
);

-- ============================================================================
-- 4. INCIDENCIAS
-- ============================================================================
create table if not exists incidents (
  id              uuid primary key default gen_random_uuid(),
  incident_number text not null unique,                 -- INC-2026-000196
  document_number text,
  invoice_number  text,
  supplier_id     uuid references suppliers(id),
  warehouse_id    uuid references warehouses(id),
  reason          text not null references incident_reasons(code),
  status          text not null default 'PENDIENTE' references incident_statuses(code),
  priority        text not null default 'NORMAL' check (priority in ('BAJA','NORMAL','ALTA','CRITICA')),
  description     text check (char_length(description) <= 2000),
  created_by      uuid not null references users(id),
  assigned_to     uuid references users(id),
  emission_date   timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  verified_at     timestamptz,
  resolved_at     timestamptz,
  closed_at       timestamptz,
  -- soft delete (sección 32)
  deleted_at      timestamptz,
  deleted_by      uuid references users(id),
  delete_reason   text
);
create index if not exists idx_incidents_status   on incidents (status) where deleted_at is null;
create index if not exists idx_incidents_supplier on incidents (supplier_id);
create index if not exists idx_incidents_reason    on incidents (reason);
create index if not exists idx_incidents_created   on incidents (created_at desc);
create index if not exists idx_incidents_invoice   on incidents (invoice_number);
create index if not exists idx_incidents_assigned  on incidents (assigned_to);

create table if not exists incident_items (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references incidents(id) on delete cascade,
  product_id    uuid references products(id),
  codigo        text not null,
  descripcion   text not null,
  expected_qty  numeric not null default 0,
  received_qty  numeric not null default 0,
  affected_qty  numeric not null default 0,
  difference_qty numeric not null default 0,
  unit          text not null default 'UN',
  lot           text,
  observation   text,
  created_at    timestamptz not null default now()
);
create index if not exists idx_items_incident on incident_items (incident_id);
create index if not exists idx_items_product  on incident_items (product_id);

create table if not exists incident_status_history (
  id          uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  from_status text,
  to_status   text not null,
  user_id     uuid not null references users(id),
  comment     text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_history_incident on incident_status_history (incident_id, created_at);

create table if not exists incident_comments (
  id          uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  user_id     uuid not null references users(id),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_comments_incident on incident_comments (incident_id, created_at);

create table if not exists incident_evidences (
  id          uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  file_url    text not null,
  file_type   text not null,
  uploaded_by uuid not null references users(id),
  comment     text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_evidences_incident on incident_evidences (incident_id);

create table if not exists incident_assignments (
  id          uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  assigned_by uuid not null references users(id),
  assigned_to uuid not null references users(id),
  created_at  timestamptz not null default now()
);

create table if not exists incident_resolutions (
  id              uuid primary key default gen_random_uuid(),
  incident_id     uuid not null references incidents(id) on delete cascade,
  resolution_type text not null,
  observation     text,
  responsible     uuid references users(id),
  documentation   text,
  created_at      timestamptz not null default now()
);

create table if not exists notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  type        text not null,
  incident_id uuid references incidents(id) on delete cascade,
  title       text not null,
  body        text,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists idx_notifs_user on notifications (user_id, read, created_at desc);

-- ============================================================================
-- 5. AUDITORÍA (inmutable desde el front — sección 30)
-- ============================================================================
create table if not exists audit_logs (
  audit_id     uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  user_id      uuid references users(id),
  user_nombre  text,
  rol          text,
  action       text not null,
  module       text not null,
  incident_id  uuid,
  record       text,
  old_value    jsonb,
  new_value    jsonb,
  ip           text,
  user_agent   text,
  metadata     jsonb
);
create index if not exists idx_audit_incident on audit_logs (incident_id, created_at desc);
create index if not exists idx_audit_user     on audit_logs (user_id, created_at desc);
create index if not exists idx_audit_action   on audit_logs (action, created_at desc);

-- ============================================================================
-- 6. CORRELATIVO DE NÚMERO DE INCIDENCIA  (INC-AAAA-NNNNNN)
-- ============================================================================
create table if not exists incident_counters (
  year        int primary key,
  last_number int not null default 0
);

create or replace function next_incident_number(p_year int default null)
returns text
language plpgsql
as $$
declare
  v_year int := coalesce(p_year, extract(year from now())::int);
  v_num  int;
begin
  insert into incident_counters (year, last_number)
  values (v_year, 1)
  on conflict (year) do update set last_number = incident_counters.last_number + 1
  returning last_number into v_num;
  return 'INC-' || v_year || '-' || lpad(v_num::text, 6, '0');
end;
$$;

-- ============================================================================
-- 7. updated_at automático
-- ============================================================================
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end;
$$;

drop trigger if exists trg_incidents_updated on incidents;
create trigger trg_incidents_updated before update on incidents
  for each row execute function set_updated_at();

-- ============================================================================
-- 8. HELPERS DE PERMISOS
-- ============================================================================
create or replace function user_has_permission(p_user_id uuid, p_perm text)
returns boolean
language sql stable
as $$
  select exists (
    select 1
    from users u
    join role_permissions rp on rp.role_code = u.rol
    where u.id = p_user_id and u.activo and rp.permission_code = p_perm
  );
$$;

-- ============================================================================
-- 9. RPCs ATÓMICAS (sección 58) — validan permiso + escriben historial + auditoría
--    Todas SECURITY DEFINER: corren como owner y omiten RLS, pero validan
--    el permiso del actor explícitamente.
-- ============================================================================

-- Registra un evento de auditoría (uso interno de las RPCs)
create or replace function _audit(
  p_user uuid, p_action text, p_module text, p_incident uuid,
  p_record text, p_old jsonb, p_new jsonb, p_meta jsonb default null
) returns void language plpgsql as $$
declare v_nombre text; v_rol text;
begin
  select nombre, rol into v_nombre, v_rol from users where id = p_user;
  insert into audit_logs (user_id, user_nombre, rol, action, module, incident_id, record, old_value, new_value, metadata)
  values (p_user, v_nombre, v_rol, p_action, p_module, p_incident, p_record, p_old, p_new, p_meta);
end;
$$;

-- Crear incidencia (con ítems) — sección 8
create or replace function create_incident(p_actor uuid, p_payload jsonb)
returns incidents
language plpgsql security definer set search_path = public
as $$
declare
  v_inc incidents;
  v_num text;
  v_item jsonb;
  v_status text := coalesce(p_payload->>'status', 'PENDIENTE');
begin
  if not user_has_permission(p_actor, 'incident.create') then
    raise exception 'Sin permiso para crear incidencias' using errcode = '42501';
  end if;

  v_num := next_incident_number();

  insert into incidents (
    incident_number, document_number, invoice_number, supplier_id, warehouse_id,
    reason, status, priority, description, created_by, emission_date
  ) values (
    v_num,
    nullif(p_payload->>'document_number',''),
    nullif(p_payload->>'invoice_number',''),
    (p_payload->>'supplier_id')::uuid,
    (p_payload->>'warehouse_id')::uuid,
    p_payload->>'reason',
    v_status,
    coalesce(p_payload->>'priority','NORMAL'),
    nullif(p_payload->>'description',''),
    p_actor,
    coalesce((p_payload->>'emission_date')::timestamptz, now())
  ) returning * into v_inc;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload->'items','[]'::jsonb))
  loop
    insert into incident_items (
      incident_id, product_id, codigo, descripcion,
      expected_qty, received_qty, affected_qty, difference_qty, unit, lot, observation
    ) values (
      v_inc.id,
      nullif(v_item->>'product_id','')::uuid,
      v_item->>'codigo',
      v_item->>'descripcion',
      coalesce((v_item->>'expected_qty')::numeric,0),
      coalesce((v_item->>'received_qty')::numeric,0),
      coalesce((v_item->>'affected_qty')::numeric,0),
      coalesce((v_item->>'difference_qty')::numeric,0),
      coalesce(v_item->>'unit','UN'),
      nullif(v_item->>'lot',''),
      nullif(v_item->>'observation','')
    );
  end loop;

  insert into incident_status_history (incident_id, from_status, to_status, user_id, comment)
  values (v_inc.id, null, v_status, p_actor, 'Incidencia creada');

  perform _audit(p_actor, 'CREATE', 'incidents', v_inc.id, v_num, null, to_jsonb(v_inc));
  return v_inc;
end;
$$;

-- Cambiar estado genérico (valida transición + historial + auditoría)
create or replace function incident_change_status(
  p_actor uuid, p_incident uuid, p_to text, p_comment text default null,
  p_perm text default 'incident.update'
) returns incidents
language plpgsql security definer set search_path = public
as $$
declare v_inc incidents; v_from text;
begin
  if not user_has_permission(p_actor, p_perm) then
    raise exception 'Sin permiso (%) para esta acción', p_perm using errcode = '42501';
  end if;

  select * into v_inc from incidents where id = p_incident for update;
  if not found then raise exception 'Incidencia no encontrada'; end if;
  v_from := v_inc.status;

  update incidents set
    status = p_to,
    verified_at   = case when p_to = 'VERIFICADO'    then now() else verified_at end,
    resolved_at   = case when p_to = 'EN_RESOLUCION' and resolved_at is null then now() else resolved_at end,
    closed_at     = case when p_to = 'TERMINADO'     then now() else closed_at end
  where id = p_incident returning * into v_inc;

  insert into incident_status_history (incident_id, from_status, to_status, user_id, comment)
  values (p_incident, v_from, p_to, p_actor, p_comment);

  perform _audit(p_actor, 'STATUS_CHANGE', 'incidents', p_incident, v_inc.incident_number,
                 jsonb_build_object('status', v_from), jsonb_build_object('status', p_to),
                 jsonb_build_object('comment', p_comment));
  return v_inc;
end;
$$;

-- Wrappers de workflow con su permiso específico
create or replace function verify_incident(p_actor uuid, p_incident uuid, p_result text, p_comment text)
returns incidents language plpgsql security definer set search_path = public as $$
declare v_inc incidents;
begin
  v_inc := incident_change_status(p_actor, p_incident, 'VERIFICADO', p_comment, 'incident.verify');
  perform _audit(p_actor, 'VERIFY', 'incidents', p_incident, v_inc.incident_number, null,
                 jsonb_build_object('result', p_result, 'comment', p_comment));
  return v_inc;
end; $$;

create or replace function resolve_incident(p_actor uuid, p_incident uuid, p_type text, p_observation text)
returns incidents language plpgsql security definer set search_path = public as $$
declare v_inc incidents;
begin
  v_inc := incident_change_status(p_actor, p_incident, 'EN_RESOLUCION', p_observation, 'incident.resolve');
  insert into incident_resolutions (incident_id, resolution_type, observation, responsible)
  values (p_incident, p_type, p_observation, p_actor);
  return v_inc;
end; $$;

create or replace function close_incident(p_actor uuid, p_incident uuid, p_comment text)
returns incidents language plpgsql security definer set search_path = public as $$
begin
  return incident_change_status(p_actor, p_incident, 'TERMINADO', p_comment, 'incident.close');
end; $$;

create or replace function reopen_incident(p_actor uuid, p_incident uuid, p_comment text)
returns incidents language plpgsql security definer set search_path = public as $$
begin
  return incident_change_status(p_actor, p_incident, 'PENDIENTE', p_comment, 'incident.reopen');
end; $$;

-- Anular (soft delete — sección 32)
create or replace function anular_incident(p_actor uuid, p_incident uuid, p_reason text)
returns incidents language plpgsql security definer set search_path = public as $$
declare v_inc incidents; v_from text;
begin
  if not user_has_permission(p_actor, 'incident.delete') then
    raise exception 'Sin permiso para anular' using errcode = '42501';
  end if;
  select status into v_from from incidents where id = p_incident;
  update incidents set status='ANULADO', deleted_at=now(), deleted_by=p_actor, delete_reason=p_reason
  where id = p_incident returning * into v_inc;
  insert into incident_status_history (incident_id, from_status, to_status, user_id, comment)
  values (p_incident, v_from, 'ANULADO', p_actor, p_reason);
  perform _audit(p_actor, 'DELETE', 'incidents', p_incident, v_inc.incident_number, null,
                 jsonb_build_object('reason', p_reason));
  return v_inc;
end; $$;

-- Asignar
create or replace function assign_incident(p_actor uuid, p_incident uuid, p_assignee uuid)
returns incidents language plpgsql security definer set search_path = public as $$
declare v_inc incidents;
begin
  if not user_has_permission(p_actor, 'incident.assign') then
    raise exception 'Sin permiso para asignar' using errcode = '42501';
  end if;
  update incidents set assigned_to = p_assignee where id = p_incident returning * into v_inc;
  insert into incident_assignments (incident_id, assigned_by, assigned_to) values (p_incident, p_actor, p_assignee);
  perform _audit(p_actor, 'ASSIGN', 'incidents', p_incident, v_inc.incident_number, null,
                 jsonb_build_object('assigned_to', p_assignee));
  return v_inc;
end; $$;

-- Comentar
create or replace function add_comment(p_actor uuid, p_incident uuid, p_body text)
returns incident_comments language plpgsql security definer set search_path = public as $$
declare v_c incident_comments;
begin
  if not user_has_permission(p_actor, 'incident.comment') then
    raise exception 'Sin permiso para comentar' using errcode = '42501';
  end if;
  insert into incident_comments (incident_id, user_id, body) values (p_incident, p_actor, p_body)
  returning * into v_c;
  perform _audit(p_actor, 'COMMENT', 'incidents', p_incident, null, null, jsonb_build_object('body', p_body));
  return v_c;
end; $$;

-- ============================================================================
-- 10. RLS  — lectura para clientes; escritura SOLO vía RPC (SECURITY DEFINER)
--     No se crean policies de INSERT/UPDATE/DELETE => escritura directa negada.
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'incident_reasons','incident_statuses','roles','permissions','role_permissions',
    'users','suppliers','products','warehouses','incidents','incident_items',
    'incident_status_history','incident_comments','incident_evidences',
    'incident_assignments','incident_resolutions','notifications','audit_logs'
  ]
  loop
    execute format('alter table %I enable row level security;', t);
    execute format('drop policy if exists p_read_%1$s on %1$I;', t);
    execute format('create policy p_read_%1$s on %1$I for select using (true);', t);
  end loop;
end $$;

-- ============================================================================
--  FIN. Próximo: crear bucket de Storage "evidencias" (privado) para la Fase 8.
-- ============================================================================


-- ############################################################################
-- ## 02 · Incidencias · vista del tablero
-- ############################################################################

-- ============================================================================
--  ALAS · Incidencias de Recepción — vista del tablero
--
--  Ejecutar una vez en el SQL Editor de Supabase, después de db/schema.sql.
--  Es idempotente: se puede volver a correr sin romper nada.
--
--  QUÉ RESUELVE
--  ------------
--  El tablero muestra tarjetas con foto, proveedor, unidades afectadas y
--  cantidad de evidencias. Ninguno de esos cuatro datos se puede leer de la
--  tabla `incidents`:
--
--    · proveedor      → vive en `suppliers`
--    · unidades       → hay que SUMAR incident_items.affected_qty
--    · cantidad fotos → hay que CONTAR incident_evidences
--    · la miniatura   → es la primera evidencia de tipo imagen
--
--  Hasta ahora el front mostraba esos valores porque estaban escritos a mano
--  en el mock (src/lib/mockData.ts). Con datos reales salían vacíos: la tabla
--  los renderiza con `?? '—'`, así que la ausencia pasaba desapercibida.
--
--  Resolverlo desde el cliente significaría una consulta por tarjeta —o traer
--  todos los items y todas las evidencias de todas las incidencias para sumar
--  en JavaScript—. Acá se calcula una sola vez, del lado del servidor, donde
--  además hay índices.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  Índices de apoyo.
--
--  Los dos LATERAL de abajo se ejecutan una vez por incidencia listada. Sin
--  índice por incident_id, cada uno recorre la tabla entera: con 500
--  incidencias y 25 en pantalla son 50 escaneos completos por carga.
--
--  El de incident_items no existía (schema.sql sólo indexa incident y
--  product por separado); el de evidences sí, y por eso lleva IF NOT EXISTS.
-- ---------------------------------------------------------------------------
create index if not exists idx_items_incident_qty
  on incident_items (incident_id) include (affected_qty);

create index if not exists idx_evidences_incident_created
  on incident_evidences (incident_id, created_at);


-- ---------------------------------------------------------------------------
--  La vista.
--
--  security_invoker = true NO es opcional. Una vista de Postgres corre por
--  defecto con los permisos de quien la creó, no de quien la consulta: sin
--  esta opción se saltearía el RLS de incidents, suppliers y users, y el
--  tablero terminaría siendo una puerta trasera a filas que las políticas
--  no dejan leer directamente.
--
--  Hoy las políticas de schema.sql son `for select using (true)` —lectura
--  abierta— así que no cambia nada en la práctica. Importa el día que se
--  cierren, que es justo el día en que nadie se va a acordar de esta vista.
--  Requiere Postgres 15 o superior; Supabase ya está arriba de eso.
-- ---------------------------------------------------------------------------
drop view if exists incidents_board;

create view incidents_board
with (security_invoker = true)
as
select
  i.id,
  i.incident_number,
  i.document_number,
  i.invoice_number,
  i.supplier_id,
  i.warehouse_id,
  i.reason,
  i.status,
  i.priority,
  i.description,
  i.created_by,
  i.assigned_to,
  i.emission_date,
  i.created_at,
  i.updated_at,
  i.verified_at,
  i.resolved_at,
  i.closed_at,
  i.deleted_at,

  s.nombre  as supplier_nombre,
  ua.nombre as created_by_nombre,
  ub.nombre as assigned_to_nombre,

  -- Los agregados. coalesce porque una incidencia recién creada todavía no
  -- tiene items ni evidencias, y el front distingue "cero" de "no vino el
  -- dato": con null volveríamos al guión que hoy tapa el problema.
  coalesce(it.items_count, 0)     as items_count,
  coalesce(it.affected_units, 0)  as affected_units,
  coalesce(ev.evidences_count, 0) as evidences_count,

  -- La miniatura de la tarjeta: la PRIMERA foto, no la última. La primera es
  -- la que sacó quien recibió la mercadería, en el momento; las que se suman
  -- después suelen ser del reclamo o del remito. Para reconocer la incidencia
  -- de un vistazo sirve la del hecho.
  ev.first_photo_url

from incidents i
left join suppliers s on s.id = i.supplier_id
left join users    ua on ua.id = i.created_by
left join users    ub on ub.id = i.assigned_to

left join lateral (
  select count(*)::int                   as items_count,
         coalesce(sum(ii.affected_qty),0) as affected_units
    from incident_items ii
   where ii.incident_id = i.id
) it on true

left join lateral (
  select count(*)::int as evidences_count,
         (select e2.file_url
            from incident_evidences e2
           where e2.incident_id = i.id
             -- Sólo imágenes: una evidencia puede ser un PDF del remito, y
             -- un PDF como <img src> en la tarjeta es un recuadro roto.
             and e2.file_type like 'image/%'
           order by e2.created_at asc
           limit 1) as first_photo_url
    from incident_evidences e
   where e.incident_id = i.id
) ev on true

-- Las borradas no entran nunca. Que el filtro viva acá y no en cada consulta
-- es lo que evita que una pantalla nueva se olvide de ponerlo.
where i.deleted_at is null;


comment on view incidents_board is
  'Incidencias con proveedor, unidades afectadas, cantidad de evidencias y miniatura, para el tablero. Excluye borradas.';

-- El rol anon sólo lee. La escritura sigue pasando por las RPC de schema.sql,
-- que son las que validan permiso, registran historial y auditan.
grant select on incidents_board to anon, authenticated;


-- ---------------------------------------------------------------------------
--  Comprobación. Devuelve una fila por incidencia con todo lo que la tarjeta
--  necesita; si alguna columna viene en null que no debería, se ve acá.
-- ---------------------------------------------------------------------------
select incident_number,
       supplier_nombre,
       reason,
       status,
       affected_units,
       evidences_count,
       (first_photo_url is not null) as tiene_foto,
       created_at
  from incidents_board
 order by created_at desc
 limit 20;


-- ############################################################################
-- ## 03 · Incidencias · RPC de evidencias
-- ############################################################################

-- ============================================================================
--  FASE 8 — RPC de evidencias (SECURITY DEFINER)
--  La tabla incident_evidences tiene RLS sin policy de INSERT/DELETE:
--  la escritura pasa SOLO por estas funciones, que validan permiso + auditan.
--  Correr en Supabase → SQL Editor (después de schema.sql).
-- ============================================================================

create or replace function add_evidence(
  p_actor     uuid,
  p_incident  uuid,
  p_file_url  text,
  p_file_type text,
  p_comment   text default null
) returns incident_evidences
language plpgsql security definer set search_path = public as $$
declare v_e incident_evidences; v_num text;
begin
  if not user_has_permission(p_actor, 'evidence.upload') then
    raise exception 'Sin permiso para subir evidencias' using errcode = '42501';
  end if;
  select incident_number into v_num from incidents where id = p_incident;
  insert into incident_evidences (incident_id, file_url, file_type, uploaded_by, comment)
  values (p_incident, p_file_url, p_file_type, p_actor, p_comment)
  returning * into v_e;
  perform _audit(p_actor, 'UPLOAD', 'incidents', p_incident, v_num, null,
    jsonb_build_object('file_url', p_file_url, 'file_type', p_file_type));
  return v_e;
end; $$;

create or replace function delete_evidence(p_actor uuid, p_evidence uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_e incident_evidences; v_num text;
begin
  if not user_has_permission(p_actor, 'evidence.delete') then
    raise exception 'Sin permiso para eliminar evidencias' using errcode = '42501';
  end if;
  select * into v_e from incident_evidences where id = p_evidence;
  if not found then return; end if;
  select incident_number into v_num from incidents where id = v_e.incident_id;
  delete from incident_evidences where id = p_evidence;
  perform _audit(p_actor, 'DELETE', 'incidents', v_e.incident_id, v_num, to_jsonb(v_e), null);
end; $$;


-- ############################################################################
-- ## 04 · Incidencias · sincronización de usuarios del SSO
-- ############################################################################

-- ============================================================================
--  SINCRONIZACIÓN DE USUARIOS DESDE EL SSO DEL LAUNCHER (SECURITY DEFINER)
--  Correr en Supabase → SQL Editor (después de schema.sql).
--
--  ¿Por qué existe?
--  Todas las RPC de este módulo validan permisos con user_has_permission(p_actor),
--  que busca `select ... from users where id = p_actor`. El p_actor es el UUID
--  del usuario que llega en el token SSO del Launcher. Si ese UUID no está en la
--  tabla `users` local, TODA escritura falla con "Sin permiso" (42501).
--
--  ensure_user() aprovisiona (upsert) al usuario autenticado por el Launcher en la
--  tabla local usando su MISMO id, para que el módulo "lea los usuarios" desde la
--  fuente de verdad (el Launcher/SSO) igual que el resto de los módulos ALAS.
--
--  Modelo de confianza: mientras el front use la anon key, el id/nombre/rol vienen
--  de un token YA verificado server-side por la Edge Function verify-sso-token;
--  el cliente solo reenvía esos datos. Mismo modelo que el resto del módulo.
-- ============================================================================

create or replace function ensure_user(
  p_id     uuid,
  p_nombre text,
  p_rol    text default 'OPERADOR_RECEPCION'
) returns users
language plpgsql security definer set search_path = public as $$
declare
  v_user users;
  v_rol  text;
begin
  if p_id is null then
    raise exception 'ensure_user: id nulo' using errcode = '22004';
  end if;

  -- Normaliza/valida el rol contra el catálogo; si no existe, cae a operador.
  insert into roles (code, label) values
    ('CALENDARIO', 'Calendario tareas'),
    ('ACUSES', 'Acuses')
  on conflict (code) do nothing;

  select code into v_rol from roles where code = coalesce(p_rol, '');
  if v_rol is null then
    v_rol := 'OPERADOR_RECEPCION';
  end if;

  insert into users (id, auth_uid, nombre, rol, activo)
  values (p_id, p_id, coalesce(nullif(trim(p_nombre), ''), 'Usuario ALAS'), v_rol, true)
  on conflict (id) do update
    set nombre = excluded.nombre,
        rol    = excluded.rol,
        activo = true
  returning * into v_user;

  return v_user;
end; $$;

-- La anon key debe poder invocarla (mismo criterio que las demás RPC del módulo).
grant execute on function ensure_user(uuid, text, text) to anon, authenticated;


-- ############################################################################
-- ## 05 · Incidencias · bucket de Storage "evidencias"
-- ############################################################################

-- ============================================================================
--  FASE 8 — Bucket de Storage "evidencias"
--  Correr en Supabase → SQL Editor (o crear el bucket desde Storage → New bucket,
--  público, y luego correr solo las policies de abajo).
--
--  NOTA DE SEGURIDAD: mientras el front use la anon key (SSO aún no integrado),
--  el rol efectivo es "anon", así que estas policies permiten subir/leer/borrar
--  a cualquiera con la anon key — mismo modelo que el resto del módulo hasta
--  cablear Auth/SSO real. Los datos (fila + auditoría) siguen protegidos por RPC.
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('evidencias', 'evidencias', true)
on conflict (id) do nothing;

drop policy if exists evidencias_read on storage.objects;
create policy evidencias_read on storage.objects
  for select using (bucket_id = 'evidencias');

drop policy if exists evidencias_insert on storage.objects;
create policy evidencias_insert on storage.objects
  for insert with check (bucket_id = 'evidencias');

drop policy if exists evidencias_delete on storage.objects;
create policy evidencias_delete on storage.objects
  for delete using (bucket_id = 'evidencias');


-- ############################################################################
-- ## 06 · Roles exclusivos ACUSES y CALENDARIO
-- ############################################################################

-- ALAS - rol interno para usuarios que solo usan Gestión de Acuses.
-- Correr en el SQL Editor del proyecto Supabase de Incidencias/usuarios.

insert into roles (code, label)
values ('ACUSES', 'Acuses')
on conflict (code) do update set label = excluded.label;

delete from role_permissions
where role_code = 'ACUSES';

-- ALAS Calendario - rol interno para usuarios que solo usan Calendario tareas.
-- Correr en el SQL Editor del proyecto Supabase del modulo Calendario/Incidencias.

insert into roles (code, label)
values ('CALENDARIO', 'Calendario tareas')
on conflict (code) do update set label = excluded.label;

delete from role_permissions
where role_code = 'CALENDARIO';


-- ############################################################################
-- ## 07 · Acuses · esquema
-- ############################################################################

-- ============================================================================
--  ALAS · Apartado ACUSES — esquema Supabase (proyecto DEDICADO nuevo)
--  Correr en el SQL Editor del proyecto Supabase que crees para Acuses.
--
--  Migración del sistema ACUSE (Node+Express+MySQL) a Supabase.
--  Patrón: RLS abierta a anon (el gate real es el SSO ALAS en la UI), igual
--  que los otros módulos vanilla del ecosistema. La anon key es pública por
--  diseño. NUNCA usar service_role en el cliente.
--
--  Estados canónicos: 'Pendiente' · 'En Reparto' · 'Entregado' · 'Anulado'
-- ============================================================================

-- ── Catálogos (se importan desde SAP: clientes y artículos) ──────────────────
create table if not exists clientes (
  cod_cliente text primary key,
  nombre      text,
  ruc         text,
  direccion   text,
  ciudad      text,
  zona        text,
  telefono    text,
  canal       text,
  cond_venta  text,
  vendedor    text
);
create index if not exists idx_clientes_nombre on clientes (lower(nombre));

create table if not exists articulos (
  material    text primary key,   -- Material_SAP
  descripcion text,               -- Descr_SAP
  um          text,               -- UM_SAP
  status      text,               -- Status_SAP
  jerarquia   text                -- Jerarquia_SAP
);
create index if not exists idx_articulos_descr on articulos (lower(descripcion));

-- ── Repartidores ─────────────────────────────────────────────────────────────
create table if not exists repartidores (
  id      bigint generated by default as identity primary key,
  codigo  text,
  nombre  text not null,
  activo  boolean not null default true
);

-- ── Acuse (cabecera) ─────────────────────────────────────────────────────────
create table if not exists acuses (
  id                bigint generated by default as identity primary key,
  nro_acuse         text unique,                    -- AC-0001 (se completa tras insertar)
  cod_cliente       text,
  cliente_nombre    text,                           -- snapshot para el listado (sin join)
  cliente_ruc       text,
  cliente_direccion text,
  cliente_ciudad    text,
  cliente_telefono  text,
  zona              text,
  estado            text not null default 'Pendiente',
  fecha_emision     date not null,
  fecha_entrega     date,
  repartidor_id     bigint references repartidores(id),
  repartidor_nombre text,                           -- snapshot
  observacion       text,
  usuario           text,
  activo            boolean not null default true,
  created_at        timestamptz not null default now()
);
create index if not exists idx_acuses_created  on acuses (created_at desc);
create index if not exists idx_acuses_estado   on acuses (estado);
create index if not exists idx_acuses_emision  on acuses (fecha_emision);
create index if not exists idx_acuses_cliente  on acuses (cod_cliente);
create index if not exists idx_acuses_repart   on acuses (repartidor_id);

-- ── Detalle del acuse ────────────────────────────────────────────────────────
create table if not exists acuse_detalle (
  id             bigint generated by default as identity primary key,
  acuse_id       bigint not null references acuses(id) on delete cascade,
  cod_mercaderia text not null,
  descripcion    text,
  cantidad       numeric not null default 0,
  um             text,
  nota           text
);
create index if not exists idx_detalle_acuse on acuse_detalle (acuse_id);

-- ── Historial de estados ─────────────────────────────────────────────────────
create table if not exists acuse_historial (
  id          bigint generated by default as identity primary key,
  acuse_id    bigint not null references acuses(id) on delete cascade,
  estado      text not null,
  usuario     text,
  observacion text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_historial_acuse on acuse_historial (acuse_id);

-- ── Log de acciones (auditoría) ──────────────────────────────────────────────
create table if not exists acuse_log (
  id          bigint generated by default as identity primary key,
  acuse_id    bigint references acuses(id) on delete set null,
  accion      text not null,   -- CREAR · EDITAR · CAMBIO_ESTADO · ANULAR · IMPRIMIR
  usuario     text,
  observacion text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_log_created on acuse_log (created_at desc);

-- ── Nº de acuse automático (AC-0001) al insertar ─────────────────────────────
create or replace function acuses_set_nro()
returns trigger language plpgsql as $$
begin
  if new.nro_acuse is null or new.nro_acuse = '' then
    new.nro_acuse := 'AC-' || lpad(new.id::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists trg_acuses_nro on acuses;
create trigger trg_acuses_nro before insert on acuses
  for each row execute function acuses_set_nro();

-- ── RLS: lectura/escritura anon (control fino = SSO en la UI) ────────────────
alter table clientes         enable row level security;
alter table articulos        enable row level security;
alter table repartidores     enable row level security;
alter table acuses           enable row level security;
alter table acuse_detalle    enable row level security;
alter table acuse_historial  enable row level security;
alter table acuse_log        enable row level security;

do $$
declare t text;
begin
  foreach t in array array['clientes','articulos','repartidores','acuses','acuse_detalle','acuse_historial','acuse_log']
  loop
    execute format('drop policy if exists anon_all on %I', t);
    execute format('create policy anon_all on %I for all to anon using (true) with check (true)', t);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;


-- ############################################################################
-- ## 08 · Acuses · guardado atómico
-- ############################################################################

-- ============================================================================
-- ALAS · Acuses: guardado transaccional de cabecera, detalle e historial
--
-- Ejecutar una vez en Supabase SQL Editor antes de publicar el cliente que usa
-- esta RPC. Toda la función corre en una única transacción de PostgreSQL: si
-- falla una mercadería, no queda un acuse incompleto.
-- ============================================================================

create or replace function guardar_acuse_atomico(
  p_acuse_id       bigint,
  p_cod_cliente    text,
  p_estado         text,
  p_fecha_emision  date,
  p_fecha_entrega  date,
  p_repartidor_id  bigint,
  p_observacion    text,
  p_usuario        text,
  p_detalles       jsonb
)
returns table (id bigint, nro_acuse text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente         clientes%rowtype;
  v_repartidor      repartidores%rowtype;
  v_articulo        articulos%rowtype;
  v_acuse           acuses%rowtype;
  v_detalle         jsonb;
  v_codigo          text;
  v_cantidad        numeric;
  v_estado          text;
  v_estado_anterior text;
begin
  if nullif(btrim(p_cod_cliente), '') is null then
    raise exception 'El cliente es obligatorio.' using errcode = '22023';
  end if;
  if p_fecha_emision is null then
    raise exception 'La fecha de emisión es obligatoria.' using errcode = '22023';
  end if;
  if p_detalles is null or jsonb_typeof(p_detalles) <> 'array' or jsonb_array_length(p_detalles) = 0 then
    raise exception 'El acuse debe incluir al menos una mercadería.' using errcode = '22023';
  end if;

  select * into v_cliente
    from clientes
   where cod_cliente = btrim(p_cod_cliente);
  if not found then
    raise exception 'El cliente % no existe en el catálogo.', p_cod_cliente using errcode = '23503';
  end if;

  if p_repartidor_id is not null then
    select r.* into v_repartidor
      from repartidores r
     where r.id = p_repartidor_id and r.activo = true;
    if not found then
      raise exception 'El repartidor seleccionado no existe o está inactivo.' using errcode = '23503';
    end if;
  end if;

  v_estado := case lower(btrim(coalesce(p_estado, '')))
    when 'entregado'    then 'Entregado'
    when 'en reparto'   then 'En Reparto'
    when 'en transito'  then 'En Reparto'
    when 'en tránsito'  then 'En Reparto'
    when 'anulado'      then 'Anulado'
    else 'Pendiente'
  end;

  if p_acuse_id is null then
    insert into acuses (
      cod_cliente, cliente_nombre, cliente_ruc, cliente_direccion,
      cliente_ciudad, cliente_telefono, zona, estado, fecha_emision,
      fecha_entrega, repartidor_id, repartidor_nombre, observacion, usuario, activo
    ) values (
      v_cliente.cod_cliente, v_cliente.nombre, v_cliente.ruc, v_cliente.direccion,
      v_cliente.ciudad, v_cliente.telefono, v_cliente.zona, v_estado, p_fecha_emision,
      p_fecha_entrega, v_repartidor.id, v_repartidor.nombre,
      nullif(btrim(p_observacion), ''), nullif(btrim(p_usuario), ''), true
    )
    returning * into v_acuse;
  else
    select * into v_acuse
      from acuses
     where acuses.id = p_acuse_id and activo = true
     for update;
    if not found then
      raise exception 'El acuse % no existe o está anulado.', p_acuse_id using errcode = 'P0002';
    end if;
    if v_acuse.estado = 'Entregado' then
      raise exception 'Un acuse entregado no puede editarse.' using errcode = '22023';
    end if;

    v_estado_anterior := v_acuse.estado;
    update acuses set
      cod_cliente       = v_cliente.cod_cliente,
      cliente_nombre    = v_cliente.nombre,
      cliente_ruc       = v_cliente.ruc,
      cliente_direccion = v_cliente.direccion,
      cliente_ciudad    = v_cliente.ciudad,
      cliente_telefono  = v_cliente.telefono,
      zona              = v_cliente.zona,
      estado            = v_estado,
      fecha_emision     = p_fecha_emision,
      fecha_entrega     = p_fecha_entrega,
      repartidor_id     = v_repartidor.id,
      repartidor_nombre = v_repartidor.nombre,
      observacion       = nullif(btrim(p_observacion), '')
    where acuses.id = p_acuse_id
    returning * into v_acuse;

    delete from acuse_detalle where acuse_id = v_acuse.id;
  end if;

  for v_detalle in select value from jsonb_array_elements(p_detalles)
  loop
    v_codigo := nullif(btrim(v_detalle ->> 'cod_mercaderia'), '');
    if v_codigo is null then
      raise exception 'Hay una mercadería sin código.' using errcode = '22023';
    end if;

    select * into v_articulo
      from articulos
     where material = v_codigo;
    if not found then
      raise exception 'La mercadería % no existe en el catálogo.', v_codigo using errcode = '23503';
    end if;

    begin
      v_cantidad := nullif(btrim(v_detalle ->> 'cantidad'), '')::numeric;
    exception when invalid_text_representation then
      raise exception 'La cantidad de la mercadería % no es válida.', v_codigo using errcode = '22023';
    end;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad de la mercadería % debe ser mayor que cero.', v_codigo using errcode = '22023';
    end if;

    insert into acuse_detalle (acuse_id, cod_mercaderia, descripcion, cantidad, um, nota)
    values (
      v_acuse.id,
      v_articulo.material,
      v_articulo.descripcion,
      v_cantidad,
      coalesce(nullif(btrim(v_detalle ->> 'um'), ''), v_articulo.um),
      nullif(btrim(v_detalle ->> 'nota'), '')
    );
  end loop;

  if p_acuse_id is null then
    insert into acuse_historial (acuse_id, estado, usuario, observacion)
    values (v_acuse.id, v_estado, nullif(btrim(p_usuario), ''), 'Creación del acuse');
    insert into acuse_log (acuse_id, accion, usuario, observacion)
    values (v_acuse.id, 'CREAR', nullif(btrim(p_usuario), ''), 'Acuse creado desde módulo web');
  else
    if v_estado_anterior is distinct from v_estado then
      insert into acuse_historial (acuse_id, estado, usuario, observacion)
      values (v_acuse.id, v_estado, nullif(btrim(p_usuario), ''), 'Cambio de estado desde edición');
    end if;
    insert into acuse_log (acuse_id, accion, usuario, observacion)
    values (v_acuse.id, 'EDITAR', nullif(btrim(p_usuario), ''), 'Acuse actualizado desde módulo web');
  end if;

  return query select v_acuse.id, v_acuse.nro_acuse;
end;
$$;

revoke all on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb) from public;
grant execute on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb) to anon, authenticated;

comment on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb)
  is 'Crea o actualiza un acuse completo de forma transaccional, con repartidor opcional, y toma los datos maestros desde los catálogos.';


-- ############################################################################
-- ## 09 · Acuses · repartidor opcional y altas de catálogo
-- ############################################################################

-- ============================================================================
-- ALAS · Acuses: repartidor opcional y altas manuales de catálogos
--
-- Ejecutar una vez en Supabase SQL Editor antes de publicar el cliente.
-- Mantiene clientes y artículos sin INSERT directo para anon/authenticated:
-- las altas pasan por RPC con validaciones y permisos mínimos.
-- ============================================================================

create or replace function guardar_acuse_atomico(
  p_acuse_id       bigint,
  p_cod_cliente    text,
  p_estado         text,
  p_fecha_emision  date,
  p_fecha_entrega  date,
  p_repartidor_id  bigint,
  p_observacion    text,
  p_usuario        text,
  p_detalles       jsonb
)
returns table (id bigint, nro_acuse text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cliente         clientes%rowtype;
  v_repartidor      repartidores%rowtype;
  v_articulo        articulos%rowtype;
  v_acuse           acuses%rowtype;
  v_detalle         jsonb;
  v_codigo          text;
  v_cantidad        numeric;
  v_estado          text;
  v_estado_anterior text;
begin
  if nullif(btrim(p_cod_cliente), '') is null then
    raise exception 'El cliente es obligatorio.' using errcode = '22023';
  end if;
  if p_fecha_emision is null then
    raise exception 'La fecha de emisión es obligatoria.' using errcode = '22023';
  end if;
  if p_detalles is null or jsonb_typeof(p_detalles) <> 'array' or jsonb_array_length(p_detalles) = 0 then
    raise exception 'El acuse debe incluir al menos una mercadería.' using errcode = '22023';
  end if;

  select * into v_cliente
    from clientes
   where cod_cliente = btrim(p_cod_cliente);
  if not found then
    raise exception 'El cliente % no existe en el catálogo.', p_cod_cliente using errcode = '23503';
  end if;

  if p_repartidor_id is not null then
    select r.* into v_repartidor
      from repartidores r
     where r.id = p_repartidor_id and r.activo = true;
    if not found then
      raise exception 'El repartidor seleccionado no existe o está inactivo.' using errcode = '23503';
    end if;
  end if;

  v_estado := case lower(btrim(coalesce(p_estado, '')))
    when 'entregado'    then 'Entregado'
    when 'en reparto'   then 'En Reparto'
    when 'en transito'  then 'En Reparto'
    when 'en tránsito'  then 'En Reparto'
    when 'anulado'      then 'Anulado'
    else 'Pendiente'
  end;

  if p_acuse_id is null then
    insert into acuses (
      cod_cliente, cliente_nombre, cliente_ruc, cliente_direccion,
      cliente_ciudad, cliente_telefono, zona, estado, fecha_emision,
      fecha_entrega, repartidor_id, repartidor_nombre, observacion, usuario, activo
    ) values (
      v_cliente.cod_cliente, v_cliente.nombre, v_cliente.ruc, v_cliente.direccion,
      v_cliente.ciudad, v_cliente.telefono, v_cliente.zona, v_estado, p_fecha_emision,
      p_fecha_entrega, v_repartidor.id, v_repartidor.nombre,
      nullif(btrim(p_observacion), ''), nullif(btrim(p_usuario), ''), true
    )
    returning * into v_acuse;
  else
    select * into v_acuse
      from acuses
     where acuses.id = p_acuse_id and activo = true
     for update;
    if not found then
      raise exception 'El acuse % no existe o está anulado.', p_acuse_id using errcode = 'P0002';
    end if;
    if v_acuse.estado = 'Entregado' then
      raise exception 'Un acuse entregado no puede editarse.' using errcode = '22023';
    end if;

    v_estado_anterior := v_acuse.estado;
    update acuses set
      cod_cliente       = v_cliente.cod_cliente,
      cliente_nombre    = v_cliente.nombre,
      cliente_ruc       = v_cliente.ruc,
      cliente_direccion = v_cliente.direccion,
      cliente_ciudad    = v_cliente.ciudad,
      cliente_telefono  = v_cliente.telefono,
      zona              = v_cliente.zona,
      estado            = v_estado,
      fecha_emision     = p_fecha_emision,
      fecha_entrega     = p_fecha_entrega,
      repartidor_id     = v_repartidor.id,
      repartidor_nombre = v_repartidor.nombre,
      observacion       = nullif(btrim(p_observacion), '')
    where acuses.id = p_acuse_id
    returning * into v_acuse;

    delete from acuse_detalle where acuse_id = v_acuse.id;
  end if;

  for v_detalle in select value from jsonb_array_elements(p_detalles)
  loop
    v_codigo := nullif(btrim(v_detalle ->> 'cod_mercaderia'), '');
    if v_codigo is null then
      raise exception 'Hay una mercadería sin código.' using errcode = '22023';
    end if;

    select * into v_articulo
      from articulos
     where material = v_codigo;
    if not found then
      raise exception 'La mercadería % no existe en el catálogo.', v_codigo using errcode = '23503';
    end if;

    begin
      v_cantidad := nullif(btrim(v_detalle ->> 'cantidad'), '')::numeric;
    exception when invalid_text_representation then
      raise exception 'La cantidad de la mercadería % no es válida.', v_codigo using errcode = '22023';
    end;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad de la mercadería % debe ser mayor que cero.', v_codigo using errcode = '22023';
    end if;

    insert into acuse_detalle (acuse_id, cod_mercaderia, descripcion, cantidad, um, nota)
    values (
      v_acuse.id,
      v_articulo.material,
      v_articulo.descripcion,
      v_cantidad,
      coalesce(nullif(btrim(v_detalle ->> 'um'), ''), v_articulo.um),
      nullif(btrim(v_detalle ->> 'nota'), '')
    );
  end loop;

  if p_acuse_id is null then
    insert into acuse_historial (acuse_id, estado, usuario, observacion)
    values (v_acuse.id, v_estado, nullif(btrim(p_usuario), ''), 'Creación del acuse');
    insert into acuse_log (acuse_id, accion, usuario, observacion)
    values (v_acuse.id, 'CREAR', nullif(btrim(p_usuario), ''), 'Acuse creado desde módulo web');
  else
    if v_estado_anterior is distinct from v_estado then
      insert into acuse_historial (acuse_id, estado, usuario, observacion)
      values (v_acuse.id, v_estado, nullif(btrim(p_usuario), ''), 'Cambio de estado desde edición');
    end if;
    insert into acuse_log (acuse_id, accion, usuario, observacion)
    values (v_acuse.id, 'EDITAR', nullif(btrim(p_usuario), ''), 'Acuse actualizado desde módulo web');
  end if;

  return query select v_acuse.id, v_acuse.nro_acuse;
end;
$$;

revoke all on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb) from public;
grant execute on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb) to anon, authenticated;

comment on function guardar_acuse_atomico(bigint, text, text, date, date, bigint, text, text, jsonb)
  is 'Crea o actualiza un acuse completo de forma transaccional, con repartidor opcional.';

create or replace function crear_cliente_acuse(
  p_cod_cliente text,
  p_nombre      text,
  p_ruc         text,
  p_direccion   text,
  p_ciudad      text,
  p_zona        text,
  p_telefono    text
)
returns table (
  cod_cliente text,
  nombre      text,
  ruc         text,
  direccion   text,
  ciudad      text,
  zona        text,
  telefono    text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text := upper(nullif(btrim(p_cod_cliente), ''));
begin
  if v_codigo is null then
    raise exception 'El código del cliente es obligatorio.' using errcode = '22023';
  end if;
  if nullif(btrim(p_nombre), '') is null then
    raise exception 'El nombre del cliente es obligatorio.' using errcode = '22023';
  end if;
  if exists (select 1 from clientes c where lower(c.cod_cliente) = lower(v_codigo)) then
    raise exception 'Ya existe un cliente con el código %.', v_codigo using errcode = '23505';
  end if;

  insert into clientes (cod_cliente, nombre, ruc, direccion, ciudad, zona, telefono)
  values (
    v_codigo,
    btrim(p_nombre),
    nullif(btrim(p_ruc), ''),
    nullif(btrim(p_direccion), ''),
    nullif(btrim(p_ciudad), ''),
    nullif(btrim(p_zona), ''),
    nullif(btrim(p_telefono), '')
  );

  return query
  select c.cod_cliente, c.nombre, c.ruc, c.direccion, c.ciudad, c.zona, c.telefono
    from clientes c
   where c.cod_cliente = v_codigo;
end;
$$;

revoke all on function crear_cliente_acuse(text, text, text, text, text, text, text) from public;
grant execute on function crear_cliente_acuse(text, text, text, text, text, text, text) to anon, authenticated;

comment on function crear_cliente_acuse(text, text, text, text, text, text, text)
  is 'Registra manualmente un cliente desde Acuses sin habilitar INSERT directo al catálogo.';

create or replace function crear_articulo_acuse(
  p_material    text,
  p_descripcion text,
  p_um           text
)
returns table (
  material    text,
  descripcion text,
  um          text,
  status      text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_material text := upper(nullif(btrim(p_material), ''));
begin
  if v_material is null then
    raise exception 'El código de la mercadería es obligatorio.' using errcode = '22023';
  end if;
  if nullif(btrim(p_descripcion), '') is null then
    raise exception 'La descripción de la mercadería es obligatoria.' using errcode = '22023';
  end if;
  if exists (select 1 from articulos a where lower(a.material) = lower(v_material)) then
    raise exception 'Ya existe una mercadería con el código %.', v_material using errcode = '23505';
  end if;

  insert into articulos (material, descripcion, um, status)
  values (
    v_material,
    btrim(p_descripcion),
    coalesce(nullif(upper(btrim(p_um)), ''), 'UN'),
    'Activo'
  );

  return query
  select a.material, a.descripcion, a.um, a.status
    from articulos a
   where a.material = v_material;
end;
$$;

revoke all on function crear_articulo_acuse(text, text, text) from public;
grant execute on function crear_articulo_acuse(text, text, text) to anon, authenticated;

comment on function crear_articulo_acuse(text, text, text)
  is 'Registra manualmente una mercadería desde Acuses sin habilitar INSERT directo al catálogo.';


-- ############################################################################
-- ## 10 · Calendario de tareas
-- ############################################################################

-- ============================================================================
--  ALAS · CALENDARIO DE TAREAS — instalación en el proyecto de Acuses
--  Proyecto: fdcumrdbnrjpbfbrxqiw
--  Correr en Supabase → SQL Editor. Una sola vez.
--
--  ┌──────────────────────────────────────────────────────────────────────┐
--  │ USAR ESTE ARCHIVO, NO calendario_schema.sql                          │
--  │                                                                      │
--  │ `calendario_schema.sql` fue escrito para un proyecto Supabase        │
--  │ dedicado y termina con:                                              │
--  │     create policy anon_all on tareas for all to anon using (true)    │
--  │ Eso volvería a abrir lo que cerró seguridad_01_permisos_minimos.sql. │
--  │                                                                      │
--  │ Este archivo crea la misma tabla pero con permisos explícitos, y no  │
--  │ toca ninguna tabla de Acuses.                                        │
--  └──────────────────────────────────────────────────────────────────────┘
--
--  Reemplaza correr por separado:
--    · db/calendario_schema.sql
--    · db/calendario_orden_fix.sql
--
--  Es idempotente: se puede correr de nuevo sin romper nada.
-- ============================================================================

begin;

-- ── 1. Tabla ────────────────────────────────────────────────────────────────
create table if not exists tareas (
  id          bigint generated by default as identity primary key,
  titulo      text not null,
  descripcion text,
  fecha       date not null,
  hora        time,
  responsable text,
  deposito    text,          -- Depósito Central · Fábrica · Depósito Luque Sanber
  prioridad   text not null default 'NORMAL',   -- BAJA · NORMAL · ALTA
  estado      text not null default 'Pendiente',-- Pendiente · En curso · Hecho
  usuario     text,          -- quién la cargó (nombre del SSO)
  orden       int,           -- orden manual DENTRO de (deposito, fecha)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── 1b. Reconciliar una tabla `tareas` preexistente ─────────────────────────
--  `create table if not exists` NO agrega columnas si la tabla ya estaba. Si
--  existe una versión vieja con otro esquema, sin esto el índice de más abajo
--  falla con: ERROR 42703: column "hora" does not exist.
--  Se agregan TODAS las columnas, no solo las que uno cree que faltan.
alter table tareas add column if not exists titulo      text;
alter table tareas add column if not exists descripcion text;
alter table tareas add column if not exists fecha       date;
alter table tareas add column if not exists hora        time;
alter table tareas add column if not exists responsable text;
alter table tareas add column if not exists deposito    text;
alter table tareas add column if not exists prioridad   text not null default 'NORMAL';
alter table tareas add column if not exists estado      text not null default 'Pendiente';
alter table tareas add column if not exists usuario     text;
alter table tareas add column if not exists orden       int;
alter table tareas add column if not exists created_at  timestamptz not null default now();
alter table tareas add column if not exists updated_at  timestamptz not null default now();

--  `titulo` y `fecha` deben ser NOT NULL, pero forzarlo revienta si la tabla
--  vieja ya tiene filas con esos campos vacíos. Se intenta y, si no se puede,
--  se avisa en vez de cortar todo el script.
do $$
declare c text;
begin
  foreach c in array array['titulo', 'fecha'] loop
    begin
      execute format('alter table tareas alter column %I set not null', c);
    exception when others then
      raise notice 'No se pudo poner NOT NULL en tareas.% (%). Revisá las filas con ese campo vacío.', c, sqlerrm;
    end;
  end loop;
end $$;

-- ── 2. Índices ──────────────────────────────────────────────────────────────
--  El principal acompaña exactamente el orden con que la app consulta:
--  fecha primero, después el orden manual del día.
create index if not exists idx_tareas_dep_fecha_orden
  on tareas (deposito, fecha, orden nulls last, hora nulls first, id);
create index if not exists idx_tareas_fecha  on tareas (fecha);
create index if not exists idx_tareas_estado on tareas (estado);

-- ── 3. updated_at automático ────────────────────────────────────────────────
create or replace function tareas_touch()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_tareas_touch on tareas;
create trigger trg_tareas_touch before update on tareas
  for each row execute function tareas_touch();

-- ── 4. Reordenar atómico ────────────────────────────────────────────────────
--  Sin esto la app manda un PATCH por tarea al reordenar.
create or replace function reorder_tareas(p_ids bigint[], p_ordenes int[])
returns void
language plpgsql
as $$
begin
  if p_ids is null or p_ordenes is null then
    raise exception 'reorder_tareas: parámetros nulos' using errcode = '22004';
  end if;
  if array_length(p_ids, 1) is distinct from array_length(p_ordenes, 1) then
    raise exception 'reorder_tareas: los arrays deben tener el mismo largo' using errcode = '22023';
  end if;

  update tareas t
     set orden = v.orden
    from (select unnest(p_ids) as id, unnest(p_ordenes) as orden) v
   where t.id = v.id;
end;
$$;

-- ── 5. Permisos ─────────────────────────────────────────────────────────────
--  Nota honesta: `tareas` necesita las cuatro operaciones porque la app deja
--  borrar. O sea que para esta tabla el permiso queda igual de amplio que
--  antes — la diferencia es que ahora está escrito explícitamente y no se
--  extiende al resto del proyecto con un `grant all on all tables`.
--  Para cerrarlo de verdad hay que pasar a borrado lógico (ver el final).
alter table tareas enable row level security;

drop policy if exists anon_all       on tareas;
drop policy if exists anon_select    on tareas;
drop policy if exists anon_insert    on tareas;
drop policy if exists anon_update    on tareas;
drop policy if exists anon_delete    on tareas;

create policy anon_select on tareas for select to anon, authenticated using (true);
create policy anon_insert on tareas for insert to anon, authenticated with check (true);
create policy anon_update on tareas for update to anon, authenticated using (true);
create policy anon_delete on tareas for delete to anon, authenticated using (true);

-- Solo sobre `tareas`: NO usar `grant all on all tables in schema public`,
-- que es lo que dejaba el schema original y abriría las tablas de Acuses.
grant select, insert, update, delete on tareas to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

commit;

-- ── 6. Realtime (fuera de la transacción) ───────────────────────────────────
--  Permite que dos operarios con dos teléfonos se vean los cambios en vivo.
do $$
begin
  begin alter publication supabase_realtime add table tareas;
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;

-- ============================================================================
--  VERIFICACIÓN
-- ============================================================================

-- (a) La tabla existe y está vacía:
select count(*) as tareas_cargadas from tareas;

-- (b) Los permisos quedaron como se esperaba:
select tablename, policyname, cmd, roles
  from pg_policies
 where schemaname = 'public' and tablename = 'tareas'
 order by cmd;

-- (c) Las tablas de Acuses siguen cerradas (no debe aparecer DELETE en
--     acuses, clientes, articulos, repartidores, acuse_historial ni acuse_log):
select table_name, string_agg(privilege_type, ', ' order by privilege_type) as permisos
  from information_schema.role_table_grants
 where table_schema = 'public' and grantee = 'anon'
 group by table_name
 order by table_name;

-- ============================================================================
--  DESPUÉS DE CORRER ESTO
--
--  1. Cargar en Vercel → Settings → Environment Variables:
--       VITE_CAL_SUPABASE_URL       https://fdcumrdbnrjpbfbrxqiw.supabase.co
--       VITE_CAL_SUPABASE_ANON_KEY  <la anon key>
--     y volver a desplegar (la clave se compila dentro del bundle).
--
--  2. Lo mismo en .env.local para desarrollo.
--
--  3. Abrir el Calendario: si el cartel amarillo "No hay conexión con la base"
--     desapareció y la lista está vacía, quedó conectado. Las 5 tareas de
--     ejemplo ("Revisar recepción de hierros", etc.) ya no deberían aparecer.
--
--  PENDIENTE
--  Con la anon key todavía se puede borrar cualquier tarea desde afuera de la
--  app. Se cierra con borrado lógico: agregar `deleted_at timestamptz`, que la
--  app filtre `deleted_at is null`, y quitarle el DELETE a anon.
-- ============================================================================


-- ############################################################################
-- ## 11 · Seguridad paso 1 · permisos mínimos
-- ############################################################################

-- ============================================================================
--  ALAS · SEGURIDAD paso 1 — permiso mínimo por tabla
--  Proyecto: fdcumrdbnrjpbfbrxqiw  (Acuses + Calendario)
--  Correr en Supabase → SQL Editor.
--
--  ┌──────────────────────────────────────────────────────────────────────┐
--  │ LEER ESTO ANTES DE CORRERLO                                          │
--  │                                                                      │
--  │ Esto NO convierte el sistema en seguro. Mientras el front use solo   │
--  │ la anon key y no haya una identidad autenticada, la base no puede    │
--  │ distinguir entre "la app" y "alguien con curl": presentan exactamente │
--  │ la misma credencial. Ninguna policy puede separarlos.                 │
--  │                                                                      │
--  │ Lo que sí hace: reducir el daño posible. Hoy cualquiera con la anon   │
--  │ key puede BORRAR todo. Después de esto no puede borrar acuses, ni     │
--  │ tocar los catálogos, ni alterar el historial ni la auditoría.         │
--  │                                                                      │
--  │ El arreglo de fondo es darle identidad al front (ver paso 2).         │
--  └──────────────────────────────────────────────────────────────────────┘
--
--  Los permisos salen de lo que el front realmente ejecuta:
--
--    tabla             insert  update  delete   →  permiso que queda
--    ─────────────────────────────────────────────────────────────────
--    clientes             -       -       -        select
--    articulos            -       -       -        select
--    repartidores         1       -       -        select, insert
--    acuses               2       7       -        select, insert, update
--    acuse_detalle        4       -       2        select, insert, delete
--    acuse_historial      9       -       -        select, insert
--    acuse_log           10       -       -        select, insert
--    tareas               1       2       1        select, insert, update, delete
--
--  Es reversible: al final del archivo está el SQL para volver atrás.
-- ============================================================================

begin;

-- ── 1. Sacar el permiso general ─────────────────────────────────────────────
--  El schema original hacía `grant all on all tables ... to anon`. Eso da
--  incluso TRUNCATE. Lo quitamos y repartimos de nuevo, tabla por tabla.
--
--  ⚠️ SOLO sobre las tablas de Acuses y Calendario, NOMBRADAS UNA POR UNA.
--  La versión anterior hacía `revoke all on all tables in schema public`, sin
--  saber que este proyecto también aloja las 19 tablas de Incidencias y tres
--  de la app de calendario anterior. Les sacó el GRANT a todas y solo se lo
--  devolvió a las de acá: Incidencias quedó con sus policies pero sin poder
--  leer nada (en Postgres hacen falta las dos cosas). Ver seguridad_02.
revoke all on
  clientes, articulos, repartidores, acuses, acuse_detalle,
  acuse_historial, acuse_log, tareas
from anon, authenticated;

-- Las columnas `generated by default as identity` necesitan las secuencias.
grant usage on schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- ── 2. Permiso mínimo por tabla ─────────────────────────────────────────────
-- Catálogos SAP: el front nunca los escribe (la importación va por el panel).
grant select                          on clientes        to anon, authenticated;
grant select                          on articulos       to anon, authenticated;

grant select, insert                  on repartidores    to anon, authenticated;

-- Sin DELETE: anular un acuse es un UPDATE de `estado`, no un borrado.
grant select, insert, update          on acuses          to anon, authenticated;

-- Sin UPDATE: al editar, el front borra las líneas y las vuelve a insertar.
grant select, insert, delete          on acuse_detalle   to anon, authenticated;

-- Append-only: la auditoría se agrega, nunca se corrige ni se borra.
grant select, insert                  on acuse_historial to anon, authenticated;
grant select, insert                  on acuse_log       to anon, authenticated;

-- Calendario: sigue necesitando borrar (ver "Pendiente" al final).
grant select, insert, update, delete  on tareas          to anon, authenticated;

-- ── 3. Policies granulares en lugar de `for all using (true)` ───────────────
--  Los GRANT de arriba ya alcanzan, pero las policies lo dejan explícito y
--  protegen si alguien vuelve a correr un `grant all` por error.
do $$
declare
  t     text;
  ops   text;
  op    text;
  plan  text[][] := array[
    ['clientes',        'select'],
    ['articulos',       'select'],
    ['repartidores',    'select,insert'],
    ['acuses',          'select,insert,update'],
    ['acuse_detalle',   'select,insert,delete'],
    ['acuse_historial', 'select,insert'],
    ['acuse_log',       'select,insert'],
    ['tareas',          'select,insert,update,delete']
  ];
  i int;
begin
  for i in 1 .. array_length(plan, 1) loop
    t   := plan[i][1];
    ops := plan[i][2];

    if to_regclass('public.' || t) is null then
      raise notice 'tabla % no existe en este proyecto, se omite', t;
      continue;
    end if;

    execute format('alter table %I enable row level security', t);
    -- Fuera la policy abierta original.
    execute format('drop policy if exists anon_all on %I', t);

    foreach op in array string_to_array(ops, ',') loop
      execute format('drop policy if exists %I on %I', 'anon_' || op, t);
      if op = 'insert' then
        execute format('create policy %I on %I for insert to anon, authenticated with check (true)',
                       'anon_' || op, t);
      else
        execute format('create policy %I on %I for %s to anon, authenticated using (true)',
                       'anon_' || op, t, op);
      end if;
    end loop;
  end loop;
end $$;

commit;

-- ============================================================================
--  VERIFICACIÓN — qué puede hacer `anon` en cada tabla ahora
-- ============================================================================
select
  c.relname                                                        as tabla,
  c.relrowsecurity                                                 as rls,
  string_agg(distinct p.cmd, ', ' order by p.cmd)                  as policies,
  string_agg(distinct g.privilege_type, ', ' order by g.privilege_type) as grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
left join pg_policies p on p.tablename = c.relname and p.schemaname = 'public'
left join information_schema.role_table_grants g
       on g.table_name = c.relname and g.table_schema = 'public' and g.grantee = 'anon'
where c.relkind = 'r'
group by c.relname, c.relrowsecurity
order by c.relname;

-- Esperado: ninguna fila con DELETE en `acuses`, `clientes`, `articulos`,
-- `repartidores`, `acuse_historial` ni `acuse_log`.

-- ============================================================================
--  PENDIENTE (no lo resuelve este archivo)
--
--  1. `tareas` todavía se puede borrar con la anon key. Se cierra pasando a
--     borrado lógico: agregar `deleted_at timestamptz`, que la app filtre
--     `deleted_at is null` y que "Eliminar" haga UPDATE en vez de DELETE.
--
--  2. Cualquiera con la anon key sigue pudiendo LEER todo y CREAR registros.
--     Eso solo se corta con identidad real en el front — paso 2.
--
--  3. Este archivo no toca el proyecto de Incidencias. Ahí sigue abierta la
--     escalada de privilegios de `ensure_user` (permite crear un usuario con
--     rol ADMIN desde el cliente). Va en su propio archivo.
-- ============================================================================

-- ============================================================================
--  VOLVER ATRÁS  (si algo se rompe en producción, correr esto)
--
--    grant all on all tables in schema public to anon, authenticated;
--    do $$ declare t text;
--    begin
--      foreach t in array array['clientes','articulos','repartidores','acuses',
--                               'acuse_detalle','acuse_historial','acuse_log','tareas']
--      loop
--        if to_regclass('public.'||t) is null then continue; end if;
--        execute format('drop policy if exists anon_select on %I', t);
--        execute format('drop policy if exists anon_insert on %I', t);
--        execute format('drop policy if exists anon_update on %I', t);
--        execute format('drop policy if exists anon_delete on %I', t);
--        execute format('create policy anon_all on %I for all to anon using (true) with check (true)', t);
--      end loop;
--    end $$;
-- ============================================================================


-- ############################################################################
-- ## 12 · Seguridad paso 2 · restaurar grants según policies
-- ############################################################################

-- ============================================================================
--  ALAS · SEGURIDAD paso 2 — restaurar los GRANT que el paso 1 borró de más
--  Proyecto: fdcumrdbnrjpbfbrxqiw
--  CORRER CUANTO ANTES si ya corriste seguridad_01_permisos_minimos.sql.
--
--  QUÉ PASÓ
--  --------
--  seguridad_01 empieza con:
--      revoke all on all tables in schema public from anon, authenticated;
--  y después reparte permisos tabla por tabla. Estaba escrito asumiendo que
--  el proyecto tenía SOLO las tablas de Acuses y Calendario.
--
--  Pero este proyecto tiene además las 19 tablas del módulo de Incidencias
--  (incidents, products, users, audit_logs, suppliers, roles…) y tres de la
--  app anterior de calendario (demoras, sesiones, usuarios). A todas esas el
--  revoke les sacó el GRANT y nadie se los devolvió.
--
--  En Postgres hacen falta las DOS cosas: el GRANT y la policy de RLS. Con
--  policy pero sin GRANT, PostgREST responde «permission denied for table».
--
--  QUÉ HACE ESTE ARCHIVO
--  ---------------------
--  Le devuelve a cada tabla exactamente los permisos que sus policies ya
--  permiten — ni uno más. Si una tabla solo tiene policy de SELECT, recibe
--  solo SELECT. O sea: restaura lo que funcionaba sin reabrir nada.
--
--  Es idempotente y no toca las tablas que seguridad_01 configuró bien.
-- ============================================================================

begin;

do $$
declare
  r record;
  privs text;
begin
  for r in
    select
      p.tablename,
      -- Las policies FOR ALL habilitan las cuatro operaciones.
      string_agg(distinct
        case p.cmd
          when 'ALL'    then 'select, insert, update, delete'
          when 'SELECT' then 'select'
          when 'INSERT' then 'insert'
          when 'UPDATE' then 'update'
          when 'DELETE' then 'delete'
        end, ', ') as privilegios
    from pg_policies p
    join pg_class c on c.relname = p.tablename
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    where p.schemaname = 'public'
      and c.relkind = 'r'
      -- Solo las que quedaron sin ningún GRANT para anon.
      and not exists (
        select 1 from information_schema.role_table_grants g
         where g.table_schema = 'public'
           and g.table_name = p.tablename
           and g.grantee = 'anon'
      )
    group by p.tablename
  loop
    privs := r.privilegios;
    execute format('grant %s on %I to anon, authenticated', privs, r.tablename);
    raise notice 'restaurado: % → %', r.tablename, privs;
  end loop;
end $$;

-- Las secuencias hacen falta para las columnas `identity`.
grant usage, select on all sequences in schema public to anon, authenticated;

commit;

-- ============================================================================
--  VERIFICACIÓN — no debería quedar ninguna tabla con policy pero sin GRANT
-- ============================================================================
select
  c.relname as tabla,
  string_agg(distinct p.cmd, ', ' order by p.cmd) as policies,
  coalesce(string_agg(distinct g.privilege_type, ', ' order by g.privilege_type), '⚠️ SIN GRANT') as grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
left join pg_policies p on p.tablename = c.relname and p.schemaname = 'public'
left join information_schema.role_table_grants g
       on g.table_name = c.relname and g.table_schema = 'public' and g.grantee = 'anon'
where c.relkind = 'r'
group by c.relname
order by (coalesce(string_agg(distinct g.privilege_type, ','), '') = ''
          and string_agg(distinct p.cmd, ',') is not null) desc,
         c.relname;

-- Las primeras filas son las que tienen problema. Si ninguna dice
-- "⚠️ SIN GRANT" teniendo policies, quedó todo bien.
--
-- `tareas_historico` e `incident_counters` SÍ deben aparecer sin policies y
-- sin grants: son inaccesibles a propósito.

-- ============================================================================
--  PARA REVISAR DESPUÉS (no urgente)
--
--  `demoras`, `sesiones` y `usuarios` tienen policies FOR ALL — abiertas de
--  par en par. Son de la app de calendario anterior, la misma que dejó la
--  tabla que archivamos como `tareas_historico`. Si ya nadie las usa,
--  conviene archivarlas igual en vez de dejarlas escribibles con la anon key:
--
--    alter table demoras  rename to demoras_historico;
--    alter table sesiones rename to sesiones_historico;
--    alter table usuarios rename to usuarios_historico;
--    revoke all on demoras_historico, sesiones_historico, usuarios_historico
--      from anon, authenticated;
--
--  Confirmar antes que nada las esté usando.
-- ============================================================================
