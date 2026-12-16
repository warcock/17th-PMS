import React, { createContext, useContext, useState, useEffect } from 'react'
import { supabase, isDevelopmentMode } from '../lib/supabase'
import { UserRole } from '../types'

interface AuthContextType {
  user: any
  userProfile: any
  /** True once the user_profiles lookup for the current session has settled. */
  profileLoaded: boolean
  /** Personnel record id linked to this account (schema v2). */
  personnelId: string | null
  role: UserRole
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  isDevelopment: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null)
  const [userProfile, setUserProfile] = useState<any>(null)
  const [profileLoaded, setProfileLoaded] = useState(isDevelopmentMode)
  const [personnelId, setPersonnelId] = useState<string | null>(null)
  const [role, setRole] = useState<UserRole>('viewer')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isDevelopmentMode) {
      // Development/demo mode: full administrative access, clearly labeled in UI.
      setUser({ id: 'dev-user', email: 'demo@sasp.local' })
      setUserProfile({ display_name: 'Demo Administrator', role: 'admin' })
      setPersonnelId(null)
      setRole('admin')
      setLoading(false)
      return
    }

    // Check active session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) {
        fetchUserProfile(session.user.id)
      } else {
        setProfileLoaded(true)
      }
      setLoading(false)
    })

    // Listen for auth changes · only real sign-in/out/profile changes matter.
    // Token refreshes (which fire on window focus) are ignored so the app
    // doesn't reload data every time the tab regains focus.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        setUser(session?.user ?? null)
        if (session?.user) fetchUserProfile(session.user.id)
      } else if (event === 'SIGNED_OUT') {
        setUser(null)
        setUserProfile(null)
        setProfileLoaded(true)
        setPersonnelId(null)
        setRole('viewer')
      }
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  const fetchUserProfile = async (userId: string) => {
    setProfileLoaded(false)
    try {
      const { data } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('user_id', userId)
        .single()

      if (data) {
        setUserProfile(data)
        setPersonnelId(data.personnel_id || null)
        setRole(data.role as UserRole)
      } else {
        setUserProfile(null)
        setPersonnelId(null)
        setRole('viewer')
      }
    } finally {
      setProfileLoaded(true)
    }
  }

  const signIn = async (email: string, password: string) => {
    if (isDevelopmentMode) {
      setUser({ id: 'dev-user', email })
      setUserProfile({ display_name: 'Demo Administrator', role: 'admin' })
      setPersonnelId(null)
      setRole('admin')
      return
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) throw error
  }

  const resetPassword = async (email: string) => {
    if (isDevelopmentMode) return
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    })
    if (error) throw error
  }

  const signOut = async () => {
    if (isDevelopmentMode) {
      setUser(null)
      setUserProfile(null)
      setPersonnelId(null)
      setRole('viewer')
      return
    }

    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        profileLoaded,
        personnelId,
        role,
        loading,
        signIn,
        signOut,
        resetPassword,
        isDevelopment: isDevelopmentMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
