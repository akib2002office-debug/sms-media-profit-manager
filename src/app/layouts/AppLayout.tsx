import { useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import Sidebar from '../../components/layout/Sidebar'
import { useAuth } from '../providers/AuthProvider'

function AppLayout() {
  const { profile, user, signOut } = useAuth()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Unable to sign out.')
      setSigningOut(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            SMS Media Profit Manager
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Financial management and reporting
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-slate-800">
              {profile?.full_name || user?.email || 'Administrator'}
            </p>
            <p className="text-xs text-slate-500">Administrator</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
          >
            <LogOut size={16} />
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </header>

      {signOutError && (
        <p role="alert" className="border-b border-red-200 bg-red-50 px-6 py-2 text-sm text-red-700">
          {signOutError}
        </p>
      )}

      <div className="flex min-h-[calc(100vh-81px)]">
        <Sidebar />
        <main className="min-w-0 flex-1 px-6 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default AppLayout
