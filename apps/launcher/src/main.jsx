import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './night.css'
// Ajustes guardados (Modo noche): se aplican antes de dibujar, sin destello.
import './lib/prefs'
import { loadAlasCursor } from './lib/cursor'
import { loadAlasSound } from './lib/sound'

loadAlasCursor()
loadAlasSound()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
