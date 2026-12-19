import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
import { withViewTransition } from './lib/viewTransition'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { DatabaseProvider, useDatabase } from './lib/store'
import { usePermissions } from './lib/permissions'
import { ToastProvider } from './lib/toast'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import PersonnelArchive from './pages/PersonnelArchive'
import Dossier from './pages/Dossier'
import Pars from './pages/Pars'
import ParDetail from './pages/ParDetail'
import ParShell from './pages/ParShell'
import ParNew from './pages/ParNew'
import Promotions from './pages/Promotions'
import Resources from './pages/Resources'
import Cadets from './pages/Cadets'
import Subdivisions from './pages/Subdivisions'
import Discipline from './pages/Discipline'
import Career from './pages/Career'
import Audit from './pages/Audit'
import Settings from './pages/Settings'
import Permissions from './pages/Permissions'
import Sops from './pages/Sops'
import PracticeTests from './pages/PracticeTests'
import Applications from './pages/Applications'
import ApplicationDossier from './pages/ApplicationDossier'
import Trainees from './pages/Trainees'
import RecruitmentCalendar from './pages/RecruitmentCalendar'
import Blacklist from './pages/Blacklist'
import FtoReports from './pages/FtoReports'
import FtoChecklists from './pages/FtoChecklists'
import ResignedPersonnel from './pages/ResignedPersonnel'
import GraduatedCadets from './pages/GraduatedCadets'
import Login from './pages/Login'
import Landing from './pages/Landing'
import Apply from './pages/Apply'
import Recruitment from './pages/Recruitment'
import DiscordCallback from './pages/DiscordCallback'
import DiscordOAuthForward from './pages/DiscordOAuthForward'
import { ShieldAlert } from 'lucide-react'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, userProfile, profileLoaded, loading, isDevelopment } = useAuth()
  const { loading: dbLoading } = useDatabase()
  const location = useLocation()

  if (loading || dbLoading || (!isDevelopment && !!user && !profileLoaded)) {
    return (
      <div className="min-h-screen bg-paper flex">
        {/* sidebar skeleton */}
        <div className="hidden md:flex w-[232px] shrink-0 bg-navyDeep flex-col gap-3 px-4 py-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-white/10 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-14 bg-white/15 rounded animate-pulse" />
              <div className="h-2.5 w-24 bg-white/10 rounded animate-pulse" />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="h-3 rounded bg-white/10 animate-pulse" style={{ width: `${88 - (i % 3) * 14}%` }} />
            ))}
          </div>
        </div>
        {/* content skeleton */}
        <div className="flex-1 min-w-0 p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <div className="space-y-2">
              <div className="h-3 w-20 bg-line rounded animate-pulse" />
              <div className="h-7 w-56 bg-ink/15 rounded animate-pulse" />
              <div className="h-3 w-72 bg-line rounded animate-pulse" />
            </div>
            <div className="h-9 w-32 bg-ink/10 rounded-lg animate-pulse hidden sm:block" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="card p-5 space-y-3">
                <div className="h-4 w-2/3 bg-ink/10 rounded animate-pulse" />
                <div className="h-3 w-1/2 bg-line rounded animate-pulse" />
                <div className="h-3 w-3/4 bg-line rounded animate-pulse" />
                <div className="h-8 w-full bg-ivory rounded animate-pulse mt-2" />
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!user && !isDevelopment) return <Navigate to="/login" />
  // Discord-authenticated applicants get a session but no staff profile —
  // keep them out of the personnel dashboard. The applications queue is the
  // one staff page they are sent to after landing-page Discord sign-in.
  const onApplications = location.pathname === '/applications' || location.pathname.startsWith('/applications/')
  if (!isDevelopment && user && !userProfile && !onApplications) return <Navigate to="/recruitment" replace />
  return <>{children}</>
}

/** Applications queue. Signed-in applicants have no staff profile, so the permission gate would block the page they were just sent to. */
function ApplicationsEntry() {
  const { userProfile, isDevelopment } = useAuth()
  if (!isDevelopment && !userProfile) return <Applications />
  return <RequirePerm perm="applications.view"><Applications /></RequirePerm>
}

function ApplicationDossierEntry() {
  const { userProfile, isDevelopment } = useAuth()
  if (!isDevelopment && !userProfile) return <ApplicationDossier />
  return <RequirePerm perm="applications.view"><ApplicationDossier /></RequirePerm>
}

/** Client-side gate for new modules · RLS remains the real enforcement. */
function RequirePerm({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { can, loading } = usePermissions()
  if (loading) return null
  if (!can(perm)) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <div className="w-12 h-12 rounded-full bg-brickSoft text-brick flex items-center justify-center mx-auto mb-4">
          <ShieldAlert size={20} />
        </div>
        <div className="font-display text-[20px] font-semibold text-ink mb-2">Restricted section</div>
        <p className="text-[13px] text-muted">
          Your account does not hold the <code className="font-mono text-[11.5px] bg-ivory px-1.5 py-0.5 rounded">{perm}</code> permission.
          Contact an administrator if you believe this is an error.
        </p>
      </div>
    )
  }
  return <>{children}</>
}

/**
 * Intercepts internal link clicks and routes them through the View
 * Transitions API so page changes morph smoothly instead of hard-cutting.
 * React Router's own Link handler respects defaultPrevented, so calling
 * preventDefault here is enough — no stopPropagation needed.
 */
// morph transitions are a public-site treatment only · the internal
// personnel system keeps instant page changes
const PUBLIC_PATHS = ['/', '/apply', '/login', '/recruitment', '/auth']
const isPublicPath = (p: string) => PUBLIC_PATHS.some((x) => (x === '/' ? p === '/' : p === x || p.startsWith(x + '/')))

// public navigations always land at the top · without this the incoming page
// inherits the old scroll offset and the view transition captures a jump
function resetPublicScroll() {
  const lenis = (window as unknown as { __lenis?: { scrollTo: (t: number, o?: { immediate?: boolean }) => void } }).__lenis
  if (lenis) lenis.scrollTo(0, { immediate: true })
  else window.scrollTo(0, 0)
}

function ViewTransitionLinks() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (!isPublicPath(pathname)) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      if (!a) return
      const href = a.getAttribute('href') || ''
      if (!href.startsWith('/') || href.startsWith('//')) return
      if (a.target && a.target !== '_self') return
      if (a.hasAttribute('download')) return
      e.preventDefault()
      // every internal navigation from a public page morphs · the listener is
      // only active on public routes, so moves inside the staff system stay instant
      withViewTransition(() => {
        resetPublicScroll()
        navigate(href)
      })
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [navigate, pathname])
  return null
}

/** The public site is dark-themed by design · force .dark on public routes
 *  and restore the personnel system's saved theme once inside the app. */
function PublicThemeSync() {
  const { pathname } = useLocation()
  useEffect(() => {
    const html = document.documentElement
    if (isPublicPath(pathname)) {
      html.classList.add('dark')
      resetPublicScroll()
    } else {
      const saved = localStorage.getItem('sasp-theme')
      const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
      html.classList.toggle('dark', dark)
    }
  }, [pathname])
  return null
}

function App() {
  // Lenis smooth scroll on every page incl. the public landing site
  // (respects prefers-reduced-motion)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 })
    ;(window as unknown as { __lenis?: Lenis }).__lenis = lenis
    // keep GSAP ScrollTrigger in sync with Lenis' smoothed scroll position
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (t: number) => lenis.raf(t * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => {
      gsap.ticker.remove(tick)
      lenis.destroy()
      delete (window as unknown as { __lenis?: Lenis }).__lenis
      ScrollTrigger.getAll().forEach((st) => st.kill())
    }
  }, [])

  return (
    <AuthProvider>
      <DatabaseProvider>
        <ToastProvider>
        <Router>
          <ViewTransitionLinks />
          <PublicThemeSync />
          <Routes>
            {/* public pages */}
            <Route path="/" element={<Landing />} />
            <Route path="/apply" element={<Apply />} />
            <Route path="/recruitment" element={<Recruitment />} />
            <Route path="/auth/discord/callback" element={<DiscordOAuthForward />} />
            <Route path="/auth/discord" element={<DiscordCallback />} />
            <Route path="/login" element={<Login />} />
            <Route
              path="/*"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="app" element={<Dashboard />} />
              <Route path="personnel" element={<PersonnelArchive />} />
              <Route path="personnel/:id" element={<Dossier />} />
              <Route path="pars" element={<ParShell />}>
                <Route index element={<Pars />} />
                <Route path="new" element={<ParNew />} />
                <Route path=":id" element={<ParDetail />} />
              </Route>
              <Route path="promotions" element={<RequirePerm perm="promotions.view"><Promotions /></RequirePerm>} />
              <Route path="cadets" element={<Cadets />} />
              <Route path="subdivisions" element={<Subdivisions />} />
              <Route path="discipline" element={<Discipline />} />
              <Route path="career" element={<Career />} />
              <Route path="audit" element={<Audit />} />
              <Route path="settings" element={<Settings />} />

              {/* Administration */}
              <Route path="permissions" element={<RequirePerm perm="permissions.manage"><Permissions /></RequirePerm>} />

              {/* Recruitment */}
              <Route path="applications" element={<ApplicationsEntry />} />
              <Route path="applications/:id" element={<ApplicationDossierEntry />} />
              <Route path="trainees" element={<RequirePerm perm="trainees.view"><Trainees /></RequirePerm>} />
              <Route path="recruitment-calendar" element={<RequirePerm perm="recruitment_events.view"><RecruitmentCalendar /></RequirePerm>} />
              <Route path="blacklist" element={<RequirePerm perm="blacklist.view"><Blacklist /></RequirePerm>} />

              {/* Training */}
              <Route path="fto-reports" element={<RequirePerm perm="fto.reports.view"><FtoReports /></RequirePerm>} />
              <Route path="fto-checklists" element={<RequirePerm perm="fto.checklists.view"><FtoChecklists /></RequirePerm>} />
              <Route path="practice-tests" element={<RequirePerm perm="practice_tests.view"><PracticeTests /></RequirePerm>} />

              {/* Department */}
              <Route path="sops" element={<RequirePerm perm="sops.view"><Sops /></RequirePerm>} />
              <Route path="resources" element={<RequirePerm perm="resources.view"><Resources /></RequirePerm>} />

              {/* Archives */}
              <Route path="resigned" element={<RequirePerm perm="resigned.view"><ResignedPersonnel /></RequirePerm>} />
              <Route path="cadet-graduates" element={<RequirePerm perm="cadets.manage"><GraduatedCadets /></RequirePerm>} />
            </Route>
          </Routes>
        </Router>
        </ToastProvider>
      </DatabaseProvider>
    </AuthProvider>
  )
}

export default App
