import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { configure } from '@testing-library/react'
import { dobleToque } from '../src/lib/dobleToque'

// Con la computadora ocupada, una pantalla puede tardar más de 1 s (el límite normal) en dibujarse.
configure({ asyncUtilTimeout: 5000 })

// Las pruebas tocan más rápido que una persona: la espera contra el doble toque se prende en la suya.
dobleToque.espera = 0

// jsdom no desplaza la página: ScrollRestoration lo pide en cada cambio de pantalla.
if (typeof window !== 'undefined') window.scrollTo = () => {}
