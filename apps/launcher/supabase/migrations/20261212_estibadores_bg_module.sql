-- ALAS Launcher - módulo "Control de Estibadores BG" y acceso exclusivo del rol proveedor-bg.
--
-- · El módulo vive dentro del Módulo Personal (la misma app que el botón
--   `calendario` = Vacaciones · Estibadores FOX), en el apartado #bg.
-- · Un usuario con rol `proveedor-bg` (gente de BG) ve y abre SOLO este módulo,
--   igual que los roles `calendario` y `acuses` con el suyo. Además el Módulo
--   Personal le muestra únicamente Estibadores BG y lo trata como "parte BG".
-- · El personal de ALAS NO ve este módulo como círculo aparte en el launcher: el
--   apartado Estibadores BG ya vive dentro de "Vacaciones-Control de estibadores"
--   (módulo `calendario`). El círculo `estibadores-bg` es exclusivo del rol
--   `proveedor-bg` (la empresa BG). Por eso el catálogo y la apertura lo esconden
--   de todo rol que no sea proveedor-bg (14 dic 2026).
--
-- Requiere 20261212_add_proveedor_bg_role.sql corrido antes.

-- La dirección se toma del botón del Módulo Personal (key 'calendario') + '#bg'.
-- Queda INACTIVO: revisar la URL con la consulta de abajo y activarlo.
insert into public.modules (key, name, url, is_active, is_blocked, sort_order)
select 'estibadores-bg',
       'Control de Estibadores BG',
       coalesce((select regexp_replace(url, '#.*$', '') || '#bg' from public.modules where key = 'calendario'), 'https://PENDIENTE.vercel.app/#bg'),
       false, false,
       coalesce((select sort_order from public.modules where key = 'calendario'), 0) + 1
on conflict (key) do nothing;

create or replace function public.get_allowed_modules()
returns table (key text, name text, is_active boolean, is_blocked boolean, sort_order int)
language sql stable security definer set search_path = public
as $$
  select m.key, m.name, m.is_active, m.is_blocked, m.sort_order
  from public.modules m
  join public.profiles pr on pr.id = auth.uid()
  left join public.permissions p on p.module_id = m.id and p.user_id = pr.id
  where m.key not in ('acuses', 'recepcion')
    and (
      (pr.role::text = 'calendario' and m.key = 'calendario')
      or (pr.role::text = 'acuses' and m.key = 'calendario')
      or (pr.role::text = 'proveedor-bg' and m.key = 'estibadores-bg')
      -- estibadores-bg es exclusivo de proveedor-bg: ALAS lo usa dentro de calendario, no como módulo suelto
      or (pr.role::text not in ('calendario', 'acuses', 'proveedor-bg') and m.key <> 'estibadores-bg' and p.user_id is not null)
    )
  order by m.sort_order;
$$;

create or replace function public.get_module_catalog()
returns table (id uuid, key text, name text, is_active boolean, is_blocked boolean, sort_order int)
language sql stable security definer set search_path = public
as $$
  select m.id, m.key, m.name, m.is_active, m.is_blocked, m.sort_order
  from public.modules m
  join public.profiles pr on pr.id = auth.uid()
  where m.key not in ('acuses', 'recepcion')
    and (
      -- ALAS ve todo el catálogo MENOS estibadores-bg (ese se abre dentro de calendario, no como círculo aparte)
      (pr.role::text not in ('calendario', 'acuses', 'proveedor-bg') and m.key <> 'estibadores-bg')
      or (pr.role::text = 'calendario' and m.key = 'calendario')
      or (pr.role::text = 'acuses' and m.key = 'calendario')
      or (pr.role::text = 'proveedor-bg' and m.key = 'estibadores-bg')
    )
  order by m.sort_order;
$$;

create or replace function public.open_module(p_module_key text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_mod  public.modules%rowtype;
  v_prof public.profiles%rowtype;
  v_ok   boolean;
begin
  select * into v_prof from public.profiles where id = auth.uid();
  if not found or not v_prof.is_active or v_prof.is_blocked then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'cuenta no disponible');
  end if;

  if p_module_key in ('acuses', 'recepcion') then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'módulo retirado del launcher');
  end if;

  if v_prof.role::text = 'calendario' and p_module_key <> 'calendario' then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'rol calendario limitado al módulo combinado');
  end if;
  if v_prof.role::text = 'acuses' and p_module_key <> 'calendario' then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'rol acuses limitado al módulo combinado');
  end if;
  if v_prof.role::text = 'proveedor-bg' and p_module_key <> 'estibadores-bg' then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'rol proveedor BG limitado a Control de Estibadores BG');
  end if;
  -- estibadores-bg es solo para la empresa BG; ALAS entra al apartado desde dentro de calendario.
  if v_prof.role::text <> 'proveedor-bg' and p_module_key = 'estibadores-bg' then
    insert into public.access_logs(user_id, action) values (auth.uid(), 'denied');
    return json_build_object('url', null, 'reason', 'Estibadores BG se abre dentro de Vacaciones-Control de estibadores');
  end if;

  select * into v_mod from public.modules where key = p_module_key;
  if not found or not v_mod.is_active or v_mod.is_blocked then
    insert into public.access_logs(user_id, module_id, action)
      values (auth.uid(), v_mod.id, 'denied');
    return json_build_object('url', null, 'reason', 'módulo no disponible');
  end if;

  if v_prof.role::text in ('calendario', 'acuses') then
    v_ok := v_mod.key = 'calendario';
  elsif v_prof.role::text = 'proveedor-bg' then
    v_ok := v_mod.key = 'estibadores-bg';
  else
    select exists(
      select 1 from public.permissions
      where user_id = auth.uid() and module_id = v_mod.id
    ) into v_ok;
  end if;

  if not v_ok then
    insert into public.access_logs(user_id, module_id, action)
      values (auth.uid(), v_mod.id, 'denied');
    return json_build_object('url', null, 'reason', 'sin permiso');
  end if;

  insert into public.access_logs(user_id, module_id, action)
    values (auth.uid(), v_mod.id, 'open_module');
  return json_build_object('url', v_mod.url);
end;
$$;

-- Revisar la dirección y activar:
--   select key, url, is_active from public.modules where key in ('calendario', 'estibadores-bg');
--   update public.modules set is_active = true where key = 'estibadores-bg';
