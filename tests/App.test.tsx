import { render, screen } from '@testing-library/react'
import { App } from '../src/App'

describe('Falta de configuración', () => {
  it('muestra una pantalla clara en lugar de romperse', () => {
    render(<App cliente={null} />)
    expect(screen.getByRole('heading', { name: 'Falta configurar la conexión' })).toBeInTheDocument()
    expect(screen.getByText('VITE_SUPABASE_URL')).toBeInTheDocument()
  })
})
