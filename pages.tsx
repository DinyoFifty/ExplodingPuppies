import {createRoot} from 'react-dom/client'
import Home from './app/page'
import './app/globals.css'
import {telemetry} from './app/telemetry'

telemetry.install(window)
createRoot(document.getElementById('game')!).render(<Home/>)
