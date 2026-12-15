// Bridge to the Expo app (expo-app/), which shows this app in a WebView. The WebView page has no Capacitor, so the
// native work (downloading PDFs into the app's storage, reading them back, sharing) is done by the Expo side:
// requests go out with ReactNativeWebView.postMessage and answers come back through window.__philoBridge.
const bridge = typeof window === 'object' ? window.ReactNativeWebView : undefined
export const isExpoApp = Boolean(bridge)
export const expoPlatform = (typeof window === 'object' && window.__PHILO_EXPO__?.platform) || 'ios'

let seq = 0
const pending = new Map()
if (isExpoApp) {
  window.__philoBridge = {
    // A reply may arrive in several chunks (large PDFs as base64): `more` is true until the last one.
    reply(id, ok, payload, more) {
      const call = pending.get(id)
      if (!call) return
      if (more) { call.chunks.push(payload); return }
      pending.delete(id)
      if (!ok) { call.reject(Object.assign(new Error(payload || 'failed'), { code: 'native' })); return }
      call.resolve(call.chunks.length ? call.chunks.join('') + (payload || '') : payload)
    },
    progress(id, value) { pending.get(id)?.onProgress?.(value) },
  }
}

export const callNative = (type, args = {}, onProgress) => new Promise((resolve, reject) => {
  const id = ++seq
  pending.set(id, { resolve, reject, onProgress, chunks: [] })
  bridge.postMessage(JSON.stringify({ id, type, ...args }))
})

export const base64ToBytes = (base64) => {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}
