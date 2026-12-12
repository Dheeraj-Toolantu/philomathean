import { useState } from 'react'
import { Eye, EyeOff, LogOut, X } from 'lucide-react'
import { authErrorMessage, resetStudentPassword, signInStudent, signOutStudent, signUpStudent } from '../firebase/student'
import { loginIdToEmail } from '../firebase/loginId'

// Why the login screen opened: browsing never needs an account, solutions and downloads do.
const REASONS = {
  solution: ['Log in to see the solution', 'Step-by-step solutions are for registered students. It only takes a minute.'],
  download: ['Log in to download', 'Save papers on your phone and revise without internet once you’re logged in.'],
  account: ['Your account', 'Log in to see solutions, download papers and manage your plan.'],
}
const Brand = ({ reason }) => {
  const [title, text] = REASONS[reason] || ['Past papers', 'Question papers, mark schemes and step-by-step solutions — in your pocket.']
  return <div className="ms-brand">
    <img src="./logo.png" alt="" width="72" height="72" />
    <h1>{title}</h1>
    <p>{text}</p>
  </div>
}
const Close = ({ onClose }) => onClose ? <button type="button" className="mv-icon ms-close" onClick={onClose} aria-label="Close"><X size={24} /></button> : null

export default function SignIn({ reason, onClose }) {
  const [mode, setMode] = useState('login')
  const [values, setValues] = useState({ name: '', id: '', password: '' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })
  const set = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }))
  const signup = mode === 'signup'

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage({ type: '', text: '' })
    try {
      if (signup) await signUpStudent({ name: values.name, email: values.id, password: values.password, curriculum: '', grade: '' })
      else await signInStudent(values.id, values.password)
    } catch (error) {
      setMessage({ type: 'error', text: authErrorMessage(error) })
      setBusy(false)
    }
  }
  const forgot = async () => {
    if (!values.id.includes('@')) return setMessage({ type: 'error', text: 'Enter your email address above first. If you use a login ID from the institute, ask them to reset your password.' })
    try { await resetStudentPassword(loginIdToEmail(values.id)); setMessage({ type: 'ok', text: 'We’ve emailed you a link to choose a new password.' }) } catch (error) { setMessage({ type: 'error', text: authErrorMessage(error) }) }
  }

  return <main className="ms-auth">
    <Close onClose={onClose} />
    <Brand reason={reason} />
    <form className="ms-auth-card" onSubmit={submit}>
      <h2>{signup ? 'Create your student account' : 'Log in to continue'}</h2>
      {signup && <label className="ms-field"><span>Your name</span><input required autoComplete="name" value={values.name} onChange={set('name')} placeholder="e.g. Aarav Shah" /></label>}
      <label className="ms-field"><span>{signup ? 'Email' : 'Email or login ID'}</span>
        <input required type={signup ? 'email' : 'text'} inputMode="email" autoCapitalize="none" autoCorrect="off" autoComplete="username" value={values.id} onChange={set('id')} placeholder={signup ? 'you@example.com' : 'you@example.com or login ID'} />
      </label>
      <label className="ms-field"><span>Password</span>
        <span className="ms-password">
          <input required minLength={signup ? 8 : undefined} type={show ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} value={values.password} onChange={set('password')} placeholder={signup ? 'At least 8 characters' : 'Your password'} />
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
        </span>
      </label>
      {message.text && <p className={message.type === 'ok' ? 'ms-note ms-note-ok' : 'ms-note ms-note-error'} role="alert">{message.text}</p>}
      <button className="mv-button mv-button-primary mv-button-block" type="submit" disabled={busy}>{busy ? <span className="mv-spinner mv-spinner-small mv-spinner-light" /> : signup ? 'Create account' : 'Log in'}</button>
      {!signup && <button type="button" className="ms-link" onClick={forgot}>Forgot password?</button>}
    </form>
    <p className="ms-switch">{signup ? 'Already have an account?' : 'New to Philomathean?'} <button type="button" onClick={() => { setMode(signup ? 'login' : 'signup'); setMessage({ type: '', text: '' }) }}>{signup ? 'Log in' : 'Create an account'}</button></p>
  </main>
}

// Teacher and admin accounts use the website; this app is for students.
export function StudentsOnly({ email, onClose }) {
  return <main className="ms-auth">
    <Close onClose={onClose} />
    <Brand />
    <div className="ms-auth-card">
      <h2>This app is for students</h2>
      <p className="ms-muted">{email} is a staff account. Solutions and downloads in this app are for student accounts. Log out and sign in with a student account to use them.</p>
      <button type="button" className="mv-button mv-button-block" onClick={signOutStudent}><LogOut size={18} /> Log out</button>
    </div>
  </main>
}
