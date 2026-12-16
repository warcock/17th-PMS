import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { Database, emptyDatabase } from '../types'
import { buildSeedDatabase } from './seed'
import { isDevelopmentMode, supabase } from './supabase'
import { supabaseStore } from './supabaseStore'

const STORAGE_KEY = 'sasp-pms-v2'

interface StoreContextValue {
  db: Database | null
  loading: boolean
  source: 'local' | 'supabase'
  /** Last persistence failure, if any · null when saves are healthy. */
  persistError: string | null
  clearPersistError: () => void
  /** Apply a mutation to the database; persists and triggers re-render.
   *  Returns the persistence promise in Supabase mode so callers that write
   *  FK-dependent rows elsewhere (e.g. applications.cadet_id → personnel) can
   *  await the parent rows landing first. Resolves immediately in demo mode. */
  mutate: (fn: (draft: Database) => void, audit?: { actor: string; action: string; entity: string; entityId?: string | null; summary?: string }) => Promise<void> | undefined
  reset: () => void
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined)

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v))
}

function loadLocal(): Database {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Database
      if (parsed && Array.isArray(parsed.personnel)) {
        // merge defaults for forward-compat
        const base = emptyDatabase()
        return { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) }, seq: { ...base.seq, ...(parsed.seq || {}) } }
      }
    }
  } catch (e) {
    console.error('Failed to load local database', e)
  }
  return buildSeedDatabase()
}

function saveLocal(db: Database) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch (e) {
    console.error('Failed to save local database', e)
  }
}

export function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<Database | null>(null)
  const [loading, setLoading] = useState(true)
  const [persistError, setPersistError] = useState<string | null>(null)
  const dbRef = useRef<Database | null>(null)
  dbRef.current = db

  const load = useCallback(async () => {
    setLoading(true)
    if (isDevelopmentMode) {
      setDb(loadLocal())
      setLoading(false)
      return
    }
    try {
      const remote = await supabaseStore.load()
      setDb(remote ?? buildSeedDatabase())
    } catch (e) {
      console.error('Supabase load failed', e)
      setDb(buildSeedDatabase())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Reload remote data only when the signed-in identity actually changes.
  // Supabase fires auth events on window focus (token refresh) — without the
  // user-id guard every tab refocus would flash the loading screen.
  const lastUserIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (isDevelopmentMode || !supabase?.auth) return
    void supabase.auth.getSession().then(({ data: { session } }) => {
      lastUserIdRef.current = session?.user?.id ?? null
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null
      if (event === 'SIGNED_OUT') {
        lastUserIdRef.current = null
        load()
        return
      }
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && uid && uid !== lastUserIdRef.current) {
        lastUserIdRef.current = uid
        load()
      }
    })
    return () => subscription.unsubscribe()
  }, [load])

  // Synchronous, StrictMode-safe mutation: compute the next database outside
  // of setState updaters so side effects (id generation, persistence) run once.
  const mutate = useCallback(
    (fn: (draft: Database) => void, audit?: { actor: string; action: string; entity: string; entityId?: string | null; summary?: string }) => {
      const prev = dbRef.current
      if (!prev) return
      const draft = clone(prev)
      fn(draft)
      if (audit) {
        draft.audit.unshift({
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          actor: audit.actor,
          action: audit.action,
          entity: audit.entity,
          entityId: audit.entityId ?? null,
          summary: audit.summary || audit.action,
          before: null,
          after: null,
          at: new Date().toISOString(),
        })
        if (draft.audit.length > 2000) draft.audit.length = 2000
      }
      dbRef.current = draft
      setDb(draft)
      if (isDevelopmentMode) {
        saveLocal(draft)
        return undefined
      }
      setPersistError(null)
      return supabaseStore.persist(draft, prev).catch((e) => {
        console.error('Supabase persist failed', e)
        setPersistError(e?.message || 'Save failed · check your connection and permissions.')
      })
    },
    []
  )

  const reset = useCallback(() => {
    const prev = dbRef.current ?? emptyDatabase()
    const fresh = buildSeedDatabase()
    dbRef.current = fresh
    setDb(fresh)
    if (isDevelopmentMode) {
      saveLocal(fresh)
    } else {
      supabaseStore.persist(fresh, prev).catch((e) => console.error('Supabase seed persist failed', e))
    }
  }, [])

  const value = useMemo<StoreContextValue>(
    () => ({ db, loading, source: (isDevelopmentMode ? 'local' : 'supabase') as 'local' | 'supabase', persistError, clearPersistError: () => setPersistError(null), mutate, reset }),
    [db, loading, persistError, mutate, reset]
  )

  return (
    <StoreContext.Provider value={value}>
      {children}
      {persistError && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] max-w-lg w-[calc(100%-2rem)]">
          <div className="rounded-xl border border-brick/40 bg-brickSoft text-brick px-4 py-3 shadow-lg flex items-start gap-3">
            <div className="flex-1 text-[13px] leading-snug">
              <span className="font-semibold">Save failed.</span> {persistError}
              <div className="text-[11.5px] opacity-80 mt-0.5">Changes shown on screen may not be stored · do not navigate away.</div>
            </div>
            <button className="text-brick/70 hover:text-brick text-[16px] leading-none" onClick={() => setPersistError(null)}>×</button>
          </div>
        </div>
      )}
    </StoreContext.Provider>
  )
}

export function useDatabase() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useDatabase must be used within DatabaseProvider')
  return ctx
}
