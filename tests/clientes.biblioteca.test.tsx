import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BibliotecaMando } from '../src/features/clientes/BibliotecaMando'
import type { DocumentoBiblioteca } from '../src/features/clientes/datosBiblioteca'
import { abrirBaseDemo, type BaseDemo, type PersonaParaBase } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { SesionContexto, type EstadoSesion } from '../src/lib/supabase/sesionContexto'
import { membresia } from './apoyo/clienteFalso'

/* Biblioteca en el Mando, contra la base local con todas las migraciones. Datos INVENTADOS. */

const persona = (n: number, rol: 'comercial' | 'compras'): PersonaParaBase => ({
  id: `d3000000-0000-4000-8000-00000000000${n}`,
  email: `${rol}.biblioteca@ejemplo.test`,
  nombre: `Persona ${rol} Prueba`,
  roles: [{ rol, centroCodigo: null }],
})
const PERSONAS = { comercial: persona(1, 'comercial'), compras: persona(2, 'compras') }

let base: BaseDemo
beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: '2026-12-18', personas: Object.values(PERSONAS), generarDatos: async () => {} })
})
afterAll(async () => {
  await base?.cerrar()
})
beforeEach(async () => {
  await base.db.exec(`delete from public.documentos_biblioteca where true; delete from storage.objects where bucket_id = 'biblioteca'`)
})

async function montar(rol: keyof typeof PERSONAS) {
  cleanup()
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: PERSONAS[rol].email, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  const sesion = { cliente, membresias: [membresia(rol)], centros: [] } as unknown as EstadoSesion
  render(
    <SesionContexto value={sesion}>
      <BibliotecaMando cliente={cliente as unknown as SupabaseClient} />
    </SesionContexto>,
  )
  return userEvent.setup()
}

const filas = async () => (await base.db.query<DocumentoBiblioteca>('select * from public.documentos_biblioteca')).rows
const archivos = async () => (await base.db.query<{ name: string }>(`select name from storage.objects where bucket_id = 'biblioteca' order by name`)).rows.map((f) => f.name)
const pdf = (nombre = 'manual.pdf') => new File(['%PDF-inventado'], nombre, { type: 'application/pdf' })

async function llenar(usuario: ReturnType<typeof userEvent.setup>, tipo: string) {
  await usuario.click(await screen.findByRole('button', { name: 'Agregar documento' }))
  await usuario.type(screen.getByLabelText('Título'), 'Manual inventado')
  await usuario.selectOptions(screen.getByLabelText('Qué es'), tipo)
  await usuario.click(screen.getByRole('checkbox', { name: 'Productor' }))
}

describe('Mando · Biblioteca', () => {
  it('sube un PDF en borrador, lo publica, lo reemplaza y lo retira', async () => {
    const usuario = await montar('comercial')
    await llenar(usuario, 'Manual')
    await usuario.click(screen.getByRole('checkbox', { name: 'Autoconsumo' }))
    await usuario.upload(screen.getByLabelText('PDF'), pdf())
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    const borradores = await screen.findByRole('list', { name: 'Borradores' })
    expect(within(borradores).getByText('Para: Productor (Autoconsumo)')).toBeInTheDocument()
    const [doc] = await filas()
    expect(doc).toMatchObject({ version: 1, archivo: `${doc!.id}/1.pdf`, paquetes: ['autoconsumo'], publicado_en: null })

    await usuario.click(screen.getByRole('button', { name: 'Publicar Manual inventado' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    expect(await screen.findByRole('list', { name: 'Publicados' })).toBeInTheDocument()

    // Otra persona ya ocupó la versión 2: se usa la siguiente.
    await base.db.query(`insert into storage.objects (bucket_id, name) values ('biblioteca', $1)`, [`${doc!.id}/2.pdf`])
    await usuario.click(screen.getByRole('button', { name: 'Editar Manual inventado' }))
    await usuario.upload(screen.getByLabelText(/^Otro PDF/), pdf('otro.pdf'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/^Manual, versión 3 del/)).toBeInTheDocument()
    expect((await filas())[0]).toMatchObject({ version: 3, archivo: `${doc!.id}/3.pdf` })

    await usuario.click(screen.getByRole('button', { name: 'Retirar Manual inventado' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, retirar' }))
    expect(await screen.findByRole('list', { name: 'Retirados' })).toBeInTheDocument()
    expect((await filas())[0]!.retirado_en).not.toBeNull()
  })

  it('un error conserva lo escrito y reintentar no sube el PDF otra vez', async () => {
    const usuario = await montar('comercial')
    await llenar(usuario, 'Manual')
    await usuario.upload(screen.getByLabelText('PDF'), pdf())
    await base.db.exec('revoke insert on public.documentos_biblioteca from authenticated')
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByText('No tienes permiso para este cambio')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Manual inventado')
    await base.db.exec('grant insert on public.documentos_biblioteca to authenticated')
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    expect(await screen.findByRole('list', { name: 'Borradores' })).toBeInTheDocument()
    expect(await archivos()).toEqual([`${(await filas())[0]!.id}/1.pdf`])
  })

  it('una pregunta frecuente va como texto, y dice qué falta antes de guardar', async () => {
    const usuario = await montar('comercial')
    await llenar(usuario, 'Pregunta frecuente')
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    expect(screen.getByText('Escribe el texto.')).toBeInTheDocument()
    expect(await filas()).toHaveLength(0)
    await usuario.type(screen.getByLabelText('Texto'), 'Respuesta inventada.')
    await usuario.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    await waitFor(async () => expect((await filas())[0]).toMatchObject({ texto: 'Respuesta inventada.', archivo: null }))
  })

  it('quien no la edita ve solo lo publicado, sin botones para cambiarlo', async () => {
    await base.db.query(
      `insert into public.documentos_biblioteca (titulo, tipo, audiencia, texto, publicado_en)
       values ('Publicado inventado', 'faq', '{productor}', 'Texto', now()), ('Borrador inventado', 'faq', '{productor}', 'Texto', null)`,
    )
    await montar('compras')
    expect(await screen.findByText('Publicado inventado', { selector: 'h3' })).toBeInTheDocument()
    expect(screen.queryByText('Borrador inventado')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
