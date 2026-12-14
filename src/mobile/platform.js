import { Capacitor } from '@capacitor/core'
import { expoPlatform, isExpoApp } from './expoBridge'

// The past-papers section lives only in the Android and iOS apps on phones and tablets.
// - The website never builds or serves it (see vite.config.js, mode "mobile").
// - Inside the app it also refuses desktop-class devices: Chromebooks running the Android app and Macs running
//   the iPad app. (Turn off "Mac availability" in App Store Connect and leave ChromeOS unticked in Play Console too.)
// - `npm run mobile:dev` (Vite dev server) is allowed so the app can be developed in a browser's device mode.
const userAgent = typeof navigator === 'object' ? navigator.userAgent : ''
const desktopClass = /CrOS/.test(userAgent) || (/Macintosh/.test(userAgent) && (navigator.maxTouchPoints || 0) < 2)

// The Capacitor app (android/, ios/) or the Expo app (expo-app/, which shows the hosted build in a WebView).
export const isCapacitorApp = Capacitor.isNativePlatform()
export { isExpoApp }
export const isNativeApp = isCapacitorApp || isExpoApp
export const platform = isExpoApp ? expoPlatform : Capacitor.getPlatform() // 'android' | 'ios' | 'web'
export const devPreview = Boolean(import.meta.env.DEV)
export const allowedDevice = devPreview || (isNativeApp && !desktopClass)
