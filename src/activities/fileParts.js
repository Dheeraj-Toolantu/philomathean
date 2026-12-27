// Files teachers upload (test papers, practice activities) are stored in Firestore in small parts, because a Firestore
// document holds at most 1 MB. Keeping them there means one set of rules (firestore.rules) decides who can open them,
// and access ends as soon as a teacher stops sharing: there is no public download link. Pure functions, easy to test.
export const PART_BYTES = 700 * 1024
export const MAX_PAPER_BYTES = 20 * 1024 * 1024
export const MAX_ACTIVITY_BYTES = 5 * 1024 * 1024

export const splitBytes = (bytes, size = PART_BYTES) => {
  const parts = []
  for (let start = 0; start < bytes.length; start += size) parts.push(bytes.subarray(start, start + size))
  return parts
}
export const joinBytes = (parts) => {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  parts.forEach((part) => { joined.set(part, offset); offset += part.length })
  return joined
}
export const partIds = (version, count) => Array.from({ length: count || 0 }, (_, index) => `${version}-${index}`)

export const formatSize = (bytes) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`

// Checks the file itself, not only its name: every PDF starts with "%PDF-" (a few bytes in, at most).
export const isPdf = (bytes) => new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')
export const paperFileError = (bytes) => {
  if (!bytes?.length) return 'Choose the test paper as a PDF file.'
  if (bytes.length > MAX_PAPER_BYTES) return `This PDF is ${formatSize(bytes.length)}. The limit is ${formatSize(MAX_PAPER_BYTES)}: compress it and try again.`
  if (!isPdf(bytes)) return 'This isn’t a PDF. In Word or Google Docs, use Save as / Download → PDF, then upload that file.'
  return ''
}
