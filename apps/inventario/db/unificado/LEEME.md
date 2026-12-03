# App unificada — puesta en marcha

La app del botón **Inventario** del launcher pasa a tener cuatro apartados:
Acuses, Incidencias de recepción, Inventario y Calendario de tareas. Todo usa
el Supabase de Inventario (`ztzmhkjvfoutoprtttha`).

## 1. Base de datos (Supabase de Inventario → SQL Editor)

1. Correr `01_estructura.sql`. Crea las tablas de Incidencias, Acuses y
   Calendario. No toca las tablas ni los permisos de Inventario.
2. Correr las partes `migracion_datos/02_migracion_parte_01.sql` a `_09.sql`,
   **en orden**. Copian los datos del proyecto viejo (`fdcumrdbnrjpbfbrxqiw`).
   La última parte muestra un conteo por tabla para comparar con
   `migracion_datos/resumen_origen.json`.

Los dos pasos se pueden volver a correr sin duplicar datos.

> `migracion_datos/` contiene datos personales (clientes, usuarios). No se sube
> al repo (está en `.gitignore`). Borrar la carpeta al terminar.

**Fuera de la migración:** las fotos de evidencias viven en Storage. Al
exportar había 0 evidencias, así que no hay archivos para copiar.

## 2. Publicar

Merge de la rama `unificado` a `main`. Vercel compila solo (`vercel.json`).
La configuración de producción está en `.env.production` (solo claves públicas).

## 3. Launcher (AdminPanel)

- El botón `inventario` sigue apuntando a la misma URL de Vercel.
- Al botón que hoy abre Acuses/Incidencias (`calendario`) conviene apuntarlo
  a la URL de Inventario o desactivarlo. Así nadie sigue cargando datos en el
  proyecto viejo después de migrar.
- Entrar por la raíz acepta cualquiera de los permisos `inventario`,
  `calendario` o `acuses`.

## Volver atrás

El Inventario anterior quedó en el tag `archive/inventario-html`.
