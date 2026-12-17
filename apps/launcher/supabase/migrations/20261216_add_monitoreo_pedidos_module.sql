insert into public.modules (key, name, url, is_active, is_blocked, sort_order)
select 'monitoreo-pedidos', 'Monitoreo de pedidos', '', false, false, coalesce(max(sort_order), 0) + 1
from public.modules
on conflict (key) do nothing;
