# Fórmulas de WARETRACK ALAS

Todas viven en `src/domain/calc.ts`. Son funciones puras y están cubiertas por `src/domain/calc.test.ts`.
Cada umbral es configurable en **Configuración** (global o por categoría).

## Stock

| Concepto | Fórmula |
|---|---|
| Disponible | `cantidad − reservado − bloqueado` |
| En tránsito | suma de traslados en `despachado`, `transito` o `recepcion`. No está en ningún depósito y **no** entra en el consolidado |
| Comprometido de salida | traslados del origen en `pendiente`, `preparacion` o `listo` (todavía no descontados) |
| Pendiente de ubicación | saldo con `locationId = null` (recepciones sin ubicar, códigos de ubicación desconocidos) |

Al **despachar** se descuenta del origen. Al **recibir** se suma al destino como pendiente de ubicación. Lo dañado pasa a bloqueado.

## Valorización

- Costo unitario: **promedio ponderado** de las entradas de costo, o **último costo**, según la configuración.
- Si no hay costo, el producto queda en **NO VALORIZADO**. Nunca se usa el precio de venta como costo.
- Valor a costo = `cantidad × costo unitario`. Valor comercial = `cantidad × precio` (puede quedar SIN PRECIO).
- FIFO real necesita lotes con fecha de entrada. Está previsto en el esquema (`product_costs`), pero la app usa promedio o último hasta que se carguen lotes.

## Ventas

- Unidades netas = vendidas − devueltas. Los documentos anulados no cuentan.
- Promedio diario = `unidades netas / días del período`.
- Promedio mensual = `promedio diario × 30,4375` (365,25 / 12).

## Rotación

- **Rotación financiera** = `costo de ventas del período / valor de inventario promedio a costo`.
  - Si el archivo de ventas trae costo, se usa ese costo.
  - Si no, se estima como `unidades netas × costo unitario` y se marca como estimado.
- **Rotación en unidades** = `unidades netas / inventario promedio en unidades`. Se usa como respaldo cuando no hay costo.
- Inventario promedio, por orden de preferencia:
  1. promedio de las fotos (snapshots) del período (**histórico**);
  2. `(inicial + final) / 2`;
  3. stock **actual**.

  Siempre se indica qué método se usó.

## Cobertura y stock objetivo

- **Cobertura (días)** = `disponible / promedio diario`. Con demanda 0 → **SIN VENTAS**; sin historial → **SIN DATOS**.
- **Stock de seguridad**: `safetyStock` del producto, o si no tiene, `promedio diario × días de seguridad`.
- **Stock objetivo** = `promedio diario × días objetivo + stock de seguridad`.
- **Sobrestock (u.)** = `max(0, disponible − stock objetivo)`. Valor = `sobrestock × costo` (o NO VALORIZADO).

## Clasificación (en este orden)

1. `SIN_HISTORIAL`: historial de ventas menor a los días mínimos (30 por defecto).
2. `SIN_MOVIMIENTO`: hay stock y no hay ventas en el período.
3. `CRITICO`: cobertura ≤ días críticos (7).
4. `SOBRESTOCK`: disponible > stock objetivo.
5. `ALTA`: cobertura ≤ días de alta rotación (15).
6. `NORMAL`: cobertura ≤ días normales (30).
7. `BAJA`: el resto (stock elevado / baja rotación).

## Sugerencia de traslado (nunca se ejecuta sola)

Para origen `o` y destino `d`:

```
excedente_o = disponible_o − comprometido_salida_o − objetivo_o
necesidad_d = objetivo_d − (disponible_d + en_tránsito_d)
sugerido    = floor(min(excedente_o, necesidad_d, disponible_o))   (solo si > 0)
```

La sugerencia se pasa al formulario de **Traslados** como borrador. La persona usuaria la revisa y confirma.

### Ejemplo verificado en los tests (ART-001)

Central tiene 800 u. y vende 10/día. Luque-Sanber tiene 50 u. y vende 15/día. Con 45 días objetivo y 7 de seguridad:

- Objetivo en Central = 520. Excedente = 280.
- Objetivo en Luque-Sanber = 780. Necesidad = 730.
- Sugerido = **280 u.** de Central → Luque-Sanber.
