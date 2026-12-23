import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { recargarSinPerder } from './lib/actualizacion'
import './index.css'

// Service worker con actualización automática (vite-plugin-pwa, registerType: 'autoUpdate'). La recarga
// espera si alguien tiene algo sin guardar.
registerSW({ immediate: true, onNeedReload: () => recargarSinPerder() })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
