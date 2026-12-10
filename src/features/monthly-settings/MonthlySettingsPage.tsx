import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Check, RefreshCw, X } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { useAuth } from '../../app/providers/AuthProvider'
import { supabase } from '../../lib/supabase/client'
import { logActivity } from '../../lib/activity/logActivity'

type SettingStatus = 'pending' | 'approved' | 'rejected' | 'superseded'

type SettingRow = {
  id: string
  effective_month: string
  selling_price: number | string
  btrc_rate: number | string
  status: SettingStatus
  created_by: string | null
  approved_by: string | null
  approved_at: string | null
  created_at: string
}

const currentMonth = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const money = (value: number | string) =>
  `৳${Number(value).toLocaleString('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`

const statusStyles: Record<SettingStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  superseded: 'bg-slate-100 text-slate-600',
}

function MonthlySettingsPage() {
  const { user } = useAuth()

  const [settings, setSettings] = useState<SettingRow[]>([])
  const [effectiveMonth, setEffectiveMonth] = useState(currentMonth())
  const [sellingPrice, setSellingPrice] = useState('')
  const [btrcRate, setBtrcRate] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadSettings = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const { data, error: queryError } = await supabase
        .from('monthly_settings')
        .select(
          'id, effective_month, selling_price, btrc_rate, status, created_by, approved_by, approved_at, created_at',
        )
        .order('effective_month', { ascending: false })
        .order('created_at', { ascending: false })

      if (queryError) throw queryError

      setSettings((data ?? []) as SettingRow[])
    } catch (queryError) {
      setError(
        queryError instanceof Error
          ? queryError.message
          : 'Unable to load monthly settings.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  const createSetting = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setMessage('')

    if (!user) {
      setError('Your session has expired. Please sign in again.')
      return
    }

    const price = Number(sellingPrice)
    const rate = Number(btrcRate)

    if (!effectiveMonth || !Number.isFinite(price) || !Number.isFinite(rate) ||
        price < 0 || rate < 0 || sellingPrice.trim() === '' || btrcRate.trim() === '') {
      setError('Enter a valid effective month, selling price and BTRC rate. Values cannot be negative.')
      return
    }

    setSaving(true)

    try {
      const { data, error: insertError } = await supabase
        .from('monthly_settings')
        .insert({
          effective_month: `${effectiveMonth}-01`,
          selling_price: price,
          btrc_rate: rate,
          status: 'pending',
          created_by: user.id,
        })
        .select('id')
        .single()

      if (insertError) throw insertError

      void logActivity({
        userId: user.id,
        action: 'monthly_settings.created',
        entityType: 'monthly_settings',
        entityId: data.id,
        details: {
          effectiveMonth: `${effectiveMonth}-01`,
          sellingPrice: price,
          btrcRate: rate,
          status: 'pending',
        },
      })

      setSellingPrice('')
      setBtrcRate('')
      setMessage('Monthly settings submitted for approval.')
      await loadSettings()
    } catch (insertError) {
      setError(
        insertError instanceof Error
          ? insertError.message
          : 'Unable to create monthly settings.',
      )
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (
    setting: SettingRow,
    nextStatus: 'approved' | 'rejected',
  ) => {
    setError('')
    setMessage('')

    if (!user) {
      setError('Your session has expired. Please sign in again.')
      return
    }

    if (setting.status !== 'pending') {
      setError('Only pending settings can be approved or rejected.')
      return
    }

    setProcessingId(setting.id)

    try {
      if (nextStatus === 'approved') {
        const { data: existing, error: lookupError } = await supabase
          .from('monthly_settings')
          .select('id')
          .eq('effective_month', setting.effective_month)
          .eq('status', 'approved')
          .maybeSingle()

        if (lookupError) throw lookupError

        if (existing) {
          throw new Error(
            'This month already has approved settings. The existing approved record has been preserved.',
          )
        }
      }

      const updateValues =
        nextStatus === 'approved'
          ? {
              status: 'approved',
              approved_by: user.id,
              approved_at: new Date().toISOString(),
            }
          : {
              status: 'rejected',
            }

      const { data, error: updateError } = await supabase
        .from('monthly_settings')
        .update(updateValues)
        .eq('id', setting.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()

      if (updateError) {
        if (updateError.code === '23505') {
          throw new Error(
            'Another settings record for this month has already been approved.',
          )
        }
        throw updateError
      }

      if (!data) {
        throw new Error(
          'This record is no longer pending. Refresh the page and try again.',
        )
      }

      void logActivity({
        userId: user.id,
        action:
          nextStatus === 'approved'
            ? 'monthly_settings.approved'
            : 'monthly_settings.rejected',
        entityType: 'monthly_settings',
        entityId: data.id,
        details: {
          effectiveMonth: setting.effective_month,
          sellingPrice: Number(setting.selling_price),
          btrcRate: Number(setting.btrc_rate),
          previousStatus: 'pending',
          newStatus: nextStatus,
        },
      })

      setMessage(
        nextStatus === 'approved'
          ? 'Monthly settings approved successfully.'
          : 'Monthly settings rejected.',
      )

      await loadSettings()
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : 'Unable to update monthly settings.',
      )
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Monthly Settings"
          description="Manage monthly selling prices and shared BTRC rates. New settings require approval before use."
        />

        <button
          type="button"
          onClick={() => void loadSettings()}
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold text-slate-900">Create monthly settings</h3>
        <p className="mt-1 text-sm text-slate-500">
          Submitted settings remain pending until an administrator approves them.
        </p>

        <form onSubmit={createSetting} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Effective month
              </span>
              <input
                type="month"
                required
                value={effectiveMonth}
                onChange={(event) => setEffectiveMonth(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Selling price per SMS (৳)
              </span>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={sellingPrice}
                onChange={(event) => setSellingPrice(event.target.value)}
                placeholder="e.g. 0.50"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Shared BTRC rate (৳)
              </span>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={btrcRate}
                onChange={(event) => setBtrcRate(event.target.value)}
                placeholder="e.g. 0.0575"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
          >
            <CalendarDays size={16} />
            {saving ? 'Submitting...' : 'Submit for approval'}
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="font-semibold text-slate-900">Settings history</h3>
          <p className="mt-1 text-sm text-slate-500">
            Review submitted, approved and rejected monthly settings.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[950px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Effective month</th>
                <th className="px-4 py-3 text-right">Selling price</th>
                <th className="px-4 py-3 text-right">BTRC rate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Approved</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Loading monthly settings...
                  </td>
                </tr>
              ) : settings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No monthly settings have been created yet.
                  </td>
                </tr>
              ) : (
                settings.map((setting) => (
                  <tr key={setting.id} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {new Date(`${setting.effective_month.slice(0, 7)}-01T00:00:00`).toLocaleDateString('en-GB', {
                        month: 'long',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {money(setting.selling_price)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {money(setting.btrc_rate)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyles[setting.status]}`}>
                        {setting.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {new Date(setting.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {setting.approved_at
                        ? new Date(setting.approved_at).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {setting.status === 'pending' ? (
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void updateStatus(setting, 'approved')}
                            disabled={processingId !== null}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <Check size={14} />
                            {processingId === setting.id ? 'Processing...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStatus(setting, 'rejected')}
                            disabled={processingId !== null}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <X size={14} />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="block text-right text-xs text-slate-400">No actions</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}

export default MonthlySettingsPage
