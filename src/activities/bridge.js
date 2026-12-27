// Runs a teacher's HTML activity (for example a game made with Claude) safely inside the website and lets it save progress.
// The activity runs in a sandboxed <iframe> with no access to the website, the student's login or Firebase. Browsers block
// localStorage in such a frame, so a small script is added to the page that provides localStorage and window.storage and
// passes what the activity saves to the player (ActivityPage), which stores it for signed-in students.
// Pure functions: no Firebase, easy to test.
import { formatSize, MAX_ACTIVITY_BYTES } from './fileParts.js'

export const MESSAGE_SOURCE = 'philomathean-activity'
export const MAX_STATE_CHARS = 300000
// No allow-same-origin: with it, an uploaded page could act as the signed-in student.
export const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads'

const emptyState = () => ({ local: {}, artifact: {} })
const textMap = (value) => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).filter(([, item]) => typeof item === 'string')) : {}
const cleanState = (value) => ({ local: textMap(value?.local), artifact: textMap(value?.artifact) })
export const readState = (text) => { try { return cleanState(JSON.parse(text)) } catch { return emptyState() } }
export const hasSavedState = (state) => Object.keys(state.local).length + Object.keys(state.artifact).length > 0

// The script added to every activity. `__STATE__` is replaced with the student's saved progress.
const BRIDGE = String.raw`(function () {
  var saved = __STATE__, timer = null
  var send = function (message) { message.source = '${MESSAGE_SOURCE}'; try { parent.postMessage(message, '*') } catch (e) { /* not inside the player */ } }
  var flush = function () { clearTimeout(timer); timer = null; send({ type: 'state', state: { local: saved.local, artifact: saved.artifact } }) }
  var changed = function () { if (!timer) timer = setTimeout(flush, 50) }
  var store = function (data, onChange) {
    var has = function (key) { return Object.prototype.hasOwnProperty.call(data, key) }
    var api = {
      getItem: function (key) { key = String(key); return has(key) ? data[key] : null },
      setItem: function (key, value) { data[String(key)] = String(value); onChange() },
      removeItem: function (key) { delete data[String(key)]; onChange() },
      clear: function () { Object.keys(data).forEach(function (key) { delete data[key] }); onChange() },
      key: function (index) { var keys = Object.keys(data); return index < keys.length ? keys[index] : null }
    }
    return new Proxy(api, {
      get: function (target, key) { if (key === 'length') return Object.keys(data).length; if (typeof key === 'symbol' || key in target) return target[key]; return has(key) ? data[key] : undefined },
      set: function (target, key, value) { target.setItem(key, value); return true },
      deleteProperty: function (target, key) { target.removeItem(key); return true },
      has: function (target, key) { return key in target || has(key) },
      ownKeys: function () { return Object.keys(data) },
      getOwnPropertyDescriptor: function (target, key) { return has(key) ? { value: data[key], writable: true, enumerable: true, configurable: true } : undefined }
    })
  }
  var define = function (name, value) { try { Object.defineProperty(window, name, { value: value, configurable: true, writable: true }) } catch (e) { /* keep the browser's own */ } }
  define('localStorage', store(saved.local, changed))
  define('sessionStorage', store({}, function () {}))
  var data = saved.artifact, own = function (key) { return Object.prototype.hasOwnProperty.call(data, key) }
  define('storage', {
    get: function (key, shared) { key = String(key); return Promise.resolve(own(key) ? { key: key, value: data[key], shared: !!shared } : null) },
    set: function (key, value, shared) { key = String(key); data[key] = String(value); changed(); return Promise.resolve({ key: key, value: data[key], shared: !!shared }) },
    delete: function (key, shared) { key = String(key); var had = own(key); delete data[key]; changed(); return Promise.resolve({ key: key, deleted: had, shared: !!shared }) },
    list: function (prefix, shared) { return Promise.resolve({ keys: Object.keys(data).filter(function (key) { return key.indexOf(prefix || '') === 0 }), prefix: prefix, shared: !!shared }) }
  })
  define('Philomathean', {
    score: function (score, outOf) { send({ type: 'score', score: Number(score), outOf: outOf === undefined ? 100 : Number(outOf) }) },
    complete: function () { send({ type: 'complete' }) }
  })
  addEventListener('pagehide', function () { if (timer) flush() })
})()`

// JSON that is safe inside <script>: a saved "</script>" can't end the script early.
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

// The page to show in the player: the activity with the bridge as its very first script.
export const buildActivityPage = (html, state = emptyState()) => {
  const script = `<script>${BRIDGE.replace('__STATE__', () => scriptJson(cleanState(state)))}</script>`
  const page = /^\s*(<!--[\s\S]*?-->\s*)*<!doctype/i.test(html) ? html : `<!doctype html>\n${html}`
  const lead = page.match(/^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype[^>]*>(?:\s|<!--[\s\S]*?-->)*(?:<html(?:\s[^>]*)?>)?(?:\s|<!--[\s\S]*?-->)*(?:<head(?:\s[^>]*)?>)?/i)[0]
  return lead + script + page.slice(lead.length)
}

// Messages from the frame are untrusted: returns a clean { type, … } or null.
export const readMessage = (data) => {
  if (!data || typeof data !== 'object' || data.source !== MESSAGE_SOURCE) return null
  if (data.type === 'complete') return { type: 'complete' }
  if (data.type === 'state') return { type: 'state', state: cleanState(data.state) }
  if (data.type === 'score' && Number.isFinite(data.score) && Number.isFinite(data.outOf) && data.outOf > 0) {
    return { type: 'score', percent: Math.max(0, Math.min(100, Math.round(data.score / data.outOf * 100))) }
  }
  return null
}

export const newProgress = () => ({ plays: 0, lastScore: null, bestScore: null, completed: false })
export const addPlay = (progress) => ({ ...progress, plays: Math.min(100000, progress.plays + 1) })
export const addScore = (progress, percent) => ({ ...progress, lastScore: percent, bestScore: Math.max(progress.bestScore ?? 0, percent), completed: true })

// Explains the usual mistakes when a teacher uploads or pastes something that can't be played.
export const activityFileError = (html) => {
  const text = String(html || '').trim()
  if (!text) return 'Choose the activity’s HTML file, or paste its code.'
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_ACTIVITY_BYTES) return `This activity is ${formatSize(bytes)}. The limit is ${formatSize(MAX_ACTIVITY_BYTES)}: use fewer or smaller pictures.`
  if (/^https?:\/\/\S+$/.test(text)) return 'This is a link. Open the artifact in Claude, download it as an HTML file (or copy its code), and add that here.'
  if (!text.startsWith('<') && /^\s*(import\s.+from\s|export\s+default\s)/m.test(text)) return 'This is React code, which a browser can’t open directly. Ask Claude: “Convert this into a single self-contained HTML file”, then upload that.'
  if (!/<(html|body|div|main|section|script|canvas|svg)[\s>]/i.test(text)) return 'This doesn’t look like an HTML page. Download the artifact from Claude as an HTML file and upload that.'
  return ''
}
export const activityUrl = (id, origin = '') => `${origin}/activities/${id}`
export const activityShareUrl = (activity, origin) => `https://wa.me/?text=${encodeURIComponent(`Practise “${activity.title}” on Philomathean: ${activityUrl(activity.id, origin)}\nLog in with your student account to save your progress.`)}`

// Teachers paste this into Claude so a game also reports its score.
export const SCORE_PROMPT = 'Please update this activity so that when the student finishes (or finishes a level) it reports the score to my website by running: window.Philomathean?.score(correctAnswers, totalQuestions). Keep saving progress with localStorage, and give me the result as one self-contained HTML file.'
