-- ============================================================================
-- WARETRACK ALAS · Esquema Postgres / Supabase · v1
-- Dos depósitos (CEN = Central, LSB = Luque-Sanber), inventarios independientes.
-- Seguridad: RLS en todas las tablas; permisos por rol y por depósito asignado.
-- Las operaciones que mueven stock (despacho / recepción de traslados) se hacen
-- por RPC atómicas SECURITY DEFINER, nunca desde el frontend tabla por tabla.
-- NUNCA usar la service_role key en el frontend.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- catálogos
create table if not exists warehouses (
  id text primary key check (id in ('CEN','LSB')),
  name text not null, short text not null, address text not null default '',
  layout jsonb not null default '{}'::jsonb          -- escenario 3D (medidas de escena, no reales)
);

create table if not exists zones (
  id text primary key,
  warehouse_id text not null references warehouses(id),
  name text not null,
  kind text not null check (kind in ('rack','piso','muelle','patio')),
  x numeric not null, z numeric not null, w numeric not null, d numeric not null,
  racks int not null default 0, positions int not null default 0, levels int not null default 1
);

create table if not exists locations (
  id text primary key,
  warehouse_id text not null references warehouses(id),
  zone_id text not null references zones(id) on delete cascade,
  code text not null, rack int not null, position int not null, level int not null,
  unique (warehouse_id, code)
);

create table if not exists categories (id text primary key, name text not null unique);

create table if not exists products (
  id text primary key default gen_random_uuid()::text,
  code text not null unique,
  description text not null,
  category_id text references categories(id),
  uom text not null default 'UN',
  price numeric,                 -- precio de venta de referencia (nunca se usa como costo)
  safety_stock numeric,          -- opcional
  target_days numeric,           -- opcional
  created_at timestamptz not null default now()
);

create table if not exists product_costs (
  id bigint generated always as identity primary key,
  product_id text not null references products(id) on delete cascade,
  warehouse_id text not null references warehouses(id),
  date date not null, qty numeric not null default 0, cost numeric not null check (cost >= 0),
  source text not null default ''
);
create index if not exists product_costs_pw on product_costs (product_id, warehouse_id, date desc);

-- ---------------------------------------------------------------- stock
create table if not exists stock_balances (
  id text primary key default gen_random_uuid()::text,
  warehouse_id text not null references warehouses(id),
  product_id text not null references products(id),
  location_id text references locations(id),        -- null = pendiente de ubicación
  qty numeric not null default 0 check (qty >= 0),
  reserved numeric not null default 0 check (reserved >= 0),
  blocked numeric not null default 0 check (blocked >= 0),
  updated_at timestamptz not null default now(),
  check (reserved + blocked <= qty)
);
create unique index if not exists stock_balances_uk on stock_balances (warehouse_id, product_id, coalesce(location_id, '∅'));
create index if not exists stock_balances_p on stock_balances (product_id);

create table if not exists stock_snapshots (
  date date not null, warehouse_id text not null references warehouses(id),
  product_id text not null references products(id), qty numeric not null,
  primary key (date, warehouse_id, product_id)
);

create table if not exists stock_movements (
  id text primary key default gen_random_uuid()::text,
  date timestamptz not null default now(),
  type text not null check (type in ('importacion','ajuste','traslado_salida','traslado_entrada','diferencia','averia','reubicacion')),
  warehouse_id text not null references warehouses(id),
  product_id text not null references products(id),
  qty numeric not null, ref text not null default '', user_id uuid, note text
);
create index if not exists stock_movements_pw on stock_movements (product_id, warehouse_id, date desc);

-- ---------------------------------------------------------------- importaciones y ventas
create table if not exists imports (
  id text primary key default gen_random_uuid()::text,
  kind text not null check (kind in ('inventario','ventas')),
  date timestamptz not null default now(), file_name text not null, user_id uuid,
  mode text not null, rows int not null, applied int not null, skipped int not null, warnings int not null,
  note text not null default ''
);

create table if not exists sales_docs (
  id text primary key default gen_random_uuid()::text,
  number text not null, date date not null,
  warehouse_id text references warehouses(id),
  kind text not null check (kind in ('venta','devolucion')),
  status text not null check (status in ('valida','anulada')),
  import_id text references imports(id),
  unique (kind, number)                               -- evita importar dos veces el mismo documento
);
create index if not exists sales_docs_date on sales_docs (date);

create table if not exists sales_items (
  id bigint generated always as identity primary key,
  doc_id text not null references sales_docs(id) on delete cascade,
  product_id text references products(id), code text not null,
  qty numeric not null, unit_price numeric not null default 0, discount numeric not null default 0,
  net numeric not null default 0, cost numeric                        -- costo de venta de la línea, si viene
);
create index if not exists sales_items_p on sales_items (product_id);

-- ---------------------------------------------------------------- traslados
create table if not exists transfers (
  id text primary key default gen_random_uuid()::text,
  number text not null unique,
  origin text not null references warehouses(id), dest text not null references warehouses(id),
  date timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente','preparacion','listo','despachado','transito','recepcion','recibido','finalizado','diferencias','cancelado')),
  responsible text not null default '', truck_id text, driver text not null default '', notes text not null default '',
  created_by uuid,
  check (origin <> dest)
);
create table if not exists transfer_items (
  transfer_id text not null references transfers(id) on delete cascade,
  product_id text not null references products(id),
  qty numeric not null check (qty > 0), received numeric, damaged numeric,
  primary key (transfer_id, product_id)
);
create table if not exists transfer_history (
  id bigint generated always as identity primary key,
  transfer_id text not null references transfers(id) on delete cascade,
  status text not null, date timestamptz not null default now(), user_id uuid, note text
);

-- ---------------------------------------------------------------- operación
create table if not exists employees (
  id text primary key default gen_random_uuid()::text,
  name text not null, role text not null default '', warehouse_id text not null references warehouses(id),
  team text not null default '', status text not null default 'activo' check (status in ('activo','licencia','inactivo'))
);
create table if not exists trucks (
  id text primary key default gen_random_uuid()::text,
  plate text not null unique, carrier text not null default '', driver text not null default '',
  status text not null default 'disponible' check (status in ('disponible','en_muelle','en_ruta','mantenimiento')),
  warehouse_id text not null references warehouses(id), dock int, operation text not null default ''
);
alter table transfers drop constraint if exists transfers_truck_fk;
alter table transfers add constraint transfers_truck_fk foreign key (truck_id) references trucks(id);

create table if not exists forklifts (
  id text primary key default gen_random_uuid()::text,
  code text not null unique, responsible_id text references employees(id),
  status text not null default 'operativo' check (status in ('operativo','en_uso','mantenimiento')),
  warehouse_id text not null references warehouses(id), zone_id text references zones(id), activity text not null default ''
);
create table if not exists work_orders (
  id text primary key default gen_random_uuid()::text,
  number text not null unique, date timestamptz not null default now(),
  warehouse_id text not null references warehouses(id), category text not null, description text not null default '',
  zone_id text references zones(id), responsible_id text references employees(id),
  priority text not null default 'media' check (priority in ('baja','media','alta','urgente')),
  start_at timestamptz, end_at timestamptz,
  status text not null default 'pendiente' check (status in ('pendiente','asignado','proceso','finalizado','cancelado')),
  notes text not null default ''
);
create table if not exists work_assignments (
  work_id text not null references work_orders(id) on delete cascade,
  employee_id text not null references employees(id),
  primary key (work_id, employee_id)
);

-- ---------------------------------------------------------------- usuarios, config, auditoría
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'operador' check (role in ('admin','gerencia','encargado','operador'))
);
create table if not exists profile_warehouses (
  profile_id uuid not null references profiles(id) on delete cascade,
  warehouse_id text not null references warehouses(id),
  primary key (profile_id, warehouse_id)
);
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null                                  -- umbrales, valorización, overrides por categoría
);
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  date timestamptz not null default now(), user_id uuid default auth.uid(),
  action text not null, entity text not null, detail text not null default ''
);
create table if not exists notifications (
  id bigint generated always as identity primary key,
  date timestamptz not null default now(), profile_id uuid references profiles(id) on delete cascade,
  text text not null, read boolean not null default false
);

-- ============================================================================
-- Helpers de permisos
-- ============================================================================
create or replace function app_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create or replace function has_wh(wh text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(app_role() in ('admin','gerencia'), false)
       or exists (select 1 from profile_warehouses where profile_id = auth.uid() and warehouse_id = wh) $$;

create or replace function can_edit(wh text) returns boolean language sql stable as
$$ select has_wh(wh) and coalesce(app_role() in ('admin','encargado'), false) $$;

-- ============================================================================
-- RLS
-- ============================================================================
do $$ declare t text; begin
  foreach t in array array['warehouses','zones','locations','categories','products','product_costs','stock_balances','stock_snapshots',
    'stock_movements','imports','sales_docs','sales_items','transfers','transfer_items','transfer_history','employees','trucks',
    'forklifts','work_orders','work_assignments','profiles','profile_warehouses','settings','audit_log','notifications'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- lectura general para usuarios autenticados con perfil
create policy r_catalog on warehouses for select using (app_role() is not null);
create policy r_categories on categories for select using (app_role() is not null);
create policy r_products on products for select using (app_role() is not null);
create policy r_settings on settings for select using (app_role() is not null);
create policy r_sales_docs on sales_docs for select using (app_role() is not null and (warehouse_id is null or has_wh(warehouse_id)));
create policy r_sales_items on sales_items for select using (exists (select 1 from sales_docs d where d.id = doc_id and (d.warehouse_id is null or has_wh(d.warehouse_id))));
create policy r_imports on imports for select using (app_role() in ('admin','gerencia','encargado'));

-- lectura por depósito
create policy r_zones on zones for select using (has_wh(warehouse_id));
create policy r_locations on locations for select using (has_wh(warehouse_id));
create policy r_costs on product_costs for select using (has_wh(warehouse_id));
create policy r_balances on stock_balances for select using (has_wh(warehouse_id));
create policy r_snapshots on stock_snapshots for select using (has_wh(warehouse_id));
create policy r_movements on stock_movements for select using (has_wh(warehouse_id));
create policy r_transfers on transfers for select using (has_wh(origin) or has_wh(dest));
create policy r_transfer_items on transfer_items for select using (exists (select 1 from transfers t where t.id = transfer_id and (has_wh(t.origin) or has_wh(t.dest))));
create policy r_transfer_hist on transfer_history for select using (exists (select 1 from transfers t where t.id = transfer_id and (has_wh(t.origin) or has_wh(t.dest))));
create policy r_employees on employees for select using (has_wh(warehouse_id));
create policy r_trucks on trucks for select using (has_wh(warehouse_id));
create policy r_forklifts on forklifts for select using (has_wh(warehouse_id));
create policy r_works on work_orders for select using (has_wh(warehouse_id));
create policy r_work_asg on work_assignments for select using (exists (select 1 from work_orders w where w.id = work_id and has_wh(w.warehouse_id)));
create policy r_profiles on profiles for select using (id = auth.uid() or app_role() = 'admin');
create policy r_profile_wh on profile_warehouses for select using (profile_id = auth.uid() or app_role() = 'admin');
create policy r_audit on audit_log for select using (app_role() in ('admin','gerencia'));
create policy r_notif on notifications for select using (profile_id = auth.uid());
create policy u_notif on notifications for update using (profile_id = auth.uid());

-- escritura: catálogo, configuración y usuarios = admin
create policy w_products on products for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_categories on categories for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_settings on settings for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_warehouses on warehouses for update using (app_role() = 'admin');
create policy w_zones on zones for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_locations on locations for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_profiles on profiles for all using (app_role() = 'admin') with check (app_role() = 'admin');
create policy w_profile_wh on profile_warehouses for all using (app_role() = 'admin') with check (app_role() = 'admin');

-- escritura: importaciones y ajustes = admin / encargado del depósito
create policy w_imports on imports for insert with check (app_role() in ('admin','encargado'));
create policy w_sales_docs on sales_docs for insert with check (app_role() in ('admin','encargado'));
create policy w_sales_items on sales_items for insert with check (app_role() in ('admin','encargado'));
create policy w_costs on product_costs for insert with check (can_edit(warehouse_id));
create policy w_balances on stock_balances for all using (can_edit(warehouse_id)) with check (can_edit(warehouse_id));
create policy w_snapshots on stock_snapshots for insert with check (can_edit(warehouse_id));
create policy w_movements on stock_movements for insert with check (can_edit(warehouse_id));

-- escritura: traslados (crear = encargado/admin del origen; avanzar estados = RPC)
create policy w_transfers on transfers for insert with check (can_edit(origin));
create policy w_transfer_items on transfer_items for insert with check (exists (select 1 from transfers t where t.id = transfer_id and can_edit(t.origin)));

-- escritura: operación diaria (operador también registra trabajos y estado de equipos)
create policy w_works on work_orders for all using (has_wh(warehouse_id) and app_role() <> 'gerencia') with check (has_wh(warehouse_id) and app_role() <> 'gerencia');
create policy w_work_asg on work_assignments for all using (exists (select 1 from work_orders w where w.id = work_id and has_wh(w.warehouse_id) and app_role() <> 'gerencia'));
create policy w_employees on employees for all using (can_edit(warehouse_id)) with check (can_edit(warehouse_id));
create policy w_trucks on trucks for all using (has_wh(warehouse_id) and app_role() <> 'gerencia') with check (has_wh(warehouse_id) and app_role() <> 'gerencia');
create policy w_forklifts on forklifts for all using (has_wh(warehouse_id) and app_role() <> 'gerencia') with check (has_wh(warehouse_id) and app_role() <> 'gerencia');
create policy w_audit on audit_log for insert with check (app_role() is not null);

-- ============================================================================
-- RPC atómicas de traslado (misma regla que src/domain/ops.ts)
--   despachar: descuenta del origen (disponible) → el stock queda "en tránsito"
--   recibir:   suma al destino como pendiente de ubicación; averías van a bloqueado
-- ============================================================================
create or replace function transfer_advance(p_id text, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t transfers; it record; need numeric; b record; take numeric;
  flow text[] := array['pendiente','preparacion','listo','despachado','transito','recepcion','recibido','finalizado'];
begin
  select * into t from transfers where id = p_id for update;
  if not found then raise exception 'Traslado inexistente'; end if;
  if t.status in ('finalizado','cancelado') then raise exception 'El traslado % está cerrado', t.number; end if;

  if p_status = 'cancelado' then
    if t.status not in ('pendiente','preparacion','listo') then raise exception 'No se puede cancelar un traslado ya despachado'; end if;
    if not can_edit(t.origin) then raise exception 'Sin permiso'; end if;
  elsif p_status = 'despachado' then
    if t.status <> 'listo' then raise exception 'Solo se despacha un traslado listo'; end if;
    if not can_edit(t.origin) then raise exception 'Sin permiso en el depósito de origen'; end if;
    for it in select * from transfer_items where transfer_id = p_id loop
      need := it.qty;
      for b in select * from stock_balances where warehouse_id = t.origin and product_id = it.product_id
               and qty - reserved - blocked > 0 order by location_id nulls first, qty desc for update loop
        exit when need <= 0;
        take := least(need, b.qty - b.reserved - b.blocked);
        update stock_balances set qty = qty - take, updated_at = now() where id = b.id;
        need := need - take;
      end loop;
      if need > 0 then raise exception 'Stock disponible insuficiente en origen para %', it.product_id; end if;
      insert into stock_movements(type, warehouse_id, product_id, qty, ref, user_id) values ('traslado_salida', t.origin, it.product_id, -it.qty, t.number, auth.uid());
    end loop;
  elsif p_status = 'recibido' then
    if t.status not in ('transito','recepcion','despachado') then raise exception 'Estado inválido para recibir'; end if;
    if not can_edit(t.dest) then raise exception 'Sin permiso en el depósito de destino'; end if;
    for it in select * from transfer_items where transfer_id = p_id loop
      if it.received is null then raise exception 'Falta cargar la cantidad recibida de %', it.product_id; end if;
      insert into stock_balances(warehouse_id, product_id, location_id, qty, blocked)
        values (t.dest, it.product_id, null, it.received, coalesce(it.damaged, 0))
        on conflict (warehouse_id, product_id, coalesce(location_id, '∅'))
        do update set qty = stock_balances.qty + excluded.qty, blocked = stock_balances.blocked + excluded.blocked, updated_at = now();
      insert into stock_movements(type, warehouse_id, product_id, qty, ref, user_id) values ('traslado_entrada', t.dest, it.product_id, it.received, t.number, auth.uid());
      if it.received <> it.qty then
        insert into stock_movements(type, warehouse_id, product_id, qty, ref, user_id, note)
          values ('diferencia', t.dest, it.product_id, it.received - it.qty, t.number, auth.uid(), 'Diferencia de recepción');
      end if;
    end loop;
    if exists (select 1 from transfer_items where transfer_id = p_id and (received <> qty or coalesce(damaged,0) > 0)) then p_status := 'diferencias'; end if;
  elsif array_position(flow, p_status) is null or array_position(flow, p_status) <> array_position(flow, t.status) + 1 then
    raise exception 'Transición inválida % → %', t.status, p_status;
  elsif not (can_edit(t.origin) or can_edit(t.dest) or (app_role() = 'operador' and (has_wh(t.origin) or has_wh(t.dest)))) then
    raise exception 'Sin permiso';
  end if;

  update transfers set status = p_status where id = p_id;
  insert into transfer_history(transfer_id, status, user_id, note) values (p_id, p_status, auth.uid(), p_note);
  insert into audit_log(action, entity, detail) values ('traslado:' || p_status, 'transfer', t.number);
end $$;

revoke all on function transfer_advance(text, text, text) from public;
grant execute on function transfer_advance(text, text, text) to authenticated;

-- ---------------------------------------------------------------- datos base (sin datos de negocio)
insert into warehouses (id, name, short, address) values
  ('CEN', 'Depósito Central', 'Central', ''),
  ('LSB', 'Depósito Luque-Sanber', 'Luque-Sanber', '')
on conflict (id) do nothing;
