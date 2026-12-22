import { problemaDeVariables } from '../scripts/revisarVariables'

const URL_OK = 'https://ejemplo.supabase.co'
const LLAVE_OK = 'sb_publishable_ejemplo'
const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.x`

describe('variables al publicar', () => {
  it('en producción exige Supabase y no permite la demostración', () => {
    expect(problemaDeVariables({ VERCEL_ENV: 'production' })).toMatch(/Faltan/)
    expect(problemaDeVariables({ VERCEL_ENV: 'production', VITE_SUPABASE_URL: URL_OK })).toMatch(/Faltan/)
    const completo = { VERCEL_ENV: 'production', VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: LLAVE_OK }
    expect(problemaDeVariables(completo)).toBeNull()
    expect(problemaDeVariables({ ...completo, VITE_MODO_DEMO: '1' })).toMatch(/MODO_DEMO/)
    expect(problemaDeVariables({ ...completo, VITE_SUPABASE_URL: `${URL_OK}/rest/v1` })).toMatch(/VITE_SUPABASE_URL/)
  })

  it('en vistas previas y en local no exige nada: se ve la demostración', () => {
    expect(problemaDeVariables({})).toBeNull()
    expect(problemaDeVariables({ VERCEL_ENV: 'preview' })).toBeNull()
  })

  it('nunca deja publicar la llave secreta, ni la muestra en el mensaje', () => {
    for (const llave of ['sb_secret_inventada', jwt('service_role')]) {
      const mensaje = problemaDeVariables({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: llave })
      expect(mensaje).toMatch(/SECRETA/)
      expect(mensaje).not.toContain(llave)
    }
    expect(problemaDeVariables({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: jwt('anon') })).toBeNull()
  })
})
