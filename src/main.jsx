import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Counts this browsing session as one website visit (admin panel and teacher portal visits are not counted).
if (!/^\/(admin|teacher)/.test(window.location.pathname)) {
  const track = () => import('./firebase/analytics').then(({ trackVisit }) => trackVisit('web')).catch(() => {})
  if ('requestIdleCallback' in window) window.requestIdleCallback(track, { timeout: 5000 }); else setTimeout(track, 2000)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
