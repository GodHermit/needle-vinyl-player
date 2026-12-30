import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/nunito/wght.css'
import './index.css'
import App from './App.tsx'
import { DESKTOP } from './platform'
import { player } from './state'
import { connectDesktop } from './state/desktop'
import { connectUpdates } from './state/updates'
import { connectView } from './state/view'

connectView()
if (DESKTOP && window.needle) connectDesktop(window.needle)

// Lists the devices if access was granted on an earlier visit. Never asks and never plays.
void player.init()

// The dev server has nothing to store, and the Mac app is stored already.
if (import.meta.env.PROD && !DESKTOP) connectUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
