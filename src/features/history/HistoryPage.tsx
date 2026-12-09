import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, RefreshCw } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'

type OperatorRow = {
  id: string
  operator_name_snapshot: string
  sms_parts: number
  rate_snapshot: number
  sd_percentage_snapshot: number
  total_cost: number
  operator_profit: number
}
type CalculationRow = {
  id: string
  reference: string
  calculation_date: string
  calculation_type: string
  billing_number: string
  cheque_number: string
  total_sms_parts: number
  total_cost: number
  average_cost_per_sms: number
  actual_cheque_amount: number
  profit_after_extra_vat: number
  calculation_operators: OperatorRow[]
}
const amount = (value: number) => `৳${Number(value ?? 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`

export default function HistoryPage() {
  const [rows, setRows] = useState<CalculationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<CalculationRow | null>(null)

  const loadHistory = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const allRows: CalculationRow[] = []
      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        const { data, error: queryError } = await supabase
          .from('calculations')
          .select('id, reference, calculation_date, calculation_type, billing_number, cheque_number, total_sms_parts, total_cost, average_cost_per_sms, actual_cheque_amount, profit_after_extra_vat, calculation_operators(id, operator_name_snapshot, sms_parts, rate_snapshot, sd_percentage_snapshot, total_cost, operator_profit)')
          .order('calculation_date', { ascending: false })
          .range(from, from + pageSize - 1)
        if (queryError) throw queryError
        const page = (data ?? []) as unknown as CalculationRow[]
        allRows.push(...page)
        if (page.length < pageSize) break
      }
      setRows(allRows)
    } catch (queryError) {
      setError(queryError instanceof Error ? queryError.message : 'Unable to load calculation history.')
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadHistory() }, [loadHistory])

  return <section className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><PageHeader title="Calculation History" description="Review saved calculations and their operator breakdowns. Records are read-only." /><button onClick={() => void loadHistory()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={16} /> Refresh</button></div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">Could not load history: {error}</p>}
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full min-w-[1000px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Reference / Date</th><th className="px-4 py-3">Billing no.</th><th className="px-4 py-3">Cheque no.</th><th className="px-4 py-3 text-right">SMS parts</th><th className="px-4 py-3 text-right">Total cost</th><th className="px-4 py-3 text-right">Cheque amount</th><th className="px-4 py-3 text-right">Profit after VAT</th><th className="px-4 py-3 text-right">Details</th></tr></thead><tbody>
      {loading ? <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">Loading saved calculations…</td></tr> : rows.length === 0 ? <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">No saved calculations yet. <Link to="/calculations/new" className="font-semibold text-slate-900 underline">Create one</Link>.</td></tr> : rows.map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="px-4 py-3"><p className="font-semibold text-slate-900">{row.reference}</p><p className="mt-1 text-xs text-slate-500">{new Date(row.calculation_date).toLocaleString()}</p></td><td className="px-4 py-3">{row.billing_number}</td><td className="px-4 py-3">{row.cheque_number}</td><td className="px-4 py-3 text-right tabular-nums">{Number(row.total_sms_parts).toLocaleString('en-BD')}</td><td className="px-4 py-3 text-right tabular-nums">{amount(row.total_cost)}</td><td className="px-4 py-3 text-right tabular-nums">{amount(row.actual_cheque_amount)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{amount(row.profit_after_extra_vat)}</td><td className="px-4 py-3 text-right"><button onClick={() => setSelected(row)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"><Eye size={14} /> View</button></td></tr>)}
    </tbody></table></div>
    {selected && <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{selected.reference}</h3><p className="mt-1 text-sm text-slate-500">{selected.billing_number} · Cheque {selected.cheque_number}</p></div><button onClick={() => setSelected(null)} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50">Close details</button></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-2">Operator</th><th className="py-2 text-right">SMS parts</th><th className="py-2 text-right">Rate</th><th className="py-2 text-right">SD %</th><th className="py-2 text-right">Total cost</th><th className="py-2 text-right">Profit</th></tr></thead><tbody>{(selected.calculation_operators ?? []).map((operator) => <tr key={operator.id} className="border-b border-slate-100"><td className="py-2">{operator.operator_name_snapshot}</td><td className="py-2 text-right">{Number(operator.sms_parts).toLocaleString('en-BD')}</td><td className="py-2 text-right">{amount(Number(operator.rate_snapshot))}</td><td className="py-2 text-right">{Number(operator.sd_percentage_snapshot)}%</td><td className="py-2 text-right">{amount(Number(operator.total_cost))}</td><td className="py-2 text-right">{amount(Number(operator.operator_profit))}</td></tr>)}</tbody></table></div></div>}
  </section>
}
