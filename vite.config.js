import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// `vite build --mode mobile` builds the phone & tablet app (mobile/index.html → dist-mobile), which Capacitor packages
// into the Android and iOS apps.
// `vite build --mode expo` builds the same app into dist/app (part of `npm run build`, so Firebase Hosting serves it at
// /app/) for the Expo app in expo-app/, which shows it in a WebView. Opened in an ordinary browser it only shows
// "Available on phones and tablets only" (see src/mobile/platform.js): it runs only inside the Expo app.
const mobileApp = (outDir) => ({
  plugins: [react()],
  // Phone notifications on Android need Firebase's google-services.json; without it the app must not register for them.
  define: { 'import.meta.env.VITE_PUSH_ANDROID': JSON.stringify(existsSync('android/app/google-services.json') ? 'true' : '') },
  root: 'mobile',
  base: './',
  publicDir: 'public',
  envDir: '..',
  build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 1500, target: ['es2022', 'safari16', 'chrome110'] },
})

export default defineConfig(({ mode }) => mode === 'expo' ? mobileApp('../dist/app') : mode === 'mobile' ? mobileApp('../dist-mobile') : { plugins: [react()] })
