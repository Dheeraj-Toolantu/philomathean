// Test papers teachers upload as PDFs. testPapers/{id} holds the details, testPapers/{id}/parts the file.
// Teachers and administrators see every paper; students see only the ones a teacher has shared with them.
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, where } from 'firebase/firestore'
import { db } from './config'
import { deleteWithFile, downloadParts, saveWithFile } from './fileParts'

const clean = (value, max) => String(value ?? '').trim().slice(0, max)
const rows = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
const paperRef = (id) => doc(db, 'testPapers', id)

export const listTestPapers = async (max = 500) => rows(await getDocs(query(collection(db, 'testPapers'), orderBy('testDate', 'desc'), limit(max))))
export const subscribeSharedPapers = (onChange) => onSnapshot(query(collection(db, 'testPapers'), where('shared', '==', true)),
  (snapshot) => onChange(rows(snapshot).sort((a, b) => b.testDate.localeCompare(a.testDate))), () => onChange([]))

// `file` = { name, bytes }, only needed for a new paper or to replace the PDF.
export const saveTestPaper = (existing, values, file, teacher, onProgress) => saveWithFile(existing ? paperRef(existing.id) : doc(collection(db, 'testPapers')), existing, {
  title: clean(values.title, 120), subject: clean(values.subject, 60), kind: values.kind, batch: clean(values.batch, 80), testDate: clean(values.testDate, 10), notes: clean(values.notes, 500),
  shared: Boolean(values.shared), fileName: clean(file ? file.name : existing.fileName, 200), fileSize: file ? file.bytes.length : existing.fileSize,
  teacherUid: teacher.uid, teacherName: clean(teacher.name, 80), createdAt: existing?.createdAt || serverTimestamp(), updatedAt: serverTimestamp(),
}, file?.bytes, onProgress)
export const deleteTestPaper = (paper) => deleteWithFile(paperRef(paper.id), paper)

// Opens the PDF in a new tab. The tab is opened straight away (browsers block tabs opened after a wait) and filled when
// the file arrives; if the browser still refuses, the PDF downloads instead.
export const openTestPaper = async (paper) => {
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(new Blob([await downloadParts(paperRef(paper.id), paper)], { type: 'application/pdf' }))
    if (tab) tab.location.replace(url)
    else Object.assign(document.createElement('a'), { href: url, download: paper.fileName || `${paper.title}.pdf` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000)
  } catch (error) {
    tab?.close()
    throw error
  }
}
