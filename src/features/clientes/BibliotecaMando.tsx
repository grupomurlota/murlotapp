import { useCallback, useRef, useState, type MouseEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { BotonPdf } from '../../components/BotonPdf'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { clasesBoton } from '../../components/estilosBoton'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { bajarPdf } from '../portal/guardados'
import { TIPOS_DOCUMENTO } from '../portal/tiposPortal'
import { cambiarPublicacion, listarDocumentos, puedeEditarBiblioteca, type DocumentoBiblioteca } from './datosBiblioteca'
import { PAQUETES, TIPOS_CLIENTE, mensajeErrorClientes } from './datosClientes'
import { FormularioDocumento } from './FormularioDocumento'

/** Con menos, se encuentran de un vistazo. */
const MINIMO_PARA_BUSCAR = 8
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

type Accion = 'publicar' | 'retirar' | 'mostrar'
/** Lo que está abierto. Una cosa a la vez: un solo botón amarillo y nada escrito se pierde. */
type Modo = { tipo: 'nuevo' } | { tipo: 'editar' | Accion; id: string }

const ACCIONES: Record<Accion, { boton: string; pregunta: string; confirmar: string; ocupado: string; listo: string; cambio: () => Parameters<typeof cambiarPublicacion>[2] }> = {
  publicar: { boton: 'Publicar', pregunta: '¿Publicar', confirmar: 'Sí, publicar', ocupado: 'Publicando…', listo: 'Publicamos', cambio: () => ({ publicado_en: new Date().toISOString() }) },
  retirar: { boton: 'Retirar', pregunta: '¿Retirar', confirmar: 'Sí, retirar', ocupado: 'Retirando…', listo: 'Retiramos', cambio: () => ({ retirado_en: new Date().toISOString() }) },
  mostrar: { boton: 'Volver a mostrar', pregunta: '¿Volver a mostrar', confirmar: 'Sí, mostrar', ocupado: 'Guardando…', listo: 'Los clientes ya ven otra vez', cambio: () => ({ retirado_en: null }) },
}

const accionDe = (d: DocumentoBiblioteca): Accion => (d.retirado_en ? 'mostrar' : d.publicado_en ? 'retirar' : 'publicar')

function quienes(d: DocumentoBiblioteca): string {
  return d.audiencia
    .map((t) => (t === 'productor' && d.paquetes.length > 0 ? `${TIPOS_CLIENTE[t]} (${d.paquetes.map((p) => PAQUETES[p]).join(', ')})` : TIPOS_CLIENTE[t]))
    .join(', ')
}

/** Biblioteca de los clientes: subir, publicar, reemplazar y retirar documentos. Quien no la edita ve lo publicado. */
export function BibliotecaMando({ cliente }: { cliente: SupabaseClient }) {
  const { membresias } = useSesion()
  const puedeEditar = puedeEditarBiblioteca(membresias)
  const cargar = useCallback(() => listarDocumentos(cliente), [cliente])
  const { datos, error: errorCarga, recargar, fijar } = useCarga(cargar)
  const [modo, setModo] = useState<Modo | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const disparador = useRef<HTMLElement | null>(null)

  if (!datos) return errorCarga ? <ErrorCarga mensaje={errorCarga} alReintentar={recargar} /> : <Cargando texto="Cargando documentos…" />

  const abrir = (nuevo: Modo) => (evento: MouseEvent<HTMLButtonElement>) => {
    disparador.current = evento.currentTarget
    setError(null)
    setExito(null)
    setModo(nuevo)
  }
  const cancelar = () => setModo(null)
  const poner = (d: DocumentoBiblioteca, listo: string) => {
    fijar((todos) => [...(todos ?? []).filter((x) => x.id !== d.id), d].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es-MX')))
    setModo(null)
    setExito(listo)
  }

  async function hacer(d: DocumentoBiblioteca, accion: Accion) {
    setOcupado(true)
    setError(null)
    try {
      poner(await cambiarPublicacion(cliente, d.id, ACCIONES[accion].cambio()), `${ACCIONES[accion].listo} «${d.titulo}».`)
    } catch (e) {
      setError(mensajeErrorClientes(e))
    } finally {
      setOcupado(false)
    }
  }

  const renglon = (d: DocumentoBiblioteca) => {
    if (modo?.tipo === 'editar' && modo.id === d.id) {
      return (
        <li key={d.id} className="py-2">
          <FormularioDocumento cliente={cliente} documento={d} alGuardar={(g) => poner(g, 'Guardamos los cambios.')} alCancelar={cancelar} disparador={disparador} />
        </li>
      )
    }
    const accion = accionDe(d)
    const textos = ACCIONES[accion]
    const preguntando = modo?.tipo === accion && modo.id === d.id
    const fecha = d.publicado_en ? ` del ${fechaConAnio(fechaHoyMexico(new Date(d.publicado_en)))}` : ''
    return (
      <FilaLista key={d.id} titulo={d.titulo} nivel={3} detalle={`${TIPOS_DOCUMENTO[d.tipo]}, versión ${d.version}${fecha}`} masDetalle={`Para: ${quienes(d)}`}>
        {d.texto ? (
          <details>
            <summary className="min-h-12 cursor-pointer content-center text-base font-bold text-enlace underline underline-offset-4">
              Leer <span className="sr-only">{d.titulo}</span>
            </summary>
            <p className="max-w-prose py-2 text-base whitespace-pre-line wrap-anywhere">{d.texto}</p>
          </details>
        ) : null}
        <div hidden={preguntando} className="flex flex-wrap items-start gap-x-6">
          {d.archivo ? <BotonPdf key={d.archivo} titulo={d.titulo} obtener={() => bajarPdf(cliente, d.archivo!)} /> : null}
          {d.enlace ? (
            <a href={d.enlace} target="_blank" rel="noopener noreferrer" className={clasesBoton({ variante: 'enlace' })}>
              <span>
                Abrir <span className="sr-only">{d.titulo}</span>
              </span>
            </a>
          ) : null}
          {puedeEditar ? (
            <>
              <Boton variante="enlace" disabled={modo !== null} onClick={abrir({ tipo: 'editar', id: d.id })} aria-label={`Editar ${d.titulo}`}>
                Editar
              </Boton>
              <Boton variante="enlace" disabled={modo !== null} onClick={abrir({ tipo: accion, id: d.id })} aria-label={`${textos.boton} ${d.titulo}`}>
                {textos.boton}
              </Boton>
            </>
          ) : null}
        </div>
        {preguntando ? (
          <Confirmar
            pregunta={`${textos.pregunta} «${d.titulo}»?`}
            textoConfirmar={textos.confirmar}
            textoOcupado={textos.ocupado}
            peligro={accion === 'retirar'}
            ocupado={ocupado}
            error={error}
            alConfirmar={() => void hacer(d, accion)}
            alCancelar={cancelar}
            disparador={disparador}
          >
            {accion === 'retirar' ? 'Los clientes dejan de verlo. Quien lo guardó en su celular lo pierde al abrir la app con señal.' : `Lo verán los clientes de este tipo: ${quienes(d)}.`}
          </Confirmar>
        ) : null}
      </FilaLista>
    )
  }

  const vistos = datos.filter((d) => modo !== null && 'id' in modo && modo.id === d.id ? true : simple(`${d.titulo} ${TIPOS_DOCUMENTO[d.tipo]} ${quienes(d)}`).includes(simple(busca)))
  const partes: [string, DocumentoBiblioteca[]][] = [
    ['Borradores', vistos.filter((d) => accionDe(d) === 'publicar')],
    ['Publicados', vistos.filter((d) => accionDe(d) === 'retirar')],
    ['Retirados', vistos.filter((d) => accionDe(d) === 'mostrar')],
  ]

  return (
    <div className="flex flex-col gap-6">
      {errorCarga ? <ErrorCarga mensaje={errorCarga} alReintentar={recargar} /> : null}
      <AvisosGuardado error={null} exito={exito} />
      {puedeEditar ? (
        <div hidden={modo?.tipo === 'nuevo'}>
          <Boton variante={modo === null ? 'primario' : 'secundario'} disabled={modo !== null} onClick={abrir({ tipo: 'nuevo' })}>
            <Icono nombre="sumar" className="size-5" />
            Agregar documento
          </Boton>
        </div>
      ) : null}
      {modo?.tipo === 'nuevo' ? (
        <FormularioDocumento cliente={cliente} alGuardar={(g) => poner(g, `Guardamos el borrador de «${g.titulo}». Publícalo cuando esté listo.`)} alCancelar={cancelar} disparador={disparador} />
      ) : null}
      {datos.length >= MINIMO_PARA_BUSCAR ? (
        <div className="md:max-w-md">
          <CampoTexto id="buscar-documento" etiqueta="Buscar un documento" tipo="busqueda" obligatorio tamano="normal" valor={busca} onCambio={setBusca} autoComplete="off" />
        </div>
      ) : null}
      {datos.length === 0 ? (
        modo ? null : (
          <EstadoVacio vacia nota="Aún no hay documentos" detalle={puedeEditar ? 'Agrega el primero. Los clientes lo ven cuando lo publiques.' : 'Los publican Dirección, el MVZ, Comercial y el Administrador de la app.'} />
        )
      ) : vistos.length === 0 ? (
        <EstadoVacio nota="Ningún documento coincide con lo que buscas" detalle="Prueba con otra palabra del título." />
      ) : (
        partes.map(([titulo, lista]) =>
          lista.length > 0 ? (
            <Seccion key={titulo} titulo={titulo}>
              <ListaFilas aria-label={titulo}>{lista.map(renglon)}</ListaFilas>
            </Seccion>
          ) : null,
        )
      )}
    </div>
  )
}
