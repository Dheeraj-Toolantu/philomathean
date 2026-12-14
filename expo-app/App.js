/* global __DEV__ */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

// The Philomathean Past Papers app for Expo (Expo Go, or an EAS build). It shows the phone & tablet app, which
// Firebase Hosting serves at /app/ (built from src/mobile by `vite build --mode expo`), in a WebView, and does the
// native work for it: downloading PDFs into the app's own storage, reading them back and sharing them. The web side
// of this bridge is src/mobile/expoBridge.js.
const APP_URL = 'https://philomathean-a2c93.web.app/app/'
const APP_ORIGIN = new URL(APP_URL).origin
const BLUE = '#1e3989'
const CHUNK = 512 * 1024 // characters of base64 per message back into the WebView

// Directory.Data / Directory.Cache from @capacitor/filesystem, as src/mobile/files.js names them.
const root = (directory) => (directory === 'CACHE' ? Paths.cache : Paths.document)
const safe = (path) => String(path).split('/').filter((part) => part && part !== '..' && part !== '.')
const fileAt = (directory, path) => new File(root(directory), ...safe(path))
const folderFor = (file) => { const folder = file.parentDirectory; if (!folder.exists) folder.create({ intermediates: true, idempotent: true }); return folder }

// Only https links from Firebase Storage are downloaded (the app's papers); nothing else.
const allowedDownload = (url) => /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|[a-z0-9-]+\.firebasestorage\.app)\//.test(url)

const handlers = {
  async exists({ path, directory }) { return fileAt(directory, path).exists },
  async size({ path, directory }) { return fileAt(directory, path).size },
  async download({ url, path, directory }, progress) {
    if (!allowedDownload(url)) throw new Error('This link cannot be downloaded')
    const file = fileAt(directory, path)
    folderFor(file)
    const done = await File.downloadFileAsync(url, file, {
      idempotent: true,
      onProgress: ({ bytesWritten, totalBytes }) => { if (totalBytes > 0) progress(bytesWritten / totalBytes) },
    })
    return done.size
  },
  async read({ path, directory }) { return fileAt(directory, path).base64() },
  async copy({ from, directory, to, toDirectory }) {
    const target = fileAt(toDirectory, to)
    folderFor(target)
    if (target.exists) target.delete()
    await fileAt(directory, from).copy(target)
    return true
  },
  async delete({ path, directory }) {
    const parts = safe(path)
    if (!parts.length) return true
    const file = new File(root(directory), ...parts)
    if (file.exists) { file.delete(); return true }
    const folder = new Directory(root(directory), ...parts)
    if (folder.exists) folder.delete()
    return true
  },
  async share({ path, directory, name }) {
    const copy = fileAt('CACHE', `share/${safe(name).join('-') || 'paper.pdf'}`)
    await handlers.copy({ from: path, directory, to: `share/${copy.name}`, toDirectory: 'CACHE' })
    if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device')
    await Sharing.shareAsync(copy.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Save or send this paper' })
    return true
  },
}

// Set before the page's own scripts run, so src/mobile/expoBridge.js sees it.
const beforeLoad = `window.__PHILO_EXPO__ = { platform: ${JSON.stringify(Platform.OS)} }; true;`

export default function App() {
  const web = useRef(null)
  const [failed, setFailed] = useState(false)
  const [canGoBack, setCanGoBack] = useState(false)

  const send = useCallback((script) => web.current?.injectJavaScript(`${script};true;`), [])
  const reply = useCallback((id, ok, payload) => {
    if (ok && typeof payload === 'string' && payload.length > CHUNK) {
      for (let i = 0; i < payload.length; i += CHUNK) {
        const last = i + CHUNK >= payload.length
        send(`window.__philoBridge && window.__philoBridge.reply(${id}, true, ${JSON.stringify(payload.slice(i, i + CHUNK))}, ${!last})`)
      }
      return
    }
    send(`window.__philoBridge && window.__philoBridge.reply(${id}, ${ok}, ${JSON.stringify(payload ?? null)}, false)`)
  }, [send])

  const onMessage = useCallback(async (event) => {
    // Only the app's own pages may ask for native work.
    if (!event.nativeEvent.url?.startsWith(APP_ORIGIN)) return
    let message
    try { message = JSON.parse(event.nativeEvent.data) } catch { return }
    const handler = handlers[message?.type]
    if (!handler || typeof message.id !== 'number') return
    try {
      const result = await handler(message, (value) => send(`window.__philoBridge && window.__philoBridge.progress(${message.id}, ${Number(value) || 0})`))
      reply(message.id, true, result)
    } catch (error) {
      reply(message.id, false, String(error?.message || error))
    }
  }, [reply, send])

  // Android back button: go back inside the app first.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) { web.current?.goBack(); return true }
      return false
    })
    return () => sub.remove()
  }, [canGoBack])

  // Links to other sites (WhatsApp, offers in announcements…) open outside the app.
  const onShouldStart = useCallback((request) => {
    if (request.url.startsWith(APP_ORIGIN) || request.url.startsWith('about:') || request.url.startsWith('blob:') || request.url.startsWith('data:')) return true
    if (request.isTopFrame === false) return true // Firebase sign-in helpers load in hidden frames
    Linking.openURL(request.url).catch(() => {})
    return false
  }, [])

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={BLUE} />
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        {failed ? (
          <View style={styles.center}>
            <Text style={styles.title}>No connection</Text>
            <Text style={styles.text}>Connect to the internet and try again.</Text>
            <Pressable style={styles.button} onPress={() => { setFailed(false); web.current?.reload() }}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}
        <WebView
          ref={web}
          source={{ uri: APP_URL }}
          style={[styles.web, failed && styles.hidden]}
          injectedJavaScriptBeforeContentLoaded={beforeLoad}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={onShouldStart}
          setSupportMultipleWindows={false}
          onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
          onError={() => setFailed(true)}
          onHttpError={(event) => { if (event.nativeEvent.statusCode >= 500) setFailed(true) }}
          startInLoadingState
          renderLoading={() => <View style={styles.loading}><ActivityIndicator color="#fff" size="large" /></View>}
          originWhitelist={['https://*', 'about:*', 'blob:*', 'data:*']}
          javaScriptEnabled
          domStorageEnabled
          allowsBackForwardNavigationGestures={false}
          allowsInlineMediaPlayback
          bounces={false}
          overScrollMode="never"
          pullToRefreshEnabled={false}
          textZoom={100}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          webviewDebuggingEnabled={__DEV__}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BLUE },
  web: { flex: 1, backgroundColor: '#f4f6fb' },
  hidden: { display: 'none' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#f4f6fb' },
  title: { fontSize: 20, fontWeight: '700', color: BLUE, marginBottom: 8 },
  text: { fontSize: 15, color: '#475569', textAlign: 'center', marginBottom: 20 },
  button: { backgroundColor: BLUE, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
})
