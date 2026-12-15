import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrototypeUiApp } from './prototype/ui/PrototypeUiApp'
import './prototype/ui/prototype.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrototypeUiApp />
  </StrictMode>,
)
