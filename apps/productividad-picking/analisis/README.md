# Análisis: por qué no se llega al 85 % a tiempo

Scripts que generan los datos del informe "Por qué no llegamos al 85% en tiempos de entrega"
(página en claude.ai). Usan el mismo motor que el reporte (`../otif-calc.js`) y sus reglas por defecto:
desde que se crea la entrega hasta la 1ª entrega al cliente, en horas hábiles, "sin cerrar" = a tiempo.

## Cómo regenerarlo

> **Pendiente:** `bajar.js` todavía baja los datos del Supabase viejo. El reporte ya usa alas-api
> (Cloudflare D1): falta portarlo antes de volver a regenerar.

Desde esta carpeta, con Node 18 o más nuevo:

```
node bajar.js                          # baja todos los pedidos de otif_v_pedidos a rows.json (tarda unos minutos)
node --max-old-space-size=4096 gen.js  # arma out/*.json: general, mes, condicion, tramos, exceso, departamento, simulaciones
```

Después se suben los `out/*.json` nuevos a la página del informe (pedírselo a Claude).

`rows.json` y `out/` no se suben al repo: son pesados y `rows.json` trae datos de clientes.
`gen.js` toma pedidos cargados antes de diciembre 2026: cambiá el filtro de fecha al regenerar.
