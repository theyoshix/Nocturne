import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/700.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// For poking at from the console while developing.
if (import.meta.env.DEV) void Promise.all([import('./store'), import('./audio/engine')]).then(([store, engine]) => Object.assign(window, { nocturne: { ...store, engine } }))
