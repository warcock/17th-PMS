import { Outlet, Link, useLocation } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '../contexts/AuthContext'
import { isDark, setTheme } from '../lib/theme'
import { usePermissions } from '../lib/permissions'
import { Sun, Moon, ChevronDown, Menu } from 'lucide-react'
import { useDatabase } from '../lib/store'
import { useModuleTable } from '../lib/moduleDb'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import type { ApplicationRow } from '../types/recruitment'
import { PromotionMonitorButton } from './PromotionMonitor'
import {
  ShieldCheck, FolderOpen, FileSignature, GraduationCap, Network,
  Scale, History, ScrollText, Settings, LogOut, Landmark, Medal,
  ClipboardList, Users, Ban, ClipboardCheck, ListChecks, FileText,
  BookOpen, Link2, Archive, KeyRound, CalendarDays,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface NavItem {
  name: string
  href: string
  icon: LucideIcon
  perm: string
}

interface NavGroup {
  name: string
  items: NavItem[]
}

const navigation: NavGroup[] = [
  {
    name: 'Command',
    items: [
      { name: 'Overview', href: '/app', icon: ShieldCheck, perm: 'dashboard.view' },
      { name: 'Personnel Files', href: '/personnel', icon: FolderOpen, perm: 'personnel.view' },
      { name: 'PAR Requests', href: '/pars', icon: FileSignature, perm: 'par.submit' },
      { name: 'Promotions', href: '/promotions', icon: Medal, perm: 'promotions.view' },
    ],
  },
  {
    name: 'Recruitment',
    items: [
      { name: 'Applications', href: '/applications', icon: ClipboardList, perm: 'applications.view' },
      { name: 'Trainee List', href: '/trainees', icon: Users, perm: 'trainees.view' },
      { name: 'Recruitment Calendar', href: '/recruitment-calendar', icon: CalendarDays, perm: 'recruitment_events.view' },
      { name: 'Blacklist', href: '/blacklist', icon: Ban, perm: 'blacklist.view' },
    ],
  },
  {
    name: 'Training',
    items: [
      { name: 'Cadets', href: '/cadets', icon: GraduationCap, perm: 'cadets.manage' },
      { name: 'FTO Reports', href: '/fto-reports', icon: ClipboardCheck, perm: 'fto.reports.view' },
      { name: 'FTO Checklists', href: '/fto-checklists', icon: ListChecks, perm: 'fto.checklists.view' },
      { name: 'Practice Tests', href: '/practice-tests', icon: FileText, perm: 'practice_tests.view' },
    ],
  },
  {
    name: 'Department',
    items: [
      { name: 'Subdivisions', href: '/subdivisions', icon: Network, perm: 'subdivisions.view' },
      { name: 'Trooper SOPs', href: '/sops', icon: BookOpen, perm: 'sops.view' },
      { name: 'Resource Guide', href: '/resources', icon: Link2, perm: 'resources.view' },
      { name: 'Disciplinary Register', href: '/discipline', icon: Scale, perm: 'discipline.view' },
      { name: 'Career Activity', href: '/career', icon: History, perm: 'career.view' },
    ],
  },
  {
    name: 'Archives',
    items: [
      { name: 'Resigned Personnel', href: '/resigned', icon: Archive, perm: 'resigned.view' },
      { name: 'Cadet Graduates', href: '/cadet-graduates', icon: GraduationCap, perm: 'cadets.manage' },
    ],
  },
  {
    name: 'Administration',
    items: [
      { name: 'Audit Log', href: '/audit', icon: ScrollText, perm: 'audit.view' },
      { name: 'Permissions', href: '/permissions', icon: KeyRound, perm: 'permissions.manage' },
      { name: 'System Settings', href: '/settings', icon: Settings, perm: 'settings.manage' },
    ],
  },
]

// Live count of applications awaiting review · mounted only when the nav
// item is visible so users without applications.view never query the table.
function PendingApplicationsBadge() {
  const apps = useModuleTable<ApplicationRow>('applications')
  useEffect(() => {
    if (isDevelopmentMode) return
    const ch = supabase
      .channel('applications-badge')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, () => void apps.refresh())
      .subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [apps.refresh])
  const pending = apps.rows.filter((a) => a.status === 'pending_review').length
  if (pending === 0) return null
  return <span className="chip bg-amberSoft text-amber">{pending}</span>
}

export default function Layout() {
  const location = useLocation()
  const { userProfile, role, signOut, isDevelopment, personnelId } = useAuth()
  const { db } = useDatabase()
  const { can } = usePermissions()

  const pendingPars = db?.pars.filter((p) => ['submitted', 'under_review', 'info_requested'].includes(p.status)).length ?? 0
  const myRank = personnelId ? db?.personnel.find((p) => p.id === personnelId)?.rank : null

  // Theme state · class is applied to <html>; persisted in localStorage.
  const [dark, setDark] = useState(isDark)
  const flipTheme = () => {
    const next = !dark
    setTheme(next)
    setDark(next)
  }

  const isActive = (href: string) =>
    href === '/app' ? location.pathname === '/app' : location.pathname.startsWith(href)

  // Permission-filtered groups; empty groups are hidden entirely.
  const visibleGroups = useMemo(
    () =>
      navigation
        .map((g) => ({ ...g, items: g.items.filter((i) => can(i.perm)) }))
        .filter((g) => g.items.length > 0),
    [can]
  )

  // Collapsible groups · open by default; the group containing the active
  // route is forced open on navigation.
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const [navOpen, setNavOpen] = useState(false)
  useEffect(() => {
    setNavOpen(false)
    const active = visibleGroups.find((g) => g.items.some((i) => isActive(i.href)))
    if (active) setClosed((c) => (c[active.name] ? { ...c, [active.name]: false } : c))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, visibleGroups])
  const isGroupOpen = (name: string) => !closed[name]
  const toggleGroup = (name: string) => setClosed((c) => ({ ...c, [name]: !closed[name] }))

  const current = navigation.flatMap((g) => g.items).find((n) => isActive(n.href))

  const initials = (userProfile?.display_name || 'S')
    .split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="flex min-h-screen bg-paper text-ink" style={{ viewTransitionName: 'staff-chip' } as React.CSSProperties}>
      {/* ── Sidebar · drawer below md, sticky rail above ──────────── */}
      {navOpen && (
        <div className="fixed inset-0 z-40 bg-navyDeep/50 md:hidden" onClick={() => setNavOpen(false)} />
      )}
      <aside className={`fixed inset-y-0 left-0 z-50 w-[232px] shrink-0 bg-navyDeep text-cream flex flex-col transition-transform duration-200 ease-out md:sticky md:top-0 md:h-screen md:translate-x-0 md:z-auto ${navOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        {/* Brand */}
        <div className="px-4 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-white/10 border border-white/15 flex items-center justify-center">
              <Landmark className="w-4 h-4" size={16} />
            </div>
            <div>
              <div className="font-semibold text-[15px] leading-none tracking-tight">SASP</div>
              <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/45 mt-1">
                Personnel Administration
              </div>
            </div>
          </div>
          <div className="mt-3 text-[10.5px] text-white/45 leading-relaxed">
            San Andreas State Police · 17th Street
          </div>
        </div>

        {/* Nav · data-lenis-prevent keeps Lenis from hijacking wheel events
            inside this nested scroller */}
        <nav data-lenis-prevent className="flex-1 overflow-y-auto px-2.5 py-3 overscroll-contain">
          {visibleGroups.map((group) => {
            const open = isGroupOpen(group.name)
            return (
              <div key={group.name} className="mt-4 first:mt-0.5">
                <button
                  onClick={() => toggleGroup(group.name)}
                  className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white/35 px-2.5 mb-1 w-full flex items-center justify-between hover:text-white/60 transition-colors"
                >
                  <span>{group.name}</span>
                  <ChevronDown size={10} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
                </button>
                {open && group.items.map((item) => (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={`group relative flex items-center gap-2.5 rounded-sm px-2.5 py-[7px] mb-px text-[12.5px] font-medium transition-colors ${
                      isActive(item.href)
                        ? 'bg-white/10 text-white'
                        : 'text-white/60 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {isActive(item.href) && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 bg-accent" />
                    )}
                    <item.icon size={14} className={isActive(item.href) ? 'text-white' : 'text-white/40 group-hover:text-white/70'} />
                    <span className="flex-1">{item.name}</span>
                    {item.href === '/pars' && pendingPars > 0 && (
                      <span className="chip bg-amberSoft text-amber">{pendingPars}</span>
                    )}
                    {item.href === '/applications' && <PendingApplicationsBadge />}
                  </Link>
                ))}
              </div>
            )
          })}
        </nav>

        {/* Footer */}
        <div className="border-t border-white/10 px-4 py-3.5">
          {personnelId && (
            <Link
              to={`/personnel/${personnelId}`}
              className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 mb-3 text-[12px] font-medium text-white/60 hover:text-white hover:bg-white/5 border border-white/10 transition-colors"
            >
              <FolderOpen size={13} className="text-white/50" />
              My personnel file
            </Link>
          )}
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-white/15 border border-white/20 text-[10.5px] font-bold flex items-center justify-center">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold truncate">{userProfile?.display_name || 'User'}</div>
              <div className="text-[9.5px] uppercase tracking-[0.1em] text-white/40">
                {isDevelopment ? 'Demo · Admin' : (myRank || role)}
              </div>
            </div>
            <button onClick={signOut} className="ml-auto p-1.5 text-white/40 hover:text-white transition-colors" title="Sign out">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main ────────────────────────────────────────────── */}
      <main className="min-w-0 flex-1">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-paper border-b border-line">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[12px] text-muted min-w-0">
              <button
                onClick={() => setNavOpen(true)}
                className="md:hidden -ml-1 p-1.5 rounded text-muted hover:text-ink hover:bg-ivory transition-colors"
                aria-label="Open navigation"
              >
                <Menu size={17} />
              </button>
              <span className="font-medium text-inkSoft hidden sm:inline">SASP Records</span>
              <span className="text-line hidden sm:inline">/</span>
              <span className="text-ink font-medium truncate">{current?.name || 'Overview'}</span>
            </div>
            <div className="flex items-center gap-3">
              <PromotionMonitorButton />
              <button
                onClick={flipTheme}
                className="p-1.5 rounded text-muted hover:text-ink hover:bg-ivory transition-colors"
                title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {dark ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              {isDevelopment && (
                <span className="chip bg-amberSoft text-amber border border-amber/30">
                  DEMO MODE
                </span>
              )}
              {myRank && (
                <span className="chip bg-navyDeep text-white border border-navyDeep/40 hidden sm:inline-flex" title="Your rank">
                  {myRank}
                </span>
              )}
            </div>
          </div>
        </header>

        <div className="max-w-[1440px] mx-auto px-4 py-5 sm:px-6 sm:py-6">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
