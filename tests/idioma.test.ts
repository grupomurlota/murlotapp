import { readFileSync, readdirSync } from 'node:fs'
import { parseSync } from 'rolldown/experimental'
import ingles, { PARTES } from '../src/lib/idioma/en'

/* Portal en inglés (RF-POR-15): ningún texto sin traducir, ninguna traducción de sobra. */

/**
 * Fuera de `src/features/portal`, los archivos con textos que también ve un cliente: ahí todo texto va con `t` o `m`.
 * No están los que además llevan muchos textos solo del equipo: `router.tsx`, `recorrido/pasos.ts`, `trenteraConteo.ts`,
 * `operacion/formato.ts` y, de `lib/dominio`, `casos`, `medios`, `solicitudes` y `fechas` (que trae los dos idiomas).
 */
const COMPARTIDOS: string[] = [
  'src/components/Aviso.tsx',
  'src/components/Boton.tsx',
  'src/components/BotonPdf.tsx',
  'src/components/CampoEleccion.tsx',
  'src/components/CampoNumero.tsx',
  'src/components/CampoTexto.tsx',
  'src/components/Cargando.tsx',
  'src/components/Confirmar.tsx',
  'src/components/EstadoVacio.tsx',
  'src/components/FilaLista.tsx',
  'src/components/FotoEvidencia.tsx',
  'src/components/Insignia.tsx',
  'src/components/MarcoCampo.tsx',
  'src/components/MensajeCampo.tsx',
  'src/components/PasoCaptura.tsx',
  'src/components/SaltarAlContenido.tsx',
  'src/components/Seccion.tsx',
  'src/components/SeccionPlegada.tsx',
  'src/components/Selector.tsx',
  'src/features/acceso/AvisoContrasenaCambiada.tsx',
  'src/features/acceso/AvisoPantalla.tsx',
  'src/features/acceso/MarcoAcceso.tsx',
  'src/features/admin/Avisos.tsx',
  'src/features/avisos/Campana.tsx',
  'src/features/avisos/PaginaAvisos.tsx',
  'src/features/ayuda/EnlaceInstalar.tsx',
  'src/features/ayuda/InstalarApp.tsx',
  'src/features/ayuda/PaginaAyuda.tsx',
  'src/features/ayuda/temasPortal.ts',
  'src/features/casos/Conversacion.tsx',
  'src/features/casos/FormularioMensaje.tsx',
  'src/features/casos/FotosMensaje.tsx',
  'src/features/casos/InsigniaEstadoCaso.tsx',
  'src/features/casos/enviar.ts',
  'src/features/centros/formatoHora.ts',
  'src/features/centros/operacion/ListaCorta.tsx',
  'src/features/clientes/ConceptosCotizacion.tsx',
  'src/features/demo/AvisoDemo.tsx',
  'src/features/informe/Papel.tsx',
  'src/features/recorrido/Recorrido.tsx',
  'src/features/recorrido/TarjetaPaso.tsx',
  'src/features/recorrido/dibujos.tsx',
  'src/lib/dominio/avisos.ts',
  'src/lib/dominio/pedidos.ts',
]
/** Textos que se quedan igual a propósito, por archivo: los que solo lee el equipo («tú») y los nombres que usa el navegador. */
const SIN_TRADUCIR: Record<string, string[]> = {
  'src/features/portal/CambiarIdioma.tsx': ['View in English', 'Ver en español'],
  'src/components/BotonPdf.tsx': ['AbortError', 'No pudimos abrirlo. Revisa tu señal e intenta otra vez.'],
  'src/components/Confirmar.tsx': ['Escape'],
  'src/features/recorrido/Recorrido.tsx': ['Escape'],
  'src/features/acceso/AvisoContrasenaCambiada.tsx': ['Tu contraseña cambió', 'Úsala la próxima vez que entres.'],
  'src/features/informe/Papel.tsx': ['Para imprimirlo o guardarlo en PDF, abre la app en Safari o en una computadora.'],
  'src/features/avisos/PaginaAvisos.tsx': [
    'Abriendo tus avisos…',
    'No pudimos leer tus avisos',
    'Revisa tu conexión e inténtalo de nuevo.',
    'Necesitas señal una vez para ver tus avisos',
    'Después los puedes ver sin señal.',
    'Esta lista es de',
    'Al volver la señal se actualiza sola.',
  ],
  'src/features/casos/FormularioMensaje.tsx': [
    'Escribe la nota.',
    'Escribe un mensaje o agrega una foto.',
    'Sin enviar. El texto está guardado en tu celular',
    '; las fotos, no',
    'Tu nota anterior sí se guardó. Revísala arriba y guarda esta solo si hace falta.',
    'Tu respuesta anterior sí llegó. Revisa la conversación y envía esta solo si hace falta.',
    'Guardando…',
  ],
  'src/features/casos/enviar.ts': [
    'No pudimos subir las fotos. Inténtalo otra vez o quítalas para enviar sin ellas.',
    'No hay señal. Lo que escribiste sigue aquí: envíalo cuando vuelva.',
    'No tienes permiso para este cambio.',
    'No pudimos guardarlo. Inténtalo otra vez en un momento.',
  ],
}

type Nodo = { type: string; start: number; end: number; [k: string]: unknown }
const archivos = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.startsWith('lib/idioma/')).map((f) => `src/${f}`)

const usados = new Map<string, string>()
const sueltos: string[] = []
const variables: string[] = []

/** Claves como «sinSenal», encabezados como «Content-Type» y los nombres propios. */
const NO_SE_LEE = /^\s*([a-z]+([A-Z][a-z]+)+|[A-Z][a-z]+-[A-Z][a-z]+|Grupo Murlota|(· )?MurlotApp)\s*$/
/** Parece un texto para leer y no una clase, una ruta o una clave. */
const paraLeer = (s: string) => (!NO_SE_LEE.test(s) && /[A-ZÁÉÍÓÚÑ¿¡«][a-záéíóúñ]+|[a-záéíóúñ]{2,} [a-záéíóúñ]{2,}|[áéíóúñ¿¡«]/.test(s) && !/^[a-z0-9:\-[\]/._%()&#,>=\s]+$/.test(s)) || s === 'de' || s === 'a las'

function revisar(archivo: string) {
  const fuente = readFileSync(archivo, 'utf8')
  const vigilar = archivo.startsWith('src/features/portal/') || COMPARTIDOS.includes(archivo)
  const permitidos = SIN_TRADUCIR[archivo] ?? []
  const anotar = (texto: string) => {
    if (vigilar && paraLeer(texto) && !permitidos.includes(texto.trim())) sueltos.push(`${archivo}: ${texto.replace(/\s+/g, ' ').trim()}`)
  }
  const andar = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(andar)
    if (!x || typeof x !== 'object') return
    const n = x as Nodo
    if (/^(Import|ExportAll|TS)/.test(n.type ?? '') && !/^TS(As|Satisfies|NonNull)/.test(n.type)) return
    if (n.type === 'CallExpression') {
      const nombre = (n.callee as Nodo).name
      const [primero, ...resto] = n.arguments as Nodo[]
      if ((nombre === 't' || nombre === 'm') && primero) {
        if (primero.type === 'Literal' && typeof primero.value === 'string') usados.set(primero.value, archivo)
        else if (primero.type === 'TemplateLiteral') variables.push(`${archivo}: ${fuente.slice(primero.start, primero.end)}`)
        else andar(primero)
        return resto.forEach(andar)
      }
    }
    // Los errores internos no se le enseñan a nadie tal cual.
    if (n.type === 'NewExpression' && /Error$/.test(String((n.callee as Nodo).name))) return
    if (n.type === 'JSXAttribute' && (n.name as Nodo).name === 'className') return
    if (n.type === 'JSXText') anotar(n.value as string)
    if (n.type === 'Literal' && typeof n.value === 'string') anotar(n.value)
    if (n.type === 'TemplateLiteral') (n.quasis as { value: { cooked: string } }[]).forEach((q) => anotar(q.value.cooked))
    for (const k in n) if (k !== 'type' && typeof n[k] === 'object') andar(n[k])
  }
  andar(parseSync(archivo, fuente).program)
}
archivos.forEach(revisar)

const huecos = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort()

describe('Portal en inglés', () => {
  it('los archivos que se vigilan existen', () => expect([...COMPARTIDOS, ...Object.keys(SIN_TRADUCIR)].filter((f) => !archivos.includes(f))).toEqual([]))
  it('todo texto del portal pasa por t o m', () => expect(sueltos).toEqual([]))
  it('t y m reciben un texto fijo o una constante, nunca una plantilla con ${}', () => expect(variables).toEqual([]))
  it('cada texto tiene su traducción', () => expect([...usados].filter(([es]) => !(es in ingles)).map(([es, f]) => `${f}: ${es}`)).toEqual([]))
  it('ninguna traducción sobra', () => expect(Object.keys(ingles).filter((es) => !usados.has(es))).toEqual([]))
  it('ningún texto está en dos archivos', () => {
    const vistos = Object.values(PARTES).flatMap((p) => Object.keys(p))
    expect(vistos.filter((es, i) => vistos.indexOf(es) !== i)).toEqual([])
  })
  it('la traducción lleva los mismos huecos', () => {
    expect(Object.entries(ingles).filter(([es, en]) => huecos(es).join() !== huecos(en).join()).map(([es]) => es)).toEqual([])
  })
  it('tampoco en inglés se promete ni se dice «organic»', () => {
    expect(Object.values(ingles).filter((en) => /organic|guarantee|profit|\bpromise/i.test(en))).toEqual([])
  })
})
