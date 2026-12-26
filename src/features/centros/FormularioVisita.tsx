import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { MensajeCampo } from '../../components/MensajeCampo'
import { avisoDiasOtraGranja, diasDesdeOtraGranja, haceDias, type OtraGranja } from '../../lib/dominio/visitasCentro'
import { encolarVisita, useVisitasCentro } from '../../lib/offline/visitasCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { nuevoId } from './captura/logica'
import { horaDe } from './formatoHora'
import { useCatalogoActivo } from './useCatalogoActivo'

const SI_NO = [
  { valor: 'si', etiqueta: 'Sí' },
  { valor: 'no', etiqueta: 'No' },
]

/** Registrar una visita al centro (RF-CEN-19). Solo lo necesario: ni teléfono, ni identificación, ni placas, ni foto. */
export function FormularioVisita() {
  const { centro, aviso } = useCatalogoActivo()
  if (aviso || !centro) return <>{aviso}</>
  return <Formulario key={centro.id} centro={centro} />
}

function Formulario({ centro }: { centro: CentroResumen }) {
  const { sesion, persona } = useSesion()
  const navegar = useNavigate()
  const id = useId()
  const pie = useRef<HTMLDivElement>(null)
  useMargenBarra(pie, 'abajo')
  const [visitaId] = useState(nuevoId)
  // La hora de entrada es la de abrir el formulario.
  const [entroEn] = useState(() => new Date().toISOString())
  const hoy = fechaHoyMexico(new Date(entroEn))
  const { diasOtraGranja } = useVisitasCentro(centro.id, hoy)
  const [nombre, setNombre] = useState('')
  const [vieneDe, setVieneDe] = useState('')
  const [otraGranja, setOtraGranja] = useState<OtraGranja | null>(null)
  const [ultimaGranja, setUltimaGranja] = useState('')
  const [ultimaEl, setUltimaEl] = useState('')
  const [desinfeccion, setDesinfeccion] = useState<'si' | 'no' | null>(null)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const [intentado, setIntentado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const primero = useRef<HTMLInputElement>(null)
  useEffect(() => primero.current?.focus({ preventScroll: true }), [])

  const estuvo = otraGranja === 'si'
  const fechaBien = /^\d{4}-\d{2}-\d{2}$/.test(ultimaEl) && ultimaEl <= hoy
  const dias = estuvo && fechaBien ? diasDesdeOtraGranja({ entro_en: entroEn, ultima_granja_el: ultimaEl }) : null
  const pideMas = avisoDiasOtraGranja(dias, diasOtraGranja)
  /** En el orden de la pantalla. */
  const errores: [campo: string, mensaje: string | false][] = [
    ['nombre', !nombre.trim() && 'Escribe el nombre.'],
    ['viene', !vieneDe.trim() && 'Escribe de dónde viene.'],
    ['otra', otraGranja === null && 'Elige una respuesta.'],
    ['dia', estuvo && !fechaBien && (ultimaEl ? 'El día no puede ser después de hoy.' : 'Pon el día. Si no lo sabe, elige «No sabe».')],
    ['desinfeccion', desinfeccion === null && 'Elige una respuesta.'],
  ]
  const erroresDe = (campo: string) => (intentado ? errores.flatMap(([c, m]) => (c === campo && m ? [m] : [])) : [])

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (guardando) return
    setIntentado(true)
    setFallo(false)
    const malo = errores.find(([, m]) => m)
    if (malo) {
      document.getElementById(`${id}-${malo[0]}`)?.focus()
      return
    }
    setGuardando(true)
    try {
      await encolarVisita(
        {
          id: visitaId,
          centro_id: centro.id,
          nombre,
          viene_de: vieneDe,
          otra_granja: otraGranja!,
          ultima_granja: ultimaGranja || null,
          ultima_granja_el: ultimaEl || null,
          desinfeccion: desinfeccion === 'si',
          entro_en: entroEn,
        },
        sesion?.user?.id ?? persona?.id ?? null,
      )
    } catch {
      setFallo(true)
      setGuardando(false)
      return
    }
    // `replace`: «atrás» en el celular no regresa a un formulario ya guardado.
    void navegar('/centros/visitas', { replace: true, state: { visita: true } })
  }

  return (
    <form noValidate onSubmit={(e) => void guardar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-6 pb-24">
      <p className="font-titulo text-xl font-extrabold text-noche">Entró a las {horaDe(entroEn)}</p>
      <CampoTexto
        ref={primero}
        id={`${id}-nombre`}
        etiqueta="Nombre"
        obligatorio
        maxLength={80}
        autoComplete="off"
        ayuda="Solo el nombre. No pidas identificación ni teléfono."
        valor={nombre}
        onCambio={setNombre}
        errores={erroresDe('nombre')}
      />
      <CampoTexto
        id={`${id}-viene`}
        etiqueta="¿De dónde viene?"
        obligatorio
        maxLength={80}
        autoComplete="off"
        ayuda="Por ejemplo: la empresa o el pueblo."
        valor={vieneDe}
        onCambio={setVieneDe}
        errores={erroresDe('viene')}
      />
      <CampoEleccion
        id={`${id}-otra`}
        etiqueta="¿Estuvo en otra granja con aves?"
        modo="una"
        obligatorio
        opciones={[...SI_NO, { valor: 'no_sabe', etiqueta: 'No sabe' }]}
        valor={otraGranja}
        onCambio={(v) => setOtraGranja(v as OtraGranja)}
        errores={erroresDe('otra')}
      />
      {estuvo ? (
        <>
          <CampoTexto id={`${id}-cual`} etiqueta="¿Cuál?" maxLength={80} autoComplete="off" valor={ultimaGranja} onCambio={setUltimaGranja} />
          <CampoTexto
            id={`${id}-dia`}
            etiqueta="¿Qué día fue la última vez?"
            tipo="fecha"
            obligatorio
            max={hoy}
            valor={ultimaEl}
            onCambio={setUltimaEl}
            errores={erroresDe('dia')}
          />
        </>
      ) : null}
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {dias === null ? null : <p className="text-lg leading-snug">Fue {haceDias(dias)}.</p>}
        {pideMas ? <Aviso tipo="info" tamano="captura" titulo={pideMas} /> : null}
      </div>
      <CampoEleccion
        id={`${id}-desinfeccion`}
        etiqueta="¿Se desinfectó al entrar?"
        modo="una"
        obligatorio
        enLinea
        opciones={SI_NO}
        valor={desinfeccion}
        onCambio={(v) => setDesinfeccion(v as 'si' | 'no')}
        errores={erroresDe('desinfeccion')}
      />
      <div ref={pie} className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-linea bg-costal pb-[env(safe-area-inset-bottom)] data-alta:static data-alta:-mx-4">
        <div className="mx-auto flex max-w-xl flex-col gap-2 px-4 pt-3 pb-4">
          <MensajeCampo id={`${id}-fallo`} tipo="error" mensajes={fallo ? ['No se pudo guardar en tu celular. Inténtalo de nuevo.'] : []} />
          <Boton type="submit" tamano="captura" ancho ocupado={guardando} textoOcupado="Guardando…">
            Guardar entrada
          </Boton>
        </div>
      </div>
    </form>
  )
}
