import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { configure } from '@testing-library/react'

// Con la computadora ocupada, una pantalla puede tardar más de 1 s (el límite normal) en dibujarse.
configure({ asyncUtilTimeout: 5000 })
