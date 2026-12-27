import { useEffect } from 'react'
import { ActivityLibrary } from '../activities/ActivityLibrary'
import { SiteFooter } from '../components/site/SiteChrome'
import { loginUrl, useSession } from '../student/session'
import { StudentHeader } from '../student/StudentChrome'
import '../student/student.css'

// Public library of practice activities at /activities.
export default function ActivitiesPage() {
  const { status, user, role } = useSession()
  useEffect(() => { document.title = 'Practice activities | Philomathean' }, [])
  return <main className="st-page">
    <StudentHeader active="activities" />
    <section className="st-course-hero st-hub-hero"><div className="st-wrap">
      <span className="st-eyebrow">Practice activities</span>
      <h1><span>Play your way</span> through tricky topics</h1>
      <p>Games, interactive lessons and PDFs from our teachers. Free for everyone.{status === 'signed-out' && <> <a href={loginUrl('/activities')}>Log in with your student account</a> to save your progress.</>}</p>
    </div></section>
    <section className="st-hub"><div className="st-wrap"><ActivityLibrary uid={role === 'student' ? user.uid : null} /></div></section>
    <SiteFooter />
  </main>
}
