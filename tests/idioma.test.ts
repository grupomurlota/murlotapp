import { readFileSync, readdirSync } from 'node:fs'
import { parseSync } from 'rolldown/experimental'
import ingles, { PARTES } from '../src/lib/idioma/en'

/* Portal en inglés (RF-POR-15): ningún texto sin traducir, ninguna traducción de sobra. */

/** Fuera de `src/features/portal`, los archivos con textos que también ve un cliente: ahí todo texto va con `t` o `m`. */
const COMPARTIDOS: string[] = []
/** Textos que se quedan igual a propósito, por archivo. */
const SIN_TRADUCIR: Record<string, string[]> = {
  'src/features/portal/CambiarIdioma.tsx': ['View in English', 'Ver en español'],
}

type Nodo = { type: string; start: number; end: number; [k: string]: unknown }
const archivos = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.startsWith('lib/idioma/')).map((f) => `src/${f}`)

const usados = new Map<string, string>()
const sueltos: string[] = []
const variables: string[] = []

/** Parece un texto para leer y no una clase, una ruta o una clave. */
const paraLeer = (s: string) => (/[A-ZÁÉÍÓÚÑ¿¡«][a-záéíóúñ]+|[a-záéíóúñ]{2,} [a-záéíóúñ]{2,}|[áéíóúñ¿¡«]/.test(s) && !/^[a-z0-9:\-[\]/._%()&#,>=\s]+$/.test(s)) || s === 'de' || s === 'a las'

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
