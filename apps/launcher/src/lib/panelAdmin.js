// Descarga del Panel de administración, compartida por App (ruta /admin) y el
// launcher (que lo pide al tocar "Admin" para que la salida y la descarga
// corran a la vez). Una vez descargado queda acá y se muestra directo.
let listo = null
let pedido = null

export const panelAdminListo = () => listo

export function cargarPanelAdmin() {
  if (!pedido) {
    pedido = import('../pages/AdminPanel')
      .then((mod) => { listo = mod.default; return mod })
      .catch((error) => { pedido = null; throw error })
  }
  return pedido
}

// Paso desde la portada: el launcher deja sus ondas con el tamaño y la
// opacidad de las del panel. El panel, si llega dentro de este momento, las
// muestra quietas en vez de hacerlas aparecer. Se guarda la hora y no un
// interruptor que se apaga al leerlo, así sirve aunque React monte dos veces.
let pasoDesdeLauncher = 0
export const marcarPasoDesdeLauncher = () => { pasoDesdeLauncher = performance.now() }
export const vieneDelLauncher = () => performance.now() - pasoDesdeLauncher < 1500
