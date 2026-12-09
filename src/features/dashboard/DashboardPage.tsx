import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, CalendarDays, CircleDollarSign, RefreshCw, TrendingUp } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'

type Period = 'this_month' | 'last_30_days' | 'all_time'
type CalculationRow = {
  id: string
  reference: string
  calculation_date: string
  calculation_type: string
  total_sms_parts: number | string
  total_cost: number | string
  profit_after_extra_vat: number | string
}

const currency = (value: number) =>
  `৳${value.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const number = (value: number) => value.toLocaleString('en-BD')

function getDateRange(period: Period) {
  const now = new Date()
  if (period === 'all_time') return null
  if (period === 'last_30_days') {
    const start = new Date(now)
    start.setDate(start.getDate() - 30)
    return { start: start.toISOString(), end: null as string | null }
  }
  return {
    start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
  }
}

function DashboardPage() {
  const [period, setPeriod] = useState<Period>('this_month')
  const [rows, setRows] = useState<CalculationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const range = getDateRange(period)
      const allRows: CalculationRow[] = []
      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        let query = supabase
          .from('calculations')
          .select('id, reference, calculation_date, calculation_type, total_sms_parts, total_cost, profit_after_extra_vat')
          .order('calculation_date', { ascending: false })
          .range(from, from + pageSize - 1)
        if (range) {
          query = query.gte('calculation_date', range.start)
          if (range.end) query = query.lt('calculation_date', range.end)
        }
        const { data, error: queryError } = await query
        if (queryError) throw queryError
        const page = (data ?? []) as CalculationRow[]
        allRows.push(...page)
        if (page.length < pageSize) break
      }
      setRows(allRows)
    } catch (queryError) {
      setError(queryError instanceof Error ? queryError.message : 'Unable to load dashboard data.')
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [period])

  useEffect(() => { void loadDashboard() }, [loadDashboard])

  const totals = useMemo(() => rows.reduce(
    (summary, row) => ({
      smsParts: summary.smsParts + Number(row.total_sms_parts || 0),
      totalCost: summary.totalCost + Number(row.total_cost || 0),
      profit: summary.profit + Number(row.profit_after_extra_vat || 0),
    }),
    { smsParts: 0, totalCost: 0, profit: 0 },
  ), [rows])

  const cards = [
    { label: 'Total SMS Parts', value: number(totals.smsParts), helper: 'Across saved calculations', icon: Activity },
    { label: 'Total Cost', value: currency(totals.totalCost), helper: 'Combined operator and BTRC costs', icon: CircleDollarSign },
    { label: 'Profit After VAT', value: currency(totals.profit), helper: 'Net profit after extra VAT', icon: TrendingUp },
    { label: 'Total Calculations', value: number(rows.length), helper: 'Saved calculation records', icon: CalendarDays },
  ]
  const periodLabel = period === 'this_month' ? 'This month' : period === 'last_30_days' ? 'Last 30 days' : 'All time'

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Dashboard" description="An overview of your SMS media financial performance." />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="dashboard-period" className="text-sm font-medium text-slate-600">Period</label>
          <select id="dashboard-period" value={period} onChange={(event) => setPeriod(event.target.value as Period)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200">
            <option value="this_month">This month</option>
            <option value="last_30_days">Last 30 days</option>
            <option value="all_time">All time</option>
          </select>
          <button type="button" onClick={() => void loadDashboard()} disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <span>Could not load dashboard data: {error}</span>
        <button type="button" onClick={() => void loadDashboard()} className="font-semibold underline">Try again</button>
      </div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon
          return <article key={card.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-500">{card.label}</p>
              <span className="rounded-lg bg-slate-100 p-2 text-slate-600"><Icon size={18} /></span>
            </div>
            <p className="mt-4 break-words text-2xl font-semibold tracking-tight text-slate-900">{loading ? '—' : card.value}</p>
            <p className="mt-2 text-xs text-slate-400">{card.helper}</p>
          </article>
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <div><h2 className="font-semibold text-slate-900">Recent calculations</h2>
          <p className="mt-1 text-sm text-slate-500">{periodLabel} · Latest saved records</p></div>
        <Link to="/history" className="text-sm font-semibold text-slate-700 underline underline-offset-4 hover:text-slate-950">View full history</Link>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
            <th className="px-4 py-3">Reference</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Type</th>
            <th className="px-4 py-3 text-right">SMS parts</th><th className="px-4 py-3 text-right">Total cost</th>
            <th className="px-4 py-3 text-right">Profit after VAT</th>
          </tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading dashboard…</td></tr>
              : error ? <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Dashboard records are unavailable.</td></tr>
              : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                No calculations found for this period. <Link to="/calculations/new" className="font-semibold text-slate-900 underline">Create a calculation</Link>.
              </td></tr>
              : rows.slice(0, 8).map((row) => <tr key={row.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-semibold text-slate-900">{row.reference}</td>
                <td className="px-4 py-3 text-slate-600">{new Date(row.calculation_date).toLocaleDateString()}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{row.calculation_type.replaceAll('_', ' ')}</span></td>
                <td className="px-4 py-3 text-right tabular-nums">{number(Number(row.total_sms_parts || 0))}</td>
                <td className="px-4 py-3 text-right tabular-nums">{currency(Number(row.total_cost || 0))}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{currency(Number(row.profit_after_extra_vat || 0))}</td>
              </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default DashboardPage
