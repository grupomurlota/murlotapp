import { Icono } from '../../components/Icono'

/** Se muestra si faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY. */
export function PantallaFaltaConfiguracion() {
  return (
    <div className="flex min-h-dvh flex-col bg-costal">
      <header className="bg-murlota px-4 py-6 text-white">
        <p className="mx-auto max-w-md font-titulo text-3xl font-extrabold">MurlotApp</p>
      </header>
      <main id="contenido" className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 text-tinta">
        <h1 className="flex items-center gap-2 font-titulo text-3xl font-extrabold">
          <Icono nombre="alertas" className="size-8 shrink-0 text-granate" />
          Falta configurar la conexión
        </h1>
        <p className="text-base">
          La app no sabe a qué servidor conectarse. Avisa a quien administra la app.
        </p>
        <div className="rounded-2xl bg-pulpa p-4 text-base">
          <p className="font-semibold">Para quien administra la app:</p>
          <p className="mt-1">
            Agrega las variables <code className="font-semibold">VITE_SUPABASE_URL</code> y{' '}
            <code className="font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code> en Cloudflare Pages (o en{' '}
            <code className="font-semibold">.env.local</code> al trabajar en la computadora) y vuelve a publicar.
          </p>
        </div>
      </main>
    </div>
  )
}
