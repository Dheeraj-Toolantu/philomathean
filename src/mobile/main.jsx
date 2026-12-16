import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { StatusBar, Style } from '@capacitor/status-bar'
import { allowedDevice, isCapacitorApp, platform } from './platform'
import './mobile.css'

// Entry point of the Android / iOS app (built with `npm run mobile:build`, never part of the website).
const root = createRoot(document.getElementById('root'))
document.documentElement.dataset.platform = platform

if (!allowedDevice) {
  // Opened anywhere other than the phone & tablet app (for example the built files in a desktop browser).
  root.render(<main className="ms-auth"><div className="ms-auth-card">
    <h2>Available on phones and tablets only</h2>
    <p className="ms-muted">The past papers section is part of the Philomathean app for Android and iOS. Install it on your phone or tablet to read and download papers and their solutions.</p>
  </div></main>)
} else {
  if (isCapacitorApp) StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
  // Counts this app session as one visit (shown in the admin panel's Analytics tab).
  import('../firebase/analytics').then(({ trackVisit }) => trackVisit('app')).catch(() => {})
  import('./MobileApp').then(({ default: MobileApp }) => root.render(<StrictMode><MobileApp /></StrictMode>))
}
