// Saves and reads a file as parts under a Firestore document: {collection}/{id}/parts/{version}-{index}.
// See src/activities/fileParts.js for why files are kept here.
import { Bytes, deleteDoc, doc, getDocFromServer, setDoc } from 'firebase/firestore'
import { joinBytes, partIds, splitBytes } from '../activities/fileParts'
import { db } from './config'

const partRef = (parentRef, id) => doc(db, parentRef.path, 'parts', id)

export const deleteParts = (parentRef, version, count) => Promise.all(partIds(version, count).map((id) => deleteDoc(partRef(parentRef, id)).catch(() => {})))

// Uploads the file under a new version. The caller then saves { version, partCount } on the parent document, so readers
// keep getting the old file until the new one is complete.
export const uploadParts = async (parentRef, bytes, onProgress) => {
  const version = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  const parts = splitBytes(bytes)
  const ids = partIds(version, parts.length)
  try {
    for (const [index, part] of parts.entries()) {
      await setDoc(partRef(parentRef, ids[index]), { data: Bytes.fromUint8Array(part) })
      onProgress?.(Math.round((index + 1) / parts.length * 100))
    }
  } catch (error) {
    await deleteParts(parentRef, version, parts.length)
    throw error
  }
  return { version, partCount: parts.length }
}

export const downloadParts = async (parentRef, { version, partCount }) => {
  const snapshots = await Promise.all(partIds(version, partCount).map((id) => getDocFromServer(partRef(parentRef, id))))
  if (!snapshots.length || snapshots.some((snapshot) => !snapshot.exists())) throw new Error('FILE_MISSING')
  return joinBytes(snapshots.map((snapshot) => snapshot.data().data.toUint8Array()))
}

// Creates or updates a document that carries a file. `bytes` is optional when only the details change.
export const saveWithFile = async (parentRef, existing, data, bytes, onProgress) => {
  const file = bytes ? await uploadParts(parentRef, bytes, onProgress) : { version: existing.version, partCount: existing.partCount }
  try {
    await setDoc(parentRef, { ...data, ...file })
  } catch (error) {
    if (bytes) await deleteParts(parentRef, file.version, file.partCount)
    throw error
  }
  if (bytes && existing) await deleteParts(parentRef, existing.version, existing.partCount)
}
export const deleteWithFile = async (parentRef, { version, partCount }) => {
  await deleteDoc(parentRef)
  await deleteParts(parentRef, version, partCount)
}
