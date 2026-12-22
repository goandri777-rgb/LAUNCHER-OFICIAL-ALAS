/*
 * Despedida al tocar "Salir": el mismo escenario de las pantallas de acceso
 * aparece por encima del launcher con "Hasta luego, {nombre}". Cuando se va el
 * texto, la ruta cambia a "Selecciona tu cuenta", que usa el mismo fondo (en la
 * misma fase, ver AuthScene): el relevo no se nota.
 *
 * Todo es CSS (opacity/transform), sin blur: corre en la GPU aunque el hilo
 * principal esté ocupado cerrando la sesión.
 */
import AuthScene from './AuthScene'

export default function LauncherDespedida({ nombre, fase }) {
  return (
    <div className={`auth-bye is-${fase}`} role="status" aria-live="polite">
      <AuthScene>
        <div className="auth-bye-card">
          <span className="auth-bye-mark" aria-hidden="true">
            <svg viewBox="0 0 64 64">
              <circle className="auth-bye-track" cx="32" cy="32" r="29" />
              <circle className="auth-bye-arc" cx="32" cy="32" r="29" pathLength="100" />
            </svg>
            <img src="/logo-icon-256.png" alt="" draggable="false" />
          </span>
          <p className="auth-bye-title">Hasta luego, <span>{nombre}</span></p>
          <p className="auth-bye-sub">Cerrando tu sesión de forma segura…</p>
        </div>
      </AuthScene>
    </div>
  )
}
