import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/** Se muestra si faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY. No necesita sesión ni router. */
export function PantallaFaltaConfiguracion() {
  return (
    <MarcoAcceso titulo="Falta configurar la conexión">
      <AvisoPantalla mensaje="A la app le falta un ajuste para poder conectarse." detalle="Avisa a quien administra la app." />
      <div className="border-t-2 border-linea pt-4 text-base">
        <p className="font-bold">Para quien administra la app:</p>
        <p className="mt-1 wrap-anywhere">
          Agrega las variables <code className="font-semibold">VITE_SUPABASE_URL</code> y{' '}
          <code className="font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code> en Vercel (o en{' '}
          <code className="font-semibold">.env.local</code> al trabajar en la computadora) y vuelve a publicar.
        </p>
      </div>
    </MarcoAcceso>
  )
}
