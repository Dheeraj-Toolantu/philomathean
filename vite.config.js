import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// `vite build --mode mobile` builds the phone & tablet app (mobile/index.html → dist-mobile), which Capacitor packages
// into the Android and iOS apps. It is never part of the website build (dist), so the website cannot serve it.
export default defineConfig(({ mode }) => mode === 'mobile'
  ? {
    plugins: [react()],
    // Phone notifications on Android need Firebase's google-services.json; without it the app must not register for them.
    define: { 'import.meta.env.VITE_PUSH_ANDROID': JSON.stringify(existsSync('android/app/google-services.json') ? 'true' : '') },
    root: 'mobile',
    base: './',
    publicDir: 'public',
    envDir: '..',
    build: { outDir: '../dist-mobile', emptyOutDir: true, chunkSizeWarningLimit: 1500, target: ['es2022', 'safari16', 'chrome110'] },
  }
  : { plugins: [react()] })
