import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'

type Period = 'this_month' | 'last_30_days' | 'this_year' | 'all_time' | 'custom'
type OperatorRow = {
  id: string
  operator_name_snapshot: string
  sms_parts: number | string
  total_cost: number | string
  operator_revenue: number | string
  operator_profit: number | string
}
type CalculationRow = {
  id: string
  reference: string
  calculation_date: string
  calculation_type: string
  billing_number: string
  cheque_number: string
  total_sms_parts: number | string
  selling_price_snapshot: number | string
  total_cost: number | string
  total_profit_before_vat: number | string
  extra_vat: number | string
  actual_cheque_amount: number | string
  profit_after_extra_vat: number | string
  calculation_operators: OperatorRow[]
}
type OperatorSummary = {
  name: string
  smsParts: number
  totalCost: number
  revenue: number
  profit: number
}
const n = (value: number | string | null | undefined) => Number(value ?? 0)
const money = (value: number) => `৳${value.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const count = (value: number) => value.toLocaleString('en-BD')
const startOfDay = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}
function getRange(period: Period, from: string, to: string) {
  const now = new Date()
  if (period === 'all_time') return null
  if (period === 'custom') {
    if (!from || !to || from > to) return null
    const start = startOfDay(from)
    const end = startOfDay(to)
    end.setDate(end.getDate() + 1)
    return { start: start.toISOString(), end: end.toISOString() }
  }
  if (period === 'last_30_days') {
    const start = new Date(now)
    start.setDate(start.getDate() - 30)
    start.setHours(0, 0, 0, 0)
    return { start: start.toISOString(), end: null as string | null }
  }
  if (period === 'this_year') {
    return {
      start: new Date(now.getFullYear(), 0, 1).toISOString(),
      end: new Date(now.getFullYear() + 1, 0, 1).toISOString(),
    }
  }
  return {
    start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
  }
}

export default function ReportsPage() {
  const [period, setPeriod] = useState<Period>('this_month')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [rows, setRows] = useState<CalculationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadReports = useCallback(async () => {
    if (period === 'custom' && (!fromDate || !toDate || fromDate > toDate)) {
      setRows([])
      setLoading(false)
      setError('Choose a valid start date and end date to view this custom report.')
      return
    }
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const range = getRange(period, fromDate, toDate)
      const allRows: CalculationRow[] = []
      const pageSize = 1000
      for (let from = 0; ; from += pageSize) {
        let query = supabase
          .from('calculations')
          .select('id, reference, calculation_date, calculation_type, billing_number, cheque_number, total_sms_parts, selling_price_snapshot, total_cost, total_profit_before_vat, extra_vat, actual_cheque_amount, profit_after_extra_vat, calculation_operators(id, operator_name_snapshot, sms_parts, total_cost, operator_revenue, operator_profit)')
          .order('calculation_date', { ascending: false })
          .range(from, from + pageSize - 1)
        if (range) {
          query = query.gte('calculation_date', range.start)
          if (range.end) query = query.lt('calculation_date', range.end)
        }
        const { data, error: queryError } = await query
        if (queryError) throw queryError
        const page = (data ?? []) as unknown as CalculationRow[]
        allRows.push(...page)
        if (page.length < pageSize) break
      }
      setRows(allRows)
    } catch (queryError) {
      setRows([])
      setError(queryError instanceof Error ? queryError.message : 'Unable to load report data.')
    } finally {
      setLoading(false)
    }
  }, [period, fromDate, toDate])

  useEffect(() => { void loadReports() }, [loadReports])

  const summary = useMemo(() => rows.reduce((acc, row) => {
    const sms = n(row.total_sms_parts)
    return {
      calculations: acc.calculations + 1,
      smsParts: acc.smsParts + sms,
      revenue: acc.revenue + sms * n(row.selling_price_snapshot),
      totalCost: acc.totalCost + n(row.total_cost),
      grossProfit: acc.grossProfit + n(row.total_profit_before_vat),
      extraVat: acc.extraVat + n(row.extra_vat),
      netProfit: acc.netProfit + n(row.profit_after_extra_vat),
      chequeAmount: acc.chequeAmount + n(row.actual_cheque_amount),
    }
  }, { calculations: 0, smsParts: 0, revenue: 0, totalCost: 0, grossProfit: 0, extraVat: 0, netProfit: 0, chequeAmount: 0 }), [rows])

  const operators = useMemo(() => {
    const map = new Map<string, OperatorSummary>()
    rows.forEach((row) => (row.calculation_operators ?? []).forEach((op) => {
      const name = op.operator_name_snapshot || 'Unknown operator'
      const current = map.get(name) ?? { name, smsParts: 0, totalCost: 0, revenue: 0, profit: 0 }
      current.smsParts += n(op.sms_parts)
      current.totalCost += n(op.total_cost)
      current.revenue += n(op.operator_revenue)
      current.profit += n(op.operator_profit)
      map.set(name, current)
    }))
    return [...map.values()].sort((a, b) => b.profit - a.profit)
  }, [rows])

  const exportExcel = async () => {
    if (!rows.length) return
    setExporting(true)
    setNotice('')
    try {
      const { default: ExcelJS } = await import('exceljs')
      const workbook = new ExcelJS.Workbook()
      workbook.creator = 'SMS Media Profit Manager'
      workbook.created = new Date()

      const overview = workbook.addWorksheet('Financial Summary')
      overview.columns = [
        { header: 'Metric', key: 'metric', width: 30 },
        { header: 'Value', key: 'value', width: 24 },
      ]
      overview.addRows([
        { metric: 'Report period', value: period === 'custom' ? `${fromDate} to ${toDate}` : period.replaceAll('_', ' ') },
        { metric: 'Total calculations', value: summary.calculations },
        { metric: 'Total SMS parts', value: summary.smsParts },
        { metric: 'Revenue (SMS × selling price)', value: summary.revenue },
        { metric: 'Total cost', value: summary.totalCost },
        { metric: 'Gross profit before VAT', value: summary.grossProfit },
        { metric: 'Extra VAT', value: summary.extraVat },
        { metric: 'Profit after VAT', value: summary.netProfit },
        { metric: 'Actual cheque amount', value: summary.chequeAmount },
      ])
      overview.getRow(1).font = { bold: true }
      overview.getColumn(2).numFmt = '#,##0.00'

      const calculations = workbook.addWorksheet('Calculations')
      calculations.columns = [
        { header: 'Reference', key: 'reference', width: 30 },
        { header: 'Date', key: 'date', width: 22 },
        { header: 'Type', key: 'type', width: 18 },
        { header: 'Billing number', key: 'billing', width: 22 },
        { header: 'Cheque number', key: 'cheque', width: 22 },
        { header: 'SMS parts', key: 'sms', width: 16 },
        { header: 'Selling price', key: 'price', width: 16 },
        { header: 'Revenue', key: 'revenue', width: 18 },
        { header: 'Total cost', key: 'cost', width: 18 },
        { header: 'Gross profit', key: 'gross', width: 18 },
        { header: 'Extra VAT', key: 'vat', width: 18 },
        { header: 'Cheque amount', key: 'chequeAmount', width: 18 },
        { header: 'Profit after VAT', key: 'net', width: 20 },
      ]
      rows.forEach((row) => calculations.addRow({
        reference: row.reference,
        date: new Date(row.calculation_date).toLocaleString(),
        type: row.calculation_type,
        billing: row.billing_number,
        cheque: row.cheque_number,
        sms: n(row.total_sms_parts),
        price: n(row.selling_price_snapshot),
        revenue: n(row.total_sms_parts) * n(row.selling_price_snapshot),
        cost: n(row.total_cost),
        gross: n(row.total_profit_before_vat),
        vat: n(row.extra_vat),
        chequeAmount: n(row.actual_cheque_amount),
        net: n(row.profit_after_extra_vat),
      }))
      calculations.getRow(1).font = { bold: true }
      calculations.views = [{ state: 'frozen', ySplit: 1 }]
      calculations.autoFilter = 'A1:M1'

      const operatorSheet = workbook.addWorksheet('Operator Comparison')
      operatorSheet.columns = [
        { header: 'Operator', key: 'name', width: 24 },
        { header: 'SMS parts', key: 'sms', width: 18 },
        { header: 'Total cost', key: 'cost', width: 18 },
        { header: 'Revenue', key: 'revenue', width: 18 },
        { header: 'Profit', key: 'profit', width: 18 },
      ]
      operators.forEach((op) => operatorSheet.addRow({ name: op.name, sms: op.smsParts, cost: op.totalCost, revenue: op.revenue, profit: op.profit }))
      operatorSheet.getRow(1).font = { bold: true }
      operatorSheet.views = [{ state: 'frozen', ySplit: 1 }]

      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `sms-media-report-${new Date().toISOString().slice(0, 10)}.xlsx`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Excel report exported successfully.')
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Could not export the Excel report.')
    } finally {
      setExporting(false)
    }
  }

  const cards = [
    ['Total SMS Parts', count(summary.smsParts), 'Across saved calculations'],
    ['Revenue', money(summary.revenue), 'SMS parts × selling price snapshot'],
    ['Total Cost', money(summary.totalCost), 'Operator and BTRC costs'],
    ['Gross Profit', money(summary.grossProfit), 'Before extra VAT'],
    ['Extra VAT', money(summary.extraVat), 'Recorded VAT deduction'],
    ['Profit After VAT', money(summary.netProfit), 'Net profit from saved records'],
    ['Calculations', count(summary.calculations), 'Saved records in this period'],
    ['Cheque Amount', money(summary.chequeAmount), 'Actual saved cheque amounts'],
  ]

  return <section className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <PageHeader title="Reports & Analytics" description="Review financial performance, compare operators and export accounting reports." />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void loadReports()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh</button>
        <button type="button" onClick={() => void exportExcel()} disabled={loading || exporting || rows.length === 0} className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"><Download size={15} /> {exporting ? 'Exporting…' : 'Export Excel'}</button>
      </div>
    </div>

    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">Report period</span><select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className="h-10 min-w-44 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="this_month">This month</option><option value="last_30_days">Last 30 days</option><option value="this_year">This year</option><option value="all_time">All time</option><option value="custom">Custom range</option></select></label>
        {period === 'custom' && <>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">From</span><input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-semibold uppercase text-slate-500">To</span><input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm" /></label>
        </>}
        <p className="pb-2 text-xs text-slate-500">{loading ? 'Updating report…' : `${count(rows.length)} calculation records included`}</p>
      </div>
    </section>

    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label, value, helper]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-3 break-words text-2xl font-semibold tracking-tight text-slate-900">{loading ? '—' : value}</p>
        <p className="mt-2 text-xs text-slate-400">{helper}</p>
      </article>)}
    </div>

    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4"><h3 className="font-semibold text-slate-900">Operator comparison</h3><p className="mt-1 text-sm text-slate-500">Aggregated from immutable operator snapshots in saved calculations.</p></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Operator</th><th className="px-3 py-3 text-right">SMS parts</th><th className="px-3 py-3 text-right">Total cost</th><th className="px-3 py-3 text-right">Revenue</th><th className="px-3 py-3 text-right">Profit</th></tr></thead><tbody>
          {loading ? <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">Loading operator data…</td></tr> : operators.length === 0 ? <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No operator data for this period.</td></tr> : operators.map((op) => {
            const max = Math.max(...operators.map((item) => Math.abs(item.profit)), 1)
            return <tr key={op.name} className="border-t border-slate-100"><td className="px-3 py-3 font-medium text-slate-800">{op.name}<div className="mt-2 h-1.5 w-36 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-700" style={{ width: `${Math.min(100, Math.abs(op.profit) / max * 100)}%` }} /></div></td><td className="px-3 py-3 text-right tabular-nums">{count(op.smsParts)}</td><td className="px-3 py-3 text-right tabular-nums">{money(op.totalCost)}</td><td className="px-3 py-3 text-right tabular-nums">{money(op.revenue)}</td><td className="px-3 py-3 text-right font-semibold tabular-nums">{money(op.profit)}</td></tr>
          })}</tbody></table>
      </div>
    </section>

    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4"><h3 className="font-semibold text-slate-900">Calculation details</h3><p className="mt-1 text-sm text-slate-500">Records included in the selected reporting period.</p></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Reference</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">Type</th><th className="px-3 py-3 text-right">SMS parts</th><th className="px-3 py-3 text-right">Revenue</th><th className="px-3 py-3 text-right">Total cost</th><th className="px-3 py-3 text-right">Profit after VAT</th></tr></thead><tbody>
        {loading ? <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">Loading calculations…</td></tr> : rows.length === 0 ? <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No saved calculations found for this period.</td></tr> : rows.map((row) => <tr key={row.id} className="border-t border-slate-100"><td className="px-3 py-3 font-semibold">{row.reference}</td><td className="px-3 py-3 text-slate-600">{new Date(row.calculation_date).toLocaleDateString()}</td><td className="px-3 py-3 capitalize">{row.calculation_type.replaceAll('_', ' ')}</td><td className="px-3 py-3 text-right tabular-nums">{count(n(row.total_sms_parts))}</td><td className="px-3 py-3 text-right tabular-nums">{money(n(row.total_sms_parts) * n(row.selling_price_snapshot))}</td><td className="px-3 py-3 text-right tabular-nums">{money(n(row.total_cost))}</td><td className="px-3 py-3 text-right font-semibold tabular-nums">{money(n(row.profit_after_extra_vat))}</td></tr>)}
      </tbody></table></div>
    </section>
  </section>
}
