// @vitest-environment node
/** El archivo único de una Edge Function para desplegarla desde el panel de Supabase (supabase/APLICAR.md §9). */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { leerArgumentos, unirFuncion } from '../scripts/unirFuncion'

const leer = (ruta: string) => readFileSync(resolve('supabase/functions', ruta), 'utf8')

/** Nombres que declara o importa el archivo fuera de cualquier bloque. */
function nombresDeNivelSuperior(codigo: string): string[] {
  const declarados = [...codigo.matchAll(/^(?:export )?(?:declare )?(?:abstract )?(?:async )?(?:const|let|var|function\*?|class|type|interface|enum) (\w+)/gm)].map((m) => m[1]!)
  const importados = [...codigo.matchAll(/^import \{([^}]*)\}/gm)].flatMap((m) => m[1]!.split(',').map((n) => n.trim()).filter(Boolean))
  return [...declarados, ...importados]
}

describe.each([
  { nombre: 'admin-usuarios', compartidos: ['llaves', 'usuarios'], nombres: ['createClient', 'CORS', 'llaveServicio', 'validarSolicitud'] },
  { nombre: 'correos', compartidos: ['llaves', 'correos'], nombres: ['createClient', 'llaveServicio', 'verificarFirma', 'decidir', 'redactar'] },
])('unir $nombre en un solo archivo', ({ nombre, compartidos, nombres: esperados }) => {
  const unido = unirFuncion(nombre)

  it('solo importa supabase-js', () => {
    expect(unido.match(/^import\b.*$/gm)).toEqual([`import { createClient } from 'npm:@supabase/supabase-js@2'`])
    expect(unido).not.toMatch(/from '\.|import\(/)
  })

  it('no repite nombres de nivel superior', () => {
    const nombres = nombresDeNivelSuperior(unido)
    expect(nombres).toEqual(expect.arrayContaining(esperados))
    expect(nombres.filter((n, i) => nombres.indexOf(n) !== i)).toEqual([])
  })

  it('trae completos la función y lo que usa de _shared, en ese orden', () => {
    const principal = leer(`${nombre}/index.ts`).replace(/^import \{[^}]*\} from '\.\.\/_shared\/\w+\.ts'\n/gm, '')
    expect(principal).toContain('Deno.serve(')
    expect(principal).not.toMatch(/from '\.\.\/_shared\//)
    expect(unido).toBe([principal, ...compartidos.map((archivo) => leer(`_shared/${archivo}.ts`))].join('\n'))
  })
})

describe('argumentos para unir una función', () => {
  it('lee el nombre de la función y la salida', () => {
    const esperado = { nombre: 'correos', salida: resolve('../correos.ts') }
    expect(leerArgumentos(['correos', '--salida', '../correos.ts'])).toEqual(esperado)
    expect(leerArgumentos(['--salida', '../correos.ts', 'correos'])).toEqual(esperado)
    expect(leerArgumentos(['admin-usuarios', '--salida', 'unido.ts'], '/tmp/fuera')).toEqual({ nombre: 'admin-usuarios', salida: '/tmp/fuera/unido.ts' })
  })

  it('el nombre es obligatorio y debe ser una función que existe', () => {
    expect(() => leerArgumentos(['--salida', '../unido.ts'])).toThrow('Uso:')
    expect(() => leerArgumentos(['../otra', '--salida', '../unido.ts'])).toThrow('Uso:')
    expect(() => leerArgumentos(['no-existe', '--salida', '../unido.ts'])).toThrow('Uso:')
    expect(() => leerArgumentos(['_shared', '--salida', '../unido.ts'])).toThrow('Uso:')
    expect(() => leerArgumentos(['correos', 'admin-usuarios', '--salida', '../unido.ts'])).toThrow('Uso:')
    expect(() => unirFuncion('')).toThrow('Uso:')
    expect(() => unirFuncion('../otra')).toThrow('Uso:')
    expect(() => unirFuncion('no-existe')).toThrow('Uso:')
  })

  it('la salida es obligatoria y va fuera del repositorio', () => {
    expect(() => leerArgumentos(['correos'])).toThrow('Uso:')
    expect(() => leerArgumentos(['correos', '--salida'])).toThrow('Uso:')
    expect(() => leerArgumentos(['correos', '--salida', 'supabase/unido.ts'])).toThrow('fuera de la carpeta del proyecto')
    expect(leerArgumentos(['correos', '--salida', '../unido.ts']).salida).toBe(resolve('../unido.ts'))
  })
})
