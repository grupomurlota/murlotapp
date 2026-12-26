import { useEffect, useId, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { BotonPdf } from '../../components/BotonPdf'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { MensajeCampo } from '../../components/MensajeCampo'
import { clasesBoton } from '../../components/estilosBoton'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { idiomaActual, m, t } from '../../lib/idioma/idioma'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { usePortal, useRevisarPortal } from './contextoPortal'
import { bajarPdf, guardarPdf, leerGuardados, leerPdf, ponerAlDia, quitarPdf, type BibliotecaGuardada } from './guardados'
import { TIPOS_DOCUMENTO, type DocumentoPortal } from './tiposPortal'

/** Con menos, se encuentran de un vistazo. */
const MINIMO_PARA_BUSCAR = 8
const simple = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Biblioteca del cliente: lo publicado para su organización, y lo que guardó para leer sin señal. Sin botón amarillo. */
export function PaginaBiblioteca() {
  const { cliente, sesion } = useSesion()
  const { organizacion } = usePortal()
  if (!cliente || !sesion) return null
  return <Biblioteca key={organizacion.id} cliente={cliente} uid={sesion.user.id} org={organizacion.id} />
}

interface Props {
  cliente: SupabaseClient
  uid: string
  org: string
}

/** Primero lo que hay en el celular; la lista de la base lo reemplaza. */
function useBiblioteca({ cliente, uid, org }: Props) {
  const revisar = useRevisarPortal()
  // Al volver la señal se pide otra vez.
  const enLinea = useEnLinea()
  const [biblioteca, setBiblioteca] = useState<BibliotecaGuardada | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'alDia' | 'fallo'>('cargando')
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let activo = true
    const cargar = async () => {
      const guardada = await leerGuardados(uid, org)
      if (activo) setBiblioteca((b) => (b?.documentos ? b : guardada))
      if (!enLinea) return
      const { data, error } = await cliente.rpc('portal_biblioteca', { p_org: org })
      if (error?.code === '42501') void revisar()
      if (error) throw error
      const nueva = await ponerAlDia(uid, org, (data ?? []) as DocumentoPortal[])
      if (!activo) return
      setBiblioteca(nueva)
      setEstado('alDia')
    }
    cargar().catch(() => {
      if (activo) setEstado('fallo')
    })
    return () => {
      activo = false
    }
  }, [cliente, uid, org, revisar, enLinea, intento])

  return {
    biblioteca,
    estado: enLinea ? estado : ('sinSenal' as const),
    recargar: () => {
      setEstado('cargando')
      setIntento((n) => n + 1)
    },
    /** Después de guardar o quitar un PDF. */
    alGuardar: (archivo: string, guardado: boolean) =>
      setBiblioteca((b) => b && { ...b, pdf: guardado ? [...b.pdf, archivo] : b.pdf.filter((r) => r !== archivo), porRenovar: b.porRenovar.filter((d) => !archivo.startsWith(d)) }),
  }
}

function Biblioteca(props: Props) {
  const { biblioteca, estado, recargar, alGuardar } = useBiblioteca(props)
  const [busca, setBusca] = useState('')
  const sinSenal = estado === 'sinSenal'
  /** Sin la base solo se ve lo que sí se puede leer. */
  const soloGuardado = sinSenal || estado === 'fallo'
  const documentos = biblioteca?.documentos?.filter((d) => !soloGuardado || d.texto || (d.archivo && biblioteca.pdf.includes(d.archivo)))
  const hay = documentos !== undefined && documentos.length > 0
  const conBuscador = busca !== '' || (documentos?.length ?? 0) >= MINIMO_PARA_BUSCAR
  const vistos = documentos?.filter((d) => simple(`${d.titulo} ${d.resumen ?? ''} ${t(TIPOS_DOCUMENTO[d.tipo] ?? '')}`).includes(simple(busca))) ?? []

  if (!biblioteca || (estado === 'cargando' && !hay)) return <Cargando />
  return (
    <div className="flex flex-col gap-5">
      {estado === 'fallo' ? (
        <Aviso
          tipo="error"
          accion={
            <Boton variante="enlace" onClick={recargar}>
              {t('Intentar otra vez')}
            </Boton>
          }
        >
          {t('No pudimos traer su biblioteca.')}
          {hay ? ` ${t('Mientras, aquí está lo que puede leer sin señal.')}` : ''}
        </Aviso>
      ) : sinSenal && !hay ? (
        <Aviso tipo="info" icono="sinSenal">
          {t('No tiene documentos guardados en este celular. Su biblioteca aparece cuando vuelva la señal.')}
        </Aviso>
      ) : hay ? (
        sinSenal || documentos.some((d) => d.archivo) ? (
          <p className="text-lg leading-snug">{sinSenal ? t('Esto es lo que puede leer sin señal.') : t('Guarde los que quiera leer sin señal.')}</p>
        ) : null
      ) : (
        <EstadoVacio vacia nota={t('Aún no hay documentos')} detalle={t('Cuando publiquemos uno para usted, lo verá aquí.')} />
      )}
      {hay && idiomaActual() === 'en' ? <p className="text-lg leading-snug">{t('Cada documento está en el idioma en que se escribió.')}</p> : null}
      {hay && conBuscador ? (
        <CampoTexto id="buscar-documento" etiqueta={t('Buscar un documento')} tipo="busqueda" obligatorio valor={busca} onCambio={setBusca} autoComplete="off" />
      ) : null}
      {hay && vistos.length === 0 ? (
        <EstadoVacio nota={t('Ningún documento coincide con lo que busca')} detalle={t('Pruebe con otra palabra del título.')} />
      ) : hay ? (
        <ListaFilas fuerte aria-label={t('Documentos')}>
          {vistos.map((d) => (
            <Documento
              key={d.id}
              {...props}
              documento={d}
              guardado={d.archivo !== null && biblioteca.pdf.includes(d.archivo)}
              porRenovar={biblioteca.porRenovar.includes(d.id)}
              soloGuardado={soloGuardado}
              alGuardar={alGuardar}
            />
          ))}
        </ListaFilas>
      ) : null}
    </div>
  )
}

interface PropsDocumento extends Props {
  documento: DocumentoPortal
  guardado: boolean
  porRenovar: boolean
  soloGuardado: boolean
  alGuardar: (archivo: string, guardado: boolean) => void
}

function Documento({ documento: d, cliente, uid, org, guardado, porRenovar, soloGuardado, alGuardar }: PropsDocumento) {
  const [abierto, setAbierto] = useState(false)
  const comunes = {
    titulo: d.titulo,
    detalle: t('{tipo}, versión {version} del {fecha}', {
      tipo: t(TIPOS_DOCUMENTO[d.tipo] ?? m('Documento')),
      version: d.version,
      fecha: fechaConAnio(fechaHoyMexico(new Date(d.publicado_en))),
    }),
    masDetalle: d.resumen,
  }
  if (d.texto) {
    return (
      <FilaLista {...comunes} alTocar={() => setAbierto(!abierto)} abierta={abierto}>
        <p className="text-lg leading-normal wrap-anywhere whitespace-pre-line">{d.texto}</p>
      </FilaLista>
    )
  }
  return (
    <FilaLista {...comunes} nivel={2}>
      {d.archivo ? (
        <div className="flex flex-wrap items-start gap-x-6">
          <BotonPdf key={d.archivo} titulo={d.titulo} usted tamano="captura" obtener={async () => (await leerPdf(uid, org, d.archivo!)) ?? bajarPdf(cliente, d.archivo!)} />
          <Guardar {...{ cliente, uid, org, guardado, porRenovar, soloGuardado, alGuardar }} titulo={d.titulo} archivo={d.archivo} />
        </div>
      ) : (
        <a href={d.enlace ?? undefined} target="_blank" rel="noopener noreferrer" className={clasesBoton({ variante: 'enlace', tamano: 'captura' })}>
          <span>
            {d.tipo === 'video' ? t('Ver el video') : t('Abrir el enlace')} <span className="sr-only">{d.titulo}</span>
          </span>
        </a>
      )}
    </FilaLista>
  )
}

function Guardar({ cliente, uid, org, titulo, archivo, guardado, porRenovar, soloGuardado, alGuardar }: Omit<PropsDocumento, 'documento'> & { titulo: string; archivo: string }) {
  const id = useId()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(false)

  async function cambiar() {
    setOcupado(true)
    setError(false)
    try {
      if (guardado) await quitarPdf(uid, org, archivo)
      else await guardarPdf(uid, org, archivo, await bajarPdf(cliente, archivo))
      alGuardar(archivo, !guardado)
    } catch {
      setError(true)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      {/* Sin la base no se ofrece quitarlo: no podría volver a guardarlo. */}
      {soloGuardado ? null : (
        <Boton variante="enlace" tamano="captura" ocupado={ocupado} textoOcupado={guardado ? t('Quitando…') : t('Guardando…')} onClick={() => void cambiar()}>
          <span>
            {guardado ? t('Quitar de este celular') : t('Guardar para leer sin señal')} <span className="sr-only">{titulo}</span>
          </span>
        </Boton>
      )}
      <div role="status" className="basis-full empty:absolute">
        {guardado ? <Insignia estado="completo" texto={t('Guardado en este celular')} /> : null}
        {porRenovar && !guardado ? <p className="text-lg leading-snug">{t('Hay una versión nueva. Guárdela otra vez para leerla sin señal.')}</p> : null}
      </div>
      <MensajeCampo
        id={`${id}-error`}
        tipo="error"
        mensajes={error ? [guardado ? t('No pudimos quitarlo. Intente otra vez.') : t('No pudimos guardarlo. Revise su señal y el espacio de su celular, e intente otra vez.')] : []}
      />
    </>
  )
}
