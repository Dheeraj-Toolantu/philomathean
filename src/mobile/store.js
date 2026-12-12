// A tiny key–value store on IndexedDB: survives app restarts and holds far more than localStorage's ~5 MB,
// which the paper index (several thousand records) and saved-paper list need.
const DB_NAME = 'philomathean-papers'
let opening = null
const open = () => opening || (opening = new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1)
  request.onupgradeneeded = () => request.result.createObjectStore('kv')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => { opening = null; reject(request.error) }
}))
const run = async (mode, action) => {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode)
    const request = action(tx.objectStore('kv'))
    tx.oncomplete = () => resolve(request?.result)
    tx.onerror = () => reject(tx.error)
  })
}
export const getItem = (key) => run('readonly', (store) => store.get(key)).catch(() => undefined)
export const setItem = (key, value) => run('readwrite', (store) => store.put(value, key)).catch(() => undefined)
export const removeItem = (key) => run('readwrite', (store) => store.delete(key)).catch(() => undefined)
