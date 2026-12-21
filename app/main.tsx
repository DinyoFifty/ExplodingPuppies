import {createRoot} from 'react-dom/client'
import Home from './page'
import './globals.css'
import {telemetry} from './telemetry'

telemetry.install(window)
createRoot(document.getElementById('game')!).render(<Home/>)
