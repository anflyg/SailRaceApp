import { createRoot } from 'react-dom/client'
import '../styles/theme.css'
import '../index.css'
import '../App.css'
import { FullRaceApp } from './FullRaceApp'

createRoot(document.getElementById('root')!).render(<FullRaceApp />)
