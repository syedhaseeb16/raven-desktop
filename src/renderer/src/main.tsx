import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/global.css'
import { applyTheme } from './lib/prefs'
import { setServerTimeZone } from './lib/format'

setServerTimeZone(window.raven.serverTimeZone())

applyTheme()
document.documentElement.dataset.platform = window.raven.platform

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
