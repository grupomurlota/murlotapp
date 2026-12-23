/**
 * Une una Edge Function en un solo archivo, para desplegarla desde el panel de Supabase sin la CLI
 * (supabase/APLICAR.md §9).
 *
 *   npm run funcion:unir -- admin-usuarios --salida ../admin-usuarios.ts
 *
 * El nombre es el de su carpeta en supabase/functions. Deja index.ts sin sus imports de ../_shared y
 * agrega al final esos archivos, en el orden en que los importa, con una línea en blanco entre cada
 * uno. La salida va fuera del repositorio: no se versiona.
 *
 * Node 22 con type stripping, sin dependencias. Si algo no cuadra, no escribe nada y sale con error.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIR_FUNCIONES = join(RAIZ, 'supabase/functions')
const USO = 'Uso: npm run funcion:unir -- NOMBRE --salida ../NOMBRE.ts (NOMBRE es una carpeta de supabase/functions, por ejemplo admin-usuarios)'

const leer = (ruta: string) => readFileSync(join(DIR_FUNCIONES, ruta), 'utf8')

/** Un nombre sirve si es de minúsculas y guiones, y esa carpeta tiene su index.ts. */
function exigirFuncion(nombre: string | undefined): string {
  if (!nombre || !/^[a-z][a-z-]*$/.test(nombre) || !existsSync(join(DIR_FUNCIONES, nombre, 'index.ts'))) throw new Error(USO)
  return nombre
}

export function unirFuncion(nombre: string): string {
  const compartidos: string[] = []
  const principal = leer(`${exigirFuncion(nombre)}/index.ts`).replace(/^import \{[^}]*\} from '\.\.\/_shared\/(\w+\.ts)'\n/gm, (_, archivo: string) => {
    compartidos.push(leer(`_shared/${archivo}`))
    return ''
  })
  const unido = [principal, ...compartidos].join('\n')
  if (/^(import|export)\b[^\n]*from '\.|^\} from '\./m.test(unido)) throw new Error('Quedó un import de otro archivo: no se puede unir.')
  return unido
}

/** El nombre de la función y --salida son obligatorios; la salida no puede quedar dentro del repositorio. */
export function leerArgumentos(args: string[], cwd: string = process.cwd()): { nombre: string; salida: string } {
  const i = args.indexOf('--salida')
  const ruta = i === -1 ? undefined : args[i + 1]
  const sueltos = i === -1 ? args : args.filter((_, j) => j !== i && j !== i + 1)
  if (sueltos.length !== 1) throw new Error(USO)
  const nombre = exigirFuncion(sueltos[0])
  if (!ruta || !ruta.endsWith('.ts')) throw new Error(USO)
  const salida = resolve(cwd, ruta)
  const desdeRaiz = relative(RAIZ, salida)
  if (!desdeRaiz.startsWith('..') && !isAbsolute(desdeRaiz)) throw new Error('La salida va fuera de la carpeta del proyecto: ese archivo no se versiona.')
  return { nombre, salida }
}

// Solo corre si se llama directamente (las pruebas importan las funciones).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { nombre, salida } = leerArgumentos(process.argv.slice(2))
    writeFileSync(salida, unirFuncion(nombre))
    console.log(`Listo: ${salida}`)
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
