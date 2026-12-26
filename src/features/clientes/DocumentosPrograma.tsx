import { useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { BotonPdf } from '../../components/BotonPdf'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { MarcoCampo } from '../../components/MarcoCampo'
import { Seccion } from '../../components/Seccion'
import { clasesCampo, describirCampo } from '../../components/estilosCampo'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { CampoOpciones } from '../admin/Campos'
import { nuevoId } from '../centros/captura/logica'
import { bajarPdf } from '../portal/guardados'
import { BUCKET_PROGRAMAS, TIPOS_DOCUMENTO_PROGRAMA, type TipoDocumentoPrograma } from '../portal/programasPortal'
import { problemaPdf, rutaPdf, subirPdf } from './datosBiblioteca'
import { mensajeErrorClientes } from './datosClientes'
import { cambiarPublicacionPrograma, guardarDocumentoPrograma, type DocumentoPrograma, type Edicion } from './datosProgramas'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  programaId: string
  edicion: Edicion
  documentos: DocumentoPrograma[]
  puedeEditar: boolean
}

const SIN_DATOS_PERSONALES = 'No subas documentos con datos personales: nombres, teléfonos, CURP o firmas de beneficiarios.'

/** Qué se le puede hacer a un documento, según cómo está. */
function accionDe(d: DocumentoPrograma) {
  if (d.retirado_en) return { estado: 'Retirado', boton: 'Volver a mostrar', pregunta: '¿Volver a mostrar', confirmar: 'Sí, mostrar', peligro: false, cambio: () => ({ retirado_en: null }), listo: 'El cliente ya ve otra vez' }
  if (d.publicado_en) return { estado: 'Publicado', boton: 'Retirar', pregunta: '¿Retirar', confirmar: 'Sí, retirar', peligro: true, cambio: () => ({ retirado_en: new Date().toISOString() }), listo: 'Retiramos' }
  return { estado: 'Borrador', boton: 'Publicar', pregunta: '¿Publicar', confirmar: 'Sí, publicar', peligro: false, cambio: () => ({ publicado_en: new Date().toISOString() }), listo: 'Publicamos' }
}

/** Los PDF de un programa: subir, publicar, reemplazar y retirar. Lo que se abre va arriba de la lista. */
export function DocumentosPrograma({ documentos, puedeEditar, ...comunes }: Props) {
  const { cliente, edicion } = comunes
  const { abierto, abrir } = edicion
  const elegido = documentos.find((d) => abierto?.endsWith(`:${d.id}`))
  return (
    <Seccion titulo="Documentos">
      {abierto === 'documento:nuevo' || (elegido && abierto === `documento:${elegido.id}`) ? (
        <FormularioDocumentoPrograma key={abierto} {...comunes} documento={elegido} />
      ) : elegido && abierto === `publicacion:${elegido.id}` ? (
        <CambiarPublicacion {...comunes} documento={elegido} />
      ) : null}
      {puedeEditar ? (
        <>
          <p className="max-w-prose text-base">{SIN_DATOS_PERSONALES}</p>
          <div>
            <Boton variante="secundario" disabled={abierto !== null} onClick={abrir('documento:nuevo')}>
              Agregar documento
            </Boton>
          </div>
        </>
      ) : null}
      {documentos.length === 0 ? (
        <p className="text-lg text-tinta-2">Todavía no hay documentos.</p>
      ) : (
        <ListaFilas>
          {documentos.map((d) => {
            const { estado, boton } = accionDe(d)
            const fecha = d.publicado_en ? ` del ${fechaConAnio(fechaHoyMexico(new Date(d.publicado_en)))}` : ''
            return (
              <FilaLista key={d.id} titulo={d.titulo} nivel={3} detalle={`${TIPOS_DOCUMENTO_PROGRAMA[d.tipo]}, versión ${d.version}${fecha}`} masDetalle={estado}>
                <div className="flex flex-wrap items-start gap-x-6">
                  <BotonPdf key={d.archivo} titulo={d.titulo} obtener={() => bajarPdf(cliente, d.archivo, BUCKET_PROGRAMAS)} />
                  {puedeEditar ? (
                    <>
                      <Boton variante="enlace" disabled={abierto !== null} onClick={abrir(`documento:${d.id}`)} aria-label={`Editar ${d.titulo}`}>
                        Editar
                      </Boton>
                      <Boton variante="enlace" disabled={abierto !== null} onClick={abrir(`publicacion:${d.id}`)} aria-label={`${boton} ${d.titulo}`}>
                        {boton}
                      </Boton>
                    </>
                  ) : null}
                </div>
              </FilaLista>
            )
          })}
        </ListaFilas>
      )}
    </Seccion>
  )
}

type Comunes = Omit<Props, 'documentos' | 'puedeEditar'>

function CambiarPublicacion({ cliente, edicion, documento: d }: Comunes & { documento: DocumentoPrograma }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const accion = accionDe(d)

  async function cambiar() {
    setOcupado(true)
    setError(null)
    try {
      await cambiarPublicacionPrograma(cliente, d.id, accion.cambio())
      edicion.listo(`${accion.listo} «${d.titulo}».`)
    } catch (e) {
      setError(mensajeErrorClientes(e))
      setOcupado(false)
    }
  }

  return (
    <Confirmar
      pregunta={`${accion.pregunta} «${d.titulo}»?`}
      textoConfirmar={accion.confirmar}
      peligro={accion.peligro}
      ocupado={ocupado}
      error={error}
      alConfirmar={() => void cambiar()}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      {accion.peligro ? 'El cliente deja de verlo.' : 'Lo verán todas las cuentas de este cliente. Revisa que no lleve datos personales.'}
    </Confirmar>
  )
}

type Campo = 'titulo' | 'tipo' | 'archivo'
const CAMPOS: readonly Campo[] = ['titulo', 'tipo', 'archivo']

/** Uno nuevo queda en borrador; cambiar el PDF crea otra versión. */
function FormularioDocumentoPrograma({ cliente, programaId, edicion, documento }: Comunes & { documento?: DocumentoPrograma }) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [titulo, setTitulo] = useState(documento?.titulo ?? '')
  const [tipo, setTipo] = useState<TipoDocumentoPrograma | ''>(documento?.tipo ?? '')
  const [pdf, setPdf] = useState<File | null>(null)
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  /** El que ya subió, si después falló guardar el documento: al reintentar no se sube otra vez. */
  const subido = useRef<{ pdf: File; version: number } | null>(null)
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])

  function preparar() {
    const mal: typeof errores = {}
    if (titulo.trim() === '') mal.titulo = 'Escribe el título.'
    if (tipo === '') mal.tipo = 'Elige qué es.'
    if (pdf || !documento) mal.archivo = problemaPdf(pdf) ?? undefined
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero || tipo === '') {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const idDocumento = documento?.id ?? nuevo
    const carpeta = `${programaId}/${idDocumento}`
    return async () => {
      if (pdf && subido.current?.pdf !== pdf) {
        const desde = Math.max(subido.current?.version ?? 0, documento?.version ?? 0) + 1
        subido.current = { pdf, version: await subirPdf(cliente, carpeta, desde, pdf, BUCKET_PROGRAMAS) }
      }
      const archivo = pdf && subido.current ? { version: subido.current.version, archivo: rutaPdf(carpeta, subido.current.version) } : null
      await guardarDocumentoPrograma(cliente, programaId, idDocumento, { titulo: titulo.trim(), tipo }, archivo, !documento)
      edicion.listo(documento ? 'Guardamos los cambios del documento.' : `Guardamos el borrador de «${titulo.trim()}». Publícalo cuando esté listo.`)
    }
  }

  const ayudaPdf = documento ? 'Elige uno solo si vas a reemplazar el actual. Máximo 10 MB.' : 'Máximo 10 MB.'
  return (
    <MarcoFormulario
      titulo={documento ? 'Editar documento' : 'Nuevo documento'}
      textoGuardar={documento ? 'Guardar cambios' : 'Guardar borrador'}
      preparar={preparar}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      <p className="max-w-prose text-base">
        {documento?.publicado_en && !documento.retirado_en ? 'Está publicado: el cliente ve los cambios en cuanto los guardes.' : 'Por ahora el cliente no lo ve.'} {SIN_DATOS_PERSONALES}
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto id={`${id}-titulo`} etiqueta="Título" obligatorio tamano="normal" valor={titulo} onCambio={setTitulo} errores={deCampo('titulo')} autoComplete="off" maxLength={200} />
        <CampoOpciones id={`${id}-tipo`} etiqueta="Qué es" obligatorio value={tipo} onChange={(e) => setTipo(e.target.value as TipoDocumentoPrograma | '')} errores={deCampo('tipo')}>
          <option value="">Elige una opción</option>
          {Object.entries(TIPOS_DOCUMENTO_PROGRAMA).map(([valor, etiqueta]) => (
            <option key={valor} value={valor}>
              {etiqueta}
            </option>
          ))}
        </CampoOpciones>
      </div>
      <MarcoCampo id={`${id}-archivo`} etiqueta={documento ? 'Otro PDF' : 'PDF'} obligatorio={!documento} tamano="normal" ayuda={ayudaPdf} errores={deCampo('archivo')}>
        <input
          id={`${id}-archivo`}
          type="file"
          accept="application/pdf,.pdf"
          aria-required={!documento || undefined}
          aria-invalid={Boolean(errores.archivo) || undefined}
          aria-describedby={describirCampo(`${id}-archivo`, { ayuda: ayudaPdf, errores: deCampo('archivo') })}
          onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
          className={clasesCampo({ tamano: 'normal', conError: Boolean(errores.archivo) })}
        />
      </MarcoCampo>
    </MarcoFormulario>
  )
}
