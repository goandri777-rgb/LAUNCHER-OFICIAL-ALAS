# Conexión a Supabase

Hoy la app funciona **sin servidor**: los datos se guardan en el navegador (IndexedDB), en dos espacios separados:

- `waretrack-alas:demo`: datos de ejemplo, siempre marcados como DEMO;
- `waretrack-alas:real`: lo que se importa desde Excel/CSV.

Los dos espacios nunca se mezclan.

Para pasar a una base compartida con usuarios reales:

1. Crear un proyecto Supabase dedicado (no reutilizar el de otros módulos).
2. En **SQL Editor**, correr `supabase/migrations/001_schema.sql`. Crea:
   - las tablas;
   - los índices;
   - RLS por rol y depósito;
   - la RPC atómica `transfer_advance`.
3. En **Authentication**, crear los usuarios. Insertar cada uno en `profiles` (rol) y en `profile_warehouses` (depósitos asignados).
   - `admin` y `gerencia` ven ambos depósitos.
   - `encargado` y `operador` ven solo los asignados.
4. Copiar `.env.example` a `.env.local` y completar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
   - Solo la **anon key**. La `service_role` nunca va al frontend ni al repositorio.
   - No pegar claves en chats ni en tickets.
5. Pendiente de implementar: el adaptador que lee y escribe en Supabase en lugar de IndexedDB. Está en `src/data/supabase.ts`, que hoy solo inicializa el cliente. El dominio (`src/domain/*`) no cambia.

## Permisos (resumen)

| Rol | Ve | Puede |
|---|---|---|
| admin | todo | configurar, importar, ajustar, usuarios, traslados |
| gerencia | todo | solo lectura + reportes + auditoría |
| encargado | depósitos asignados | importar, ajustar stock, crear/avanzar traslados, personal |
| operador | depósitos asignados | trabajos, camiones, autoelevadores, avanzar etapas operativas de traslados |

Despachar y recibir traslados mueve stock. Por eso solo se hace con `transfer_advance`, en una única transacción que valida permisos y disponible. El navegador no puede descontar stock por su cuenta.
