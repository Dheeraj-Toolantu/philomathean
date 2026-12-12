import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { FileTransfer } from '@capacitor/file-transfer'
import { Share } from '@capacitor/share'
import { loadMemberPdf } from '../firebase/storage'
import { getItem, removeItem, setItem } from './store'
import { isNativeApp } from './platform'

// PDFs are fetched by the phone itself (native HTTP), so Storage needs no CORS setup, and kept in the app's private
// storage: "Saved" papers in Data (kept until the student removes them, readable offline) and recently opened papers
// in Cache (the system may clear it). Other apps can't read either; "Save to phone" hands a copy over the share sheet.
const SAVED = 'saved-papers-v1'
const RECENT = 'recent-papers-v1'
const MAX_CACHED = 12

export const fileId = (paper) => paper.resourceId || paper.id
const savedPath = (paper) => `saved/${fileId(paper)}.pdf`
const cachePath = (paper) => `view/${fileId(paper)}.pdf`

export const isFreePaper = (paper) => paper?.access === 'free' && Boolean(paper.freeDownloadUrl)
export const canOpen = (paper, member) => isFreePaper(paper) || (member && paper?.access === 'premium')

// The download link: free papers carry it; premium ones (solutions) come from memberPaperLinks, readable by Gold only.
const linkFor = async (paper, member) => {
  if (isFreePaper(paper)) return paper.freeDownloadUrl.split('#')[0]
  if (!member) throw Object.assign(new Error('Members only'), { code: 'locked' })
  return (await loadMemberPdf(fileId(paper))).split('#')[0]
}

// ---------- the list of saved papers (metadata only; the PDFs are files) ----------
let saved = null
const savedListeners = new Set()
const loadSaved = async () => { if (!saved) saved = (await getItem(SAVED)) || {}; return saved }
const writeSaved = async (next) => { saved = next; await setItem(SAVED, next); savedListeners.forEach((listener) => listener()) }
export const subscribeSaved = (listener) => { savedListeners.add(listener); if (!saved) loadSaved().then(listener); return () => savedListeners.delete(listener) }
export const getSaved = () => saved
const describe = (paper, set, size) => ({
  id: fileId(paper), title: paper.title, kind: paper.kind, access: paper.access, freeDownloadUrl: paper.freeDownloadUrl, resourceId: fileId(paper),
  name: set?.name || paper.name, subjectLabel: paper.subjectLabel, subjectKey: paper.subjectKey, code: set?.code || paper.code, year: paper.year, session: paper.session,
  topic: paper.topic, paperType: paper.paperType, pathway: paper.pathway, setKey: set?.key || '', size, savedAt: Date.now(),
})

// ---------- download helpers ----------
const fileExists = async (path, directory) => {
  try { await Filesystem.stat({ path, directory }); return true } catch { return false }
}
const nativeDownload = async (url, path, directory, onProgress) => {
  const { uri } = await Filesystem.getUri({ path, directory })
  await Filesystem.mkdir({ path: path.split('/')[0], directory, recursive: true }).catch(() => {})
  const listener = onProgress ? await FileTransfer.addListener('progress', (status) => {
    if (status.url === url && status.lengthComputable && status.contentLength) onProgress(status.bytes / status.contentLength)
  }) : null
  try { await FileTransfer.downloadFile({ url, path: uri, progress: Boolean(onProgress) }) }
  finally { listener?.remove() }
  return (await Filesystem.stat({ path, directory })).size
}
const readNative = async (path, directory) => {
  const { uri } = await Filesystem.getUri({ path, directory })
  const response = await fetch(Capacitor.convertFileSrc(uri))
  if (!response.ok) throw new Error('read failed')
  return new Uint8Array(await response.arrayBuffer())
}
// Browser development preview: fetch straight from Storage and keep saved copies in IndexedDB.
const webFetch = async (url) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('download failed')
  return new Uint8Array(await response.arrayBuffer())
}

const trimCache = async (keepId) => {
  const recent = ((await getItem(RECENT)) || []).filter((id) => id !== keepId)
  const next = [keepId, ...recent]
  for (const id of next.slice(MAX_CACHED)) await Filesystem.deleteFile({ path: `view/${id}.pdf`, directory: Directory.Cache }).catch(() => {})
  await setItem(RECENT, next.slice(0, MAX_CACHED))
}

// The PDF's bytes for the viewer: from the saved copy, the recent-papers cache, or a fresh download.
export const loadPdfData = async (paper, member, onProgress) => {
  const list = await loadSaved()
  if (!isNativeApp) {
    const local = list[fileId(paper)] && await getItem(`file:${fileId(paper)}`)
    return local || webFetch(await linkFor(paper, member))
  }
  if (list[fileId(paper)] && await fileExists(savedPath(paper), Directory.Data)) return readNative(savedPath(paper), Directory.Data)
  if (!(await fileExists(cachePath(paper), Directory.Cache))) await nativeDownload(await linkFor(paper, member), cachePath(paper), Directory.Cache, onProgress)
  trimCache(fileId(paper))
  return readNative(cachePath(paper), Directory.Cache)
}

// Keeps a paper on the device so it opens offline (the "Saved" tab).
export const savePaper = async (paper, set, member, onProgress) => {
  const list = await loadSaved()
  let size
  if (!isNativeApp) {
    const data = await webFetch(await linkFor(paper, member))
    await setItem(`file:${fileId(paper)}`, data)
    size = data.byteLength
  } else if (await fileExists(cachePath(paper), Directory.Cache)) {
    await Filesystem.mkdir({ path: 'saved', directory: Directory.Data, recursive: true }).catch(() => {})
    await Filesystem.copy({ from: cachePath(paper), directory: Directory.Cache, to: savedPath(paper), toDirectory: Directory.Data })
    size = (await Filesystem.stat({ path: savedPath(paper), directory: Directory.Data })).size
  } else {
    size = await nativeDownload(await linkFor(paper, member), savedPath(paper), Directory.Data, onProgress)
  }
  await writeSaved({ ...list, [fileId(paper)]: describe(paper, set, size) })
}

export const removeSaved = async (id) => {
  const list = { ...(await loadSaved()) }
  delete list[id]
  if (isNativeApp) await Filesystem.deleteFile({ path: `saved/${id}.pdf`, directory: Directory.Data }).catch(() => {})
  else await removeItem(`file:${id}`)
  await writeSaved(list)
}

export const removeAllSaved = async () => {
  if (isNativeApp) await Filesystem.rmdir({ path: 'saved', directory: Directory.Data, recursive: true }).catch(() => {})
  else for (const id of Object.keys(await loadSaved())) await removeItem(`file:${id}`)
  await writeSaved({})
}

// "Save to phone": the system share sheet (Save to Files, Google Drive, WhatsApp…) with a copy named after the paper.
export const exportPaper = async (paper, set, member) => {
  if (!isNativeApp) return false
  const list = await loadSaved()
  if (!list[fileId(paper)]) await savePaper(paper, set, member)
  const name = `${[paper.subjectLabel, (set?.code || paper.code || '').replace('/', '-'), paper.session, paper.year, describeKind(paper.kind)].filter(Boolean).join(' ')}.pdf`.replace(/[\\/:*?"<>|]+/g, '-')
  await Filesystem.mkdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => {})
  await Filesystem.copy({ from: savedPath(paper), directory: Directory.Data, to: `share/${name}`, toDirectory: Directory.Cache })
  const { uri } = await Filesystem.getUri({ path: `share/${name}`, directory: Directory.Cache })
  await Share.share({ title: name, files: [uri], dialogTitle: 'Save or send this paper' })
  return true
}
const describeKind = (kind) => ({ 'mark-scheme': 'Mark scheme', 'solved-question-paper': 'Solution' }[kind] || 'Question paper')

export const formatSize = (bytes) => !bytes ? '' : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
