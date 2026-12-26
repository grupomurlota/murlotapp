import { useId, useRef, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { MarcoCampo } from '../../components/MarcoCampo'
import { Selector } from '../../components/Selector'
import { clasesCampo, describirCampo } from '../../components/estilosCampo'
import { CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { nuevoId } from '../centros/captura/logica'
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../portal/tiposPortal'
import { guardarDocumento, rutaPdf, subirPdf, type Contenido, type DatosDocumento, type DocumentoBiblioteca } from './datosBiblioteca'
import { PAQUETES, TIPOS_CLIENTE } from './datosClientes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  /** El que se edita; sin él es uno nuevo. */
  documento?: DocumentoBiblioteca
  alGuardar: (guardado: DocumentoBiblioteca) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

type Fuente = 'archivo' | 'texto' | 'enlace'
type Campo = 'titulo' | 'tipo' | 'audiencia' | Fuente
const CAMPOS: readonly Campo[] = ['titulo', 'tipo', 'audiencia', 'archivo', 'texto', 'enlace']

/** El máximo del bucket. */
const BYTES_MAXIMOS = 10 * 1024 * 1024

const opciones = (nombres: Record<string, string>) => Object.entries(nombres).map(([valor, etiqueta]) => ({ valor, etiqueta }))

function problemaPdf(pdf: File | null): string | null {
  if (!pdf) return 'Elige el PDF.'
  if (pdf.type !== 'application/pdf' && !/\.pdf$/i.test(pdf.name)) return 'Ese archivo no es un PDF. Elige otro.'
  if (pdf.size === 0) return 'Ese PDF está vacío. Elige otro.'
  return pdf.size > BYTES_MAXIMOS ? 'Ese PDF pesa más de 10 MB. Elige uno más ligero.' : null
}

/** Un documento de la biblioteca. Uno nuevo queda en borrador; cambiar el PDF, el texto o el enlace crea otra versión. */
export function FormularioDocumento({ cliente, documento, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [titulo, setTitulo] = useState(documento?.titulo ?? '')
  const [tipo, setTipo] = useState<TipoDocumento | ''>(documento?.tipo ?? '')
  const [resumen, setResumen] = useState(documento?.resumen ?? '')
  const [audiencia, setAudiencia] = useState<string[]>(documento?.audiencia ?? [])
  const [paquetes, setPaquetes] = useState<string[]>(documento?.paquetes ?? [])
  const [fuente, setFuente] = useState<Fuente>(documento?.texto ? 'texto' : documento?.enlace ? 'enlace' : 'archivo')
  const [pdf, setPdf] = useState<File | null>(null)
  const [texto, setTexto] = useState(documento?.texto ?? '')
  const [enlace, setEnlace] = useState(documento?.enlace ?? '')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  /** El que ya subió, si después falló guardar el documento: al reintentar no se sube otra vez. */
  const subido = useRef<{ pdf: File; version: number } | null>(null)
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])
  const conPdf = Boolean(documento?.archivo)
  const publicado = documento?.publicado_en && !documento.retirado_en

  function elegirTipo(elegido: TipoDocumento | '') {
    setTipo(elegido)
    if (!documento) setFuente(elegido === 'video' ? 'enlace' : elegido === 'faq' ? 'texto' : 'archivo')
  }

  /** Nulo si el contenido no cambió. */
  async function contenido(idDocumento: string): Promise<Contenido | null> {
    const siguiente = Math.max(subido.current?.version ?? 0, (documento?.version ?? 0) + 1)
    const vacio = { archivo: null, texto: null, enlace: null }
    if (fuente === 'texto') return texto.trim() === documento?.texto ? null : { ...vacio, version: siguiente, texto: texto.trim() }
    if (fuente === 'enlace') return enlace.trim() === documento?.enlace ? null : { ...vacio, version: siguiente, enlace: enlace.trim() }
    if (!pdf) return null
    if (subido.current?.pdf !== pdf) subido.current = { pdf, version: await subirPdf(cliente, idDocumento, siguiente, pdf) }
    return { ...vacio, version: subido.current.version, archivo: rutaPdf(idDocumento, subido.current.version) }
  }

  function preparar() {
    const mal: typeof errores = {}
    if (titulo.trim() === '') mal.titulo = 'Escribe el título.'
    if (tipo === '') mal.tipo = 'Elige qué es.'
    if (audiencia.length === 0) mal.audiencia = 'Marca al menos un tipo de cliente.'
    if (fuente === 'archivo' && (pdf || !conPdf)) mal.archivo = problemaPdf(pdf) ?? undefined
    if (fuente === 'texto' && texto.trim() === '') mal.texto = 'Escribe el texto.'
    if (fuente === 'enlace' && !/^https:\/\/\S+$/.test(enlace.trim())) mal.enlace = 'Pega el enlace completo. Debe empezar con https://'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero || tipo === '') {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos: DatosDocumento = {
      titulo: titulo.trim(),
      resumen: textoONulo(resumen),
      tipo,
      audiencia: audiencia as DatosDocumento['audiencia'],
      paquetes: audiencia.includes('productor') ? (paquetes as DatosDocumento['paquetes']) : [],
    }
    const idDocumento = documento?.id ?? nuevo
    return async () => alGuardar(await guardarDocumento(cliente, idDocumento, datos, await contenido(idDocumento), !documento))
  }

  const ayudaPdf = conPdf ? 'Elige uno solo si vas a reemplazar el actual. Máximo 10 MB.' : 'Máximo 10 MB.'
  return (
    <MarcoFormulario
      titulo={documento ? 'Editar documento' : 'Nuevo documento'}
      textoGuardar={documento ? 'Guardar cambios' : 'Guardar borrador'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <p className="max-w-prose text-base">
        {publicado ? 'Está publicado: los clientes ven los cambios en cuanto los guardes.' : 'Por ahora los clientes no lo ven.'} No pongas precios ni promesas de producción.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto id={`${id}-titulo`} etiqueta="Título" obligatorio tamano="normal" valor={titulo} onCambio={setTitulo} errores={deCampo('titulo')} autoComplete="off" maxLength={200} />
        <CampoOpciones id={`${id}-tipo`} etiqueta="Qué es" obligatorio value={tipo} onChange={(e) => elegirTipo(e.target.value as TipoDocumento | '')} errores={deCampo('tipo')}>
          <option value="">Elige una opción</option>
          {opciones(TIPOS_DOCUMENTO).map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </CampoOpciones>
      </div>
      <CampoTexto id={`${id}-resumen`} etiqueta="De qué trata" tipo="multilinea" tamano="normal" renglones={2} valor={resumen} onCambio={setResumen} ayuda="Una frase. El cliente la lee en la lista." maxLength={500} />
      <CampoEleccion id={`${id}-audiencia`} etiqueta="Quién lo ve" obligatorio modo="varias" opciones={opciones(TIPOS_CLIENTE)} valor={audiencia} onCambio={(v) => setAudiencia([v].flat())} errores={deCampo('audiencia')} />
      {audiencia.includes('productor') ? (
        <CampoEleccion
          id={`${id}-paquetes`}
          etiqueta="Productores de qué paquete"
          modo="varias"
          opciones={opciones(PAQUETES)}
          valor={paquetes}
          onCambio={(v) => setPaquetes([v].flat())}
          ayuda="Si no marcas ninguno, lo ven todos los productores."
        />
      ) : null}
      <Selector
        etiqueta="Qué vas a compartir"
        etiquetaVisible
        opciones={[
          { valor: 'archivo', etiqueta: 'Un PDF' },
          { valor: 'texto', etiqueta: 'Un texto' },
          { valor: 'enlace', etiqueta: 'Un enlace' },
        ]}
        valor={fuente}
        onCambio={setFuente}
      />
      {/* Se esconde sin quitarse: así el PDF elegido sigue ahí al cambiar de opción y regresar. */}
      <div hidden={fuente !== 'archivo'}>
        <MarcoCampo id={`${id}-archivo`} etiqueta={conPdf ? 'Otro PDF' : 'PDF'} obligatorio={!conPdf} tamano="normal" ayuda={ayudaPdf} errores={deCampo('archivo')}>
          <input
            id={`${id}-archivo`}
            type="file"
            accept="application/pdf,.pdf"
            aria-required={!conPdf || undefined}
            aria-invalid={Boolean(errores.archivo) || undefined}
            aria-describedby={describirCampo(`${id}-archivo`, { ayuda: ayudaPdf, errores: deCampo('archivo') })}
            onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
            className={clasesCampo({ tamano: 'normal', conError: Boolean(errores.archivo) })}
          />
        </MarcoCampo>
      </div>
      {fuente === 'texto' ? (
        <CampoTexto
          id={`${id}-texto`}
          etiqueta="Texto"
          tipo="multilinea"
          obligatorio
          tamano="normal"
          renglones={6}
          valor={texto}
          onCambio={setTexto}
          ayuda="El cliente lo lee tal como lo escribas. Háblale de usted."
          errores={deCampo('texto')}
          maxLength={20000}
        />
      ) : null}
      {fuente === 'enlace' ? (
        <CampoTexto
          id={`${id}-enlace`}
          etiqueta="Enlace"
          obligatorio
          tamano="normal"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          valor={enlace}
          onCambio={setEnlace}
          ayuda="Ábrelo antes sin tu cuenta, para comprobar que cualquiera puede verlo."
          errores={deCampo('enlace')}
          maxLength={2000}
        />
      ) : null}
    </MarcoFormulario>
  )
}
