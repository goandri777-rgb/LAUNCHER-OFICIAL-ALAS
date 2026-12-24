import { usePrefs } from '../lib/prefs'

// Modo tenue (24 dic 2026, pedido del usuario: "para que no choque tanto la vista").
// Una capa fija encima de todo, sin clicks, que baja el brillo y lo entibia apenas. Como
// está en la página del launcher, también tapa a los módulos abiertos en sus pestañas
// (iframes) sin tocar cada módulo. Es un solo color translúcido: no desenfoca nada y no
// le suma trabajo al mapa 3D. El cursor ALAS queda por encima, siempre nítido.
const ALPHA = { suave: 0.10, media: 0.18, fuerte: 0.28 }

export default function DimLayer() {
  const { dim, dimLevel } = usePrefs()
  const a = ALPHA[dimLevel] ?? ALPHA.media
  return (
    <div
      aria-hidden="true"
      className="alas-dim-layer"
      data-on={dim ? 'true' : 'false'}
      style={{ '--dim-a': a }}
    />
  )
}
