// PENDIENTE DE PORTAR: este script apunta al Supabase viejo (PostgREST + anon key de
// supabase-config.js, que ya no existe). El módulo ahora lee de alas-api (Cloudflare D1):
// hay que reescribirlo para usar POST /data/productividad-picking/otif_v_pedidos con un
// token de módulo. Hasta entonces solo corre pasando la clave vieja en la variable K.
// Baja otif_v_pedidos por día (como la página) y lo guarda en rows.json
const fs = require('fs'), path = require('path');
const U = 'https://yvwslygebxuiivlzscpq.supabase.co/rest/v1/';
// Clave pública (anon) de la página: la toma de ../supabase-config.js
const K = process.env.K || (fs.readFileSync(path.join(__dirname, '..', 'supabase-config.js'), 'utf8').match(/SUPABASE_ANON *= *'([^']+)'/) || [])[1];
const H = { apikey: K, Authorization: 'Bearer ' + K };
const COLS = 'n_prod,doc_vtas,fecha_carga,clase_doc,cond_exp,region_cod,region_nombre,departamento,zona,cliente_cod,vendedor_cod,vendedor_nombre,n_lineas,n_completas,n_sin_entrega,monto_pedido,n_entregas,n_entregadas,n_no_entregado,almacen,ts_factura,ts_creacion,ts_control,ts_empaque,ts_transporte,ts_entrega,ult_etapa,ts_entrega_primera';
const j = async (u, h) => { for (let i = 0; i < 4; i++) { const r = await fetch(U + u, { headers: Object.assign({}, H, h || {}) }); if (r.ok) return r.json(); await new Promise(o => setTimeout(o, 800 * (i + 1))); if (i === 3) throw new Error(r.status + ' ' + await r.text()); } };
(async () => {
  const cfg = (await j('otif_config?id=eq.1&select=data'))[0].data;
  const a = (await j('otif_pedidos?select=fecha_carga&order=fecha_carga.asc&limit=1'))[0].fecha_carga;
  const b = (await j('otif_pedidos?select=fecha_carga&order=fecha_carga.desc&limit=1'))[0].fecha_carga;
  const d0 = new Date(a.slice(0, 10) + 'T00:00:00Z').getTime() - 86400000, d1 = new Date(b).getTime() + 86400000;
  const dias = []; for (let t = d0; t < d1; t += 86400000) dias.push([new Date(t).toISOString(), new Date(t + 86400000).toISOString()]);
  let rows = [];
  for (let i = 0; i < dias.length; i += 6) {
    const lote = await Promise.all(dias.slice(i, i + 6).map(async d => {
      let out = [];
      for (let o = 0; ; o += 1000) {
        const r = await j('otif_v_pedidos?select=' + COLS + '&fecha_carga=gte.' + encodeURIComponent(d[0]) + '&fecha_carga=lt.' + encodeURIComponent(d[1]) + '&order=doc_vtas', { Range: o + '-' + (o + 999) });
        out = out.concat(r); if (r.length < 1000) break;
      }
      return out;
    }));
    lote.forEach(x => rows = rows.concat(x));
    process.stdout.write('\r' + Math.min(i + 6, dias.length) + '/' + dias.length + ' días · ' + rows.length + ' pedidos   ');
  }
  fs.writeFileSync(path.join(__dirname, 'rows.json'), JSON.stringify({ cfg, rows }));
  console.log('\nOK', a, '→', b, rows.length);
})().catch(e => { console.error(e); process.exit(1); });
