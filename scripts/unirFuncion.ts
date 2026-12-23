/**
 * Une la Edge Function admin-usuarios en un solo archivo, para desplegarla desde el panel de Supabase
 * sin la CLI (supabase/APLICAR.md §9).
 *
 *   npm run funcion:unir -- --salida ../admin-usuarios.ts
 *
 * Deja index.ts sin sus imports de ../_shared y agrega al final esos archivos, en el orden en que los
 * importa, con una línea en blanco entre cada uno. La salida va fuera del repositorio: no se versiona.
 *
 * Node 22 con type stripping, sin dependencias. Si algo no cuadra, no escribe nada y sale con error.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIR_FUNCIONES = join(RAIZ, 'supabase/functions')
const USO = 'Uso: npm run funcion:unir -- --salida ../admin-usuarios.ts'

const leer = (ruta: string) => readFileSync(join(DIR_FUNCIONES, ruta), 'utf8')

export function unirFuncion(): string {
  const compartidos: string[] = []
  const principal = leer('admin-usuarios/index.ts').replace(/^import \{[^}]*\} from '\.\.\/_shared\/(\w+\.ts)'\n/gm, (_, archivo: string) => {
    compartidos.push(leer(`_shared/${archivo}`))
    return ''
  })
  const unido = [principal, ...compartidos].join('\n')
  if (/^(import|export)\b[^\n]*from '\.|^\} from '\./m.test(unido)) throw new Error('Quedó un import de otro archivo: no se puede unir.')
  return unido
}

/** --salida es obligatoria y no puede quedar dentro del repositorio. */
export function rutaDeSalida(args: string[], cwd: string = process.cwd()): string {
  const i = args.indexOf('--salida')
  const ruta = i === -1 ? undefined : args[i + 1]
  if (!ruta || !ruta.endsWith('.ts')) throw new Error(USO)
  const absoluta = resolve(cwd, ruta)
  const desdeRaiz = relative(RAIZ, absoluta)
  if (!desdeRaiz.startsWith('..') && !isAbsolute(desdeRaiz)) throw new Error('La salida va fuera de la carpeta del proyecto: ese archivo no se versiona.')
  return absoluta
}

// Solo corre si se llama directamente (las pruebas importan las funciones).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const salida = rutaDeSalida(process.argv.slice(2))
    writeFileSync(salida, unirFuncion())
    console.log(`Listo: ${salida}`)
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
