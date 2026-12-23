// @vitest-environment node
/** El archivo único de admin-usuarios para desplegarla desde el panel de Supabase (supabase/APLICAR.md §9). */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { rutaDeSalida, unirFuncion } from '../scripts/unirFuncion'

const leer = (ruta: string) => readFileSync(resolve('supabase/functions', ruta), 'utf8')

/** Nombres que declara o importa el archivo fuera de cualquier bloque. */
function nombresDeNivelSuperior(codigo: string): string[] {
  const declarados = [...codigo.matchAll(/^(?:export )?(?:declare )?(?:abstract )?(?:async )?(?:const|let|var|function\*?|class|type|interface|enum) (\w+)/gm)].map((m) => m[1]!)
  const importados = [...codigo.matchAll(/^import \{([^}]*)\}/gm)].flatMap((m) => m[1]!.split(',').map((n) => n.trim()).filter(Boolean))
  return [...declarados, ...importados]
}

describe('unir admin-usuarios en un solo archivo', () => {
  const unido = unirFuncion()

  it('solo importa supabase-js', () => {
    expect(unido.match(/^import\b.*$/gm)).toEqual([`import { createClient } from 'npm:@supabase/supabase-js@2'`])
    expect(unido).not.toMatch(/from '\.|import\(/)
  })

  it('no repite nombres de nivel superior', () => {
    const nombres = nombresDeNivelSuperior(unido)
    expect(nombres).toEqual(expect.arrayContaining(['createClient', 'CORS', 'llaveServicio', 'validarSolicitud']))
    expect(nombres.filter((n, i) => nombres.indexOf(n) !== i)).toEqual([])
  })

  it('trae completos la función y lo que usa de _shared, en ese orden', () => {
    const [llaves, usuarios] = [leer('_shared/llaves.ts'), leer('_shared/usuarios.ts')]
    expect(unido.endsWith(`\n\n${llaves}\n${usuarios}`)).toBe(true)
    expect(unido).toContain(leer('admin-usuarios/index.ts').slice(leer('admin-usuarios/index.ts').indexOf('const CORS')))
  })

  it('la salida es obligatoria y va fuera del repositorio', () => {
    expect(() => rutaDeSalida([])).toThrow('Uso:')
    expect(() => rutaDeSalida(['--salida'])).toThrow('Uso:')
    expect(() => rutaDeSalida(['--salida', 'supabase/unido.ts'])).toThrow('fuera de la carpeta del proyecto')
    expect(rutaDeSalida(['--salida', '../unido.ts'])).toBe(resolve('../unido.ts'))
  })
})
