// App announcements, updates and offers. Admins write them in the admin panel (Announcements tab); the phone & tablet
// app shows them in its inbox and, if asked, as a pop-up and a phone notification. Data model (see firestore.rules):
//   announcements/{id}        { title, body, kind, audience, imageUrl, imagePath, linkUrl, linkLabel, popup, push,
//                               expiresOn, published, createdAt, updatedAt, createdBy, pushSentAt, pushResult }
//   pushDevices/{token}       { token, platform, audience, uid, updatedAt }  phones that agreed to notifications
//   announcement-images/{id}/ pictures (Storage)
import { addDoc, collection, deleteDoc, doc, getCountFromServer, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, storage } from './config'

const announcements = collection(db, 'announcements')
const rows = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
const fields = (values) => ({
  title: values.title.trim(),
  body: values.body.trim(),
  kind: values.kind,
  audience: values.audience,
  linkUrl: values.linkUrl?.trim() || '',
  linkLabel: values.linkLabel?.trim() || '',
  popup: Boolean(values.popup),
  push: Boolean(values.push),
  expiresOn: values.expiresOn || '',
  published: values.published !== false,
})

// ---------- app ----------
// Live list of published announcements (newest 40). Until the composite index is deployed, falls back to an unordered
// query; the app sorts and filters on the device anyway.
export const subscribeAnnouncements = (onChange) => {
  let stop = onSnapshot(query(announcements, where('published', '==', true), orderBy('createdAt', 'desc'), limit(40)),
    (snapshot) => onChange(rows(snapshot)),
    (error) => {
      if (error.code !== 'failed-precondition') return onChange(null)
      stop = onSnapshot(query(announcements, where('published', '==', true), limit(80)), (snapshot) => onChange(rows(snapshot)), () => onChange(null))
    })
  return () => stop()
}

// Registers this phone for notifications (the token is the document id; see firestore.rules).
export const registerPushDevice = (token, platform, audience, uid) => setDoc(doc(db, 'pushDevices', token), { token, platform, audience, uid: uid || null, updatedAt: serverTimestamp() })

// ---------- admin ----------
export const listAnnouncements = async () => rows(await getDocs(query(announcements, orderBy('createdAt', 'desc'), limit(100))))
export const countPushDevices = async () => (await getCountFromServer(collection(db, 'pushDevices'))).data().count

const uploadImage = async (id, file) => {
  const path = `announcement-images/${id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '-')}`
  await uploadBytes(ref(storage, path), file, { contentType: file.type })
  return { imagePath: path, imageUrl: await getDownloadURL(ref(storage, path)) }
}
const removeImage = (path) => path ? deleteObject(ref(storage, path)).catch(() => {}) : Promise.resolve()

// image: a File to upload, null to remove the current picture, undefined to keep it.
export const saveAnnouncement = async ({ id, values, image, previous, uid }) => {
  const data = { ...fields(values), updatedAt: serverTimestamp(), updatedBy: uid }
  let docId = id
  if (!docId) docId = (await addDoc(announcements, { ...data, imageUrl: '', imagePath: '', createdAt: serverTimestamp(), createdBy: uid, pushSentAt: null, pushResult: null })).id
  else await updateDoc(doc(announcements, docId), data)
  if (image) {
    const uploaded = await uploadImage(docId, image)
    await updateDoc(doc(announcements, docId), uploaded)
    await removeImage(previous?.imagePath)
  } else if (image === null && previous?.imagePath) {
    await updateDoc(doc(announcements, docId), { imageUrl: '', imagePath: '' })
    await removeImage(previous.imagePath)
  }
  return docId
}

export const deleteAnnouncement = async (item) => {
  await deleteDoc(doc(announcements, item.id))
  await removeImage(item.imagePath)
}

// Phone notifications are sent by the sendAnnouncementPush Cloud Function (it needs the server key, which a browser must
// never hold). Loaded on demand so the website bundle stays small.
export const sendAnnouncementPush = async (id) => {
  const [{ getFunctions, httpsCallable }, { firebaseApp }] = await Promise.all([import('firebase/functions'), import('./config')])
  const { data } = await httpsCallable(getFunctions(firebaseApp), 'sendAnnouncementPush')({ id })
  return data
}
