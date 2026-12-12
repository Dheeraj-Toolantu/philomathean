import { useState } from 'react'
import { Check, Crown, LogOut, MessageCircle, RefreshCw } from 'lucide-react'
import { requestPlanUpgrade, signOutStudent } from '../firebase/student'
import { displayLoginId } from '../firebase/loginId'
import { hasGold } from '../student/access'
import { refreshLibrary, useLibrary } from './library'

const WHATSAPP = 'https://wa.me/919324164073?text=' + encodeURIComponent('Hello Philomathean, I need help with the Past Papers app.')
const when = (time) => !time ? 'not yet' : new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function AccountTab({ session }) {
  const library = useLibrary()
  const { user, profile } = session
  const gold = hasGold(profile)
  const requested = profile?.planRequest?.plan === 'gold'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const name = profile?.displayName || user?.displayName || 'Student'

  const askForGold = async () => {
    setBusy(true)
    setError('')
    try { await requestPlanUpgrade(user.uid, 'gold', 'Requested from the Past Papers app') } catch { setError('Couldn’t send your request. Check your connection and try again.') }
    setBusy(false)
  }

  return <div className="mp-screen">
    <header className="mp-top"><h1>Account</h1></header>
    <section className="ma-profile">
      {profile?.photoURL ? <img src={profile.photoURL} alt="" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
      <div><strong>{name}</strong><small>{displayLoginId(user?.email || '')}</small></div>
    </section>

    <section className={gold ? 'ma-plan ma-plan-gold' : 'ma-plan'}>
      <div className="ma-plan-head"><Crown size={22} /><div><strong>{gold ? 'Gold member' : 'Free plan'}</strong><small>{gold ? (profile.planExpiresAt ? `Active until ${new Date(profile.planExpiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Active') : 'Question papers and mark schemes'}</small></div></div>
      {gold ? <p>You can open every question paper, mark scheme and step-by-step solution.</p>
        : <>
          <ul>
            <li><Check size={16} /> Step-by-step solutions for every paper</li>
            <li><Check size={16} /> Premium papers and mark schemes</li>
            <li><Check size={16} /> Save them all for offline revision</li>
          </ul>
          {requested ? <p className="ma-requested"><Check size={16} /> Request sent. The institute will switch on Gold for you — no payment in the app.</p>
            : <button type="button" className="mv-button mv-button-gold mv-button-block" onClick={askForGold} disabled={busy}><Crown size={18} /> {busy ? 'Sending…' : 'Ask for Gold'}</button>}
          {error && <p className="ms-note ms-note-error" role="alert">{error}</p>}
        </>}
    </section>

    <section className="ma-list">
      <button type="button" onClick={refreshLibrary} disabled={library.refreshing}>
        <RefreshCw size={20} className={library.refreshing ? 'mv-rotating' : ''} />
        <span><strong>Update paper list</strong><small>{library.refreshing ? 'Checking for new papers…' : `Last updated ${when(library.savedAt)}`}</small></span>
      </button>
      <a href={WHATSAPP} target="_blank" rel="noreferrer">
        <MessageCircle size={20} />
        <span><strong>Help on WhatsApp</strong><small>Questions about papers or your account</small></span>
      </a>
      <button type="button" onClick={signOutStudent} className="ma-signout">
        <LogOut size={20} />
        <span><strong>Log out</strong><small>Saved papers stay on this device</small></span>
      </button>
    </section>
    <p className="ma-version">Philomathean Past Papers · version {import.meta.env.VITE_APP_VERSION || '1.0.0'}</p>
  </div>
}
