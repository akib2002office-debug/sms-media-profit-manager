import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase/client'

type AdminProfile = {
  id: string
  full_name: string | null
  role: string
}

type AuthContextValue = {
  user: User | null
  profile: AdminProfile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function getAdminProfile(userId: string): Promise<AdminProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error('Your account has no profile. Ask an administrator to create your admin profile.')
  }
  if (data.role !== 'admin') {
    throw new Error('This account does not have administrator access.')
  }

  return data as AdminProfile
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<AdminProfile | null>(null)
  const [loading, setLoading] = useState(true)

  const syncSession = useCallback(async (session: Session | null) => {
    setUser(session?.user ?? null)
    if (!session?.user) {
      setProfile(null)
      setLoading(false)
      return
    }

    try {
      const adminProfile = await getAdminProfile(session.user.id)
      setProfile(adminProfile)
    } catch {
      setProfile(null)
      await supabase.auth.signOut()
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) {
        setLoading(false)
        return
      }
      void syncSession(data.session)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        window.setTimeout(() => {
          if (active) void syncSession(session)
        }, 0)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [syncSession])

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) throw error
    if (!data.user) throw new Error('Sign-in did not return a user.')

    try {
      const adminProfile = await getAdminProfile(data.user.id)
      setUser(data.user)
      setProfile(adminProfile)
    } catch (error) {
      await supabase.auth.signOut()
      throw error
    }
  }, [])

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    setUser(null)
    setProfile(null)
  }, [])

  const value = useMemo(
    () => ({ user, profile, loading, signIn, signOut }),
    [user, profile, loading, signIn, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
