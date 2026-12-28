import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import M5App from './M5App.jsx'
import './styles.css'

createRoot(document.getElementById('m5-root')).render(
  <StrictMode>
    <M5App />
  </StrictMode>
)
