import { useId, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Seccion } from '../../components/Seccion'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'
import { CampoCasilla, CampoOpciones } from './Campos'
import { actualizarCentro, textoONulo } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { DIAS_SEMANA, type CentroCatalogo, type SocioCentro } from './tipos'

interface Props {
  cliente: SupabaseClient
  centro: CentroCatalogo
  /** Los que se pueden asignar al centro. */
  socios?: readonly SocioCentro[]
  /** Dirección de red elige el socio; a los demás solo se les dice cuál es. */
  puedeSocio?: boolean
  alGuardar: (centro: CentroCatalogo) => void
  /** Falso si la persona está usando otra parte de la pantalla: solo hay un botón amarillo a la vez. */
  principal?: boolean
}

/** El nombre técnico de la zona, en palabras. */
const ZONAS: Record<string, string> = { 'America/Mexico_City': 'hora del centro de México' }

/**
 * Edición de los datos del centro (RF-ADM-01).
 * SUPUESTO: no hay alta de centros desde la app: la base solo acepta los cinco códigos de la red
 * (CDMX, VER, VCZ, TET, COL) y ya existen. El código y la zona horaria no se editan aquí.
 */
export function DatosCentroFormulario({ cliente, centro, socios = [], puedeSocio = false, alGuardar, principal = true }: Props) {
  const id = useId()
  const [nombre, setNombre] = useState(centro.nombre)
  const [estado, setEstado] = useState(centro.estado ?? '')
  const [municipio, setMunicipio] = useState(centro.municipio ?? '')
  const [fechaArranque, setFechaArranque] = useState(centro.fecha_arranque?.slice(0, 10) ?? '')
  const [diaConteo, setDiaConteo] = useState(centro.dia_conteo)
  const [activo, setActivo] = useState(centro.activo)
  const [socioId, setSocioId] = useState(centro.socio_id)
  const [faltaNombre, setFaltaNombre] = useState(false)
  const [fechaInvalida, setFechaInvalida] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [tocado, setTocado] = useState(false)
  /** Cuenta los cambios: si sube mientras se guarda, lo último que se escribió todavía no está guardado. */
  const cambios = useRef(0)
  useSinGuardar(tocado)
  // SUPUESTO: ningún centro se da de alta con más de dos años de anticipación.
  const anioMaximo = Number(fechaHoyMexico().slice(0, 4)) + 2

  const alCambiar = () => {
    cambios.current += 1
    setTocado(true)
    setExito(null)
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setExito(null)
    const nombreLimpio = nombre.trim()
    setFaltaNombre(nombreLimpio === '')
    // Una fecha a medio escribir llega vacía: sin esta revisión, guardar borraría la que ya estaba.
    // Un año mal escrito (0026 o 2062) contaría faltantes de más o apagaría los avisos.
    const campoFecha = evento.currentTarget.elements.namedItem('fecha_arranque')
    const v = campoFecha instanceof HTMLInputElement ? campoFecha.validity : null
    const invalida = v !== null && (v.badInput || v.rangeUnderflow || v.rangeOverflow)
    setFechaInvalida(invalida)
    if (nombreLimpio === '' || invalida) {
      setError(null)
      document.getElementById(`${id}-${nombreLimpio === '' ? 'nombre' : 'arranque'}`)?.focus()
      return
    }
    const enviados = cambios.current
    setGuardando(true)
    setError(null)
    try {
      const nuevo = await actualizarCentro(cliente, centro.id, {
        nombre: nombreLimpio,
        estado: textoONulo(estado),
        municipio: textoONulo(municipio),
        activo,
        fecha_arranque: textoONulo(fechaArranque),
        ...(diaConteo === undefined ? {} : { dia_conteo: diaConteo }),
        ...(puedeSocio && socioId !== centro.socio_id ? { socio_id: socioId } : {}),
      })
      alGuardar(nuevo)
      if (cambios.current === enviados) {
        setTocado(false)
        setExito('Guardamos los datos del centro.')
      } else {
        setExito('Guardamos los datos del centro. Falta guardar lo que cambiaste después.')
      }
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  const socioActual = socios.find((s) => s.id === centro.socio_id)

  return (
    <Seccion titulo="Datos del centro" detalle={`Código ${centro.codigo}, ${ZONAS[centro.zona_horaria] ?? `zona horaria ${centro.zona_horaria}`}`}>
      <form onSubmit={guardar} onChange={alCambiar} noValidate className="flex flex-col gap-4" aria-label="Datos del centro">
        <div className="grid gap-4 md:grid-cols-3">
          <CampoTexto
            id={`${id}-nombre`}
            etiqueta="Nombre"
            obligatorio
            tamano="normal"
            valor={nombre}
            onCambio={setNombre}
            errores={faltaNombre ? ['Escribe el nombre del centro.'] : []}
            maxLength={80}
          />
          <CampoTexto id={`${id}-estado`} etiqueta="Estado" tamano="normal" valor={estado} onCambio={setEstado} maxLength={60} />
          <CampoTexto id={`${id}-municipio`} etiqueta="Municipio" tamano="normal" valor={municipio} onCambio={setMunicipio} maxLength={80} />
        </div>
        <div className="md:max-w-md">
          <CampoTexto
            id={`${id}-arranque`}
            etiqueta="Fecha de arranque"
            tipo="fecha"
            tamano="normal"
            name="fecha_arranque"
            min="2026-01-01"
            max={`${anioMaximo}-12-31`}
            valor={fechaArranque}
            onCambio={setFechaArranque}
            errores={fechaInvalida ? [`Escribe la fecha completa, entre 2026 y ${anioMaximo}, o bórrala.`] : []}
            ayuda="Desde este día se cuentan las rutinas y se avisa si faltan. Vacía: desde la primera rutina capturada."
          />
        </div>
        {diaConteo === undefined ? null : (
          <div className="md:max-w-md">
            <CampoOpciones
              id={`${id}-conteo`}
              etiqueta="Día de conteo de la bodega"
              obligatorio
              value={diaConteo}
              onChange={(e) => setDiaConteo(Number(e.target.value))}
              ayuda="Ese día la app recuerda contar la bodega."
            >
              {DIAS_SEMANA.map((d) => (
                <option key={d.valor} value={d.valor}>
                  {d.nombre}
                </option>
              ))}
            </CampoOpciones>
          </div>
        )}
        {puedeSocio ? (
          <div className="md:max-w-md">
            <CampoOpciones
              id={`${id}-socio`}
              etiqueta="Socio"
              value={socioId ?? ''}
              onChange={(e) => setSocioId(e.target.value || null)}
              ayuda="En el portal ve las semanas ya firmadas de este centro, con los datos que le enciendas en Clientes. Si lo cambias, el anterior deja de verlas."
            >
              <option value="">Sin socio</option>
              {/* El que ya tiene, aunque no venga en la lista: así no se cambia sin querer. */}
              {centro.socio_id && !socioActual ? <option value={centro.socio_id}>Otra organización</option> : null}
              {socios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.activa ? s.nombre : `${s.nombre} (inactivo)`}
                </option>
              ))}
            </CampoOpciones>
          </div>
        ) : (
          <p className="text-base wrap-anywhere">
            <span className="font-bold">Socio:</span> {socioActual?.nombre ?? (centro.socio_id ? 'otra organización' : 'sin asignar')} (lo cambia Dirección)
          </p>
        )}
        <CampoCasilla etiqueta="Centro activo" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
        <AvisosGuardado error={error} exito={exito} />
        <Boton
          type="submit"
          variante={tocado && principal ? 'primario' : 'secundario'}
          className="max-sm:w-full sm:self-start"
          ocupado={guardando}
          textoOcupado="Guardando…"
        >
          Guardar datos del centro
        </Boton>
      </form>
    </Seccion>
  )
}
