import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../app/providers/AuthProvider'

function LoginPage() {
  const { user, profile, loading, signIn } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!loading && user && profile?.role === 'admin') {
    const from = (location.state as { from?: { pathname?: string } } | null)?.from
    return <Navigate to={from?.pathname || '/'} replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await signIn(email, password)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl shadow-black/20 md:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden flex-col justify-between bg-slate-900 p-10 text-white md:flex">
          <div>
            <div className="mb-12 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
              <ShieldCheck size={25} />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">
              SMS Media
            </p>
            <h1 className="mt-3 max-w-sm text-4xl font-semibold leading-tight tracking-tight">
              Profit management, made clear.
            </h1>
            <p className="mt-5 max-w-sm text-sm leading-6 text-slate-400">
              A secure workspace for SMS calculations, monthly settings, and financial reporting.
            </p>
          </div>
          <p className="text-xs text-slate-500">Administrator access only</p>
        </section>

        <section className="p-7 sm:p-10 md:p-12">
          <div className="mb-9">
            <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-800 md:hidden">
              <ShieldCheck size={22} />
            </div>
            <p className="text-sm font-medium text-slate-500">Welcome back</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
              Sign in to your account
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Use your authorized administrator credentials.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700">
                Email address
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 px-3 focus-within:border-slate-500 focus-within:ring-2 focus-within:ring-slate-100">
                <Mail size={17} className="text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="admin@example.com"
                  className="h-12 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="flex items-center rounded-xl border border-slate-200 px-3 focus-within:border-slate-500 focus-within:ring-2 focus-within:ring-slate-100">
                <LockKeyhole size={17} className="text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-12 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-slate-400"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || loading}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-7 text-center text-xs leading-5 text-slate-400">
            Access is managed by your system administrator. Public registration is disabled.
          </p>
        </section>
      </div>
    </main>
  )
}

export default LoginPage
