import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { Plus, Trash2, AlertTriangle, FileSpreadsheet, Save } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import { calculateSmsProfit, type CalculationInput, type OperatorInput } from '../../lib/calculations/sms-calculator'
import { supabase } from '../../lib/supabase/client'
import { useAuth } from '../../app/providers/AuthProvider'

const initialInput: CalculationInput = {
  totalPhoneNumbers: 0,
  btrcRate: 0,
  sellingPrice: 0,
  chequeOverride: null,
  billingNumber: '',
  chequeNumber: '',
  chequeOverrideReason: '',
  calculationType: 'manual',
  operators: [{ id: 'operator-1', name: 'Union Phone', smsParts: 0, rate: 0, sdPercent: 0 }],
}
const numberValue = (value: string) => value.trim() === '' ? 0 : Number.isFinite(Number(value)) ? Number(value) : 0
const money = (value: number) => `৳${value.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`

function NumberField({ label, value, onChange, step = 'any' }: { label: string; value: number; onChange: (value: number) => void; step?: string }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span><input type="number" min="0" step={step} value={value === 0 ? '' : value} onChange={(event) => onChange(numberValue(event.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200" placeholder="0" /></label>
}
function ResultCard({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return <div className={`rounded-xl border p-4 ${emphasis ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 bg-white'}`}><p className={`text-sm ${emphasis ? 'text-slate-300' : 'text-slate-500'}`}>{label}</p><p className="mt-2 text-xl font-semibold tabular-nums">{value}</p></div>
}

function NewCalculationPage() {
  const location = useLocation()
  const { user } = useAuth()
  const imported = (location.state as { importedCalculation?: CalculationInput } | null)?.importedCalculation
  const [form, setForm] = useState<CalculationInput>(() => imported ?? initialInput)
  const [importNotice, setImportNotice] = useState(Boolean(imported))
  const [approvedSettings, setApprovedSettings] = useState<{ id: string; effective_month: string; selling_price: number; btrc_rate: number } | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveBlocked, setSaveBlocked] = useState(false)
  const saveInProgress = useRef(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const result = useMemo(() => calculateSmsProfit(form), [form])
  const isLoss = result.totalSmsParts > 0 && result.profitAfterVat < 0

  useEffect(() => {
    let active = true
    const loadSettings = async () => {
      setSettingsLoading(true)
      const { data, error } = await supabase.from('monthly_settings').select('id, effective_month, selling_price, btrc_rate').eq('status', 'approved').order('effective_month', { ascending: false }).limit(1).maybeSingle()
      if (!active) return
      if (error) setSaveError(`Could not load approved monthly settings: ${error.message}`)
      setApprovedSettings(data ? { ...data, selling_price: Number(data.selling_price), btrc_rate: Number(data.btrc_rate) } : null)
      setSettingsLoading(false)
    }
    void loadSettings()
    return () => { active = false }
  }, [])

  const saveCalculation = async () => {
    setSaveError('')
    setSaveMessage('')
    if (saveInProgress.current || saveBlocked || saveMessage) return
    if (!user) { setSaveError('Your session has expired. Please sign in again.'); return }
    if (!approvedSettings) { setSaveError('No approved monthly settings were found. Approve a monthly settings record before saving.'); return }
    if (!form.billingNumber?.trim() || !form.chequeNumber?.trim()) { setSaveError('Billing number and cheque number are required.'); return }
    const sharedNumbers = [form.totalPhoneNumbers, form.btrcRate, form.sellingPrice]
    if (sharedNumbers.some((value) => !Number.isFinite(value) || value < 0) || form.totalPhoneNumbers <= 0 || form.sellingPrice <= 0) {
      setSaveError('Total phone numbers and selling price must be greater than zero. All numeric inputs must be valid non-negative numbers.')
      return
    }
    if (form.operators.length === 0 || form.operators.some((operator) =>
      !operator.name.trim() || !Number.isFinite(operator.smsParts) || !Number.isFinite(operator.rate) ||
      !Number.isFinite(operator.sdPercent) || operator.smsParts < 0 || operator.rate < 0 ||
      operator.sdPercent < 0 || operator.sdPercent > 100
    )) {
      setSaveError('Every operator needs a name and valid non-negative SMS parts, rate and SD percentage (0–100).')
      return
    }
    const activeOperators = form.operators.filter((operator) => operator.smsParts > 0)
    if (!activeOperators.length || result.totalSmsParts <= 0) { setSaveError('Add at least one operator with SMS parts greater than zero.'); return }
    const names = activeOperators.map((operator) => operator.name.trim().toLowerCase())
    if (new Set(names).size !== names.length) { setSaveError('Operator names must be unique within a calculation.'); return }
    if (form.chequeOverride !== null && (!Number.isFinite(form.chequeOverride) || form.chequeOverride < 0 || !form.chequeOverrideReason?.trim())) {
      setSaveError('Enter a valid non-negative cheque override and provide a reason.')
      return
    }
    if (Number(form.sellingPrice) !== approvedSettings.selling_price || Number(form.btrcRate) !== approvedSettings.btrc_rate) { setSaveError(`The inputs must match the latest approved settings (${approvedSettings.effective_month}: selling price ${approvedSettings.selling_price}, BTRC rate ${approvedSettings.btrc_rate}).`); return }

    saveInProgress.current = true
    setSaving(true)
    try {
      const now = new Date().toISOString()
      const reference = `SMS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
      const { data: saved, error: parentError } = await supabase.from('calculations').insert({
        reference, settings_id: approvedSettings.id, created_by: user.id, calculation_type: form.calculationType ?? 'manual',
        total_phone_count: form.totalPhoneNumbers, selling_price_snapshot: form.sellingPrice, btrc_rate_snapshot: form.btrcRate,
        calculated_cheque_amount: result.calculatedChequeAmount, actual_cheque_amount: result.chequeAmount,
        cheque_overridden: form.chequeOverride !== null, cheque_override_reason: form.chequeOverride !== null ? form.chequeOverrideReason?.trim() : null,
        cheque_overridden_by: form.chequeOverride !== null ? user.id : null, cheque_overridden_at: form.chequeOverride !== null ? now : null,
        billing_number: form.billingNumber.trim(), cheque_number: form.chequeNumber.trim(), total_sms_parts: result.totalSmsParts,
        total_cost: result.totalCost, average_cost_per_sms: result.averageCostPerSms, total_profit_before_vat: result.grossProfit,
        extra_vat: result.extraVat, profit_after_extra_vat: result.profitAfterVat,
      }).select('id').single()
      if (parentError) throw parentError

      const operatorRows = result.operators.filter((operator) => operator.name.trim() && operator.smsParts > 0).map((operator) => ({
        calculation_id: saved.id, operator_id: null, operator_name_snapshot: operator.name.trim(), sms_parts: operator.smsParts,
        rate_snapshot: operator.rate, sd_percentage_snapshot: operator.sdPercent, sd_charge_on_rate: operator.sdAmount,
        total_rate_per_sms: operator.rateWithSd, sms_cost: operator.operatorCost, allocated_phone_numbers: operator.allocatedPhoneNumbers,
        btrc_rate_snapshot: form.btrcRate, btrc_dipping_charge: operator.btrcCost, total_cost: operator.totalCost,
        cost_per_sms: operator.costPerSms, operator_revenue: operator.revenue, operator_profit: operator.profit,
      }))
      const { error: operatorError } = await supabase.from('calculation_operators').insert(operatorRows)
      if (operatorError) {
        setSaveBlocked(true)
        setSaveError(`Calculation ${reference} was created, but its operator breakdown could not be saved: ${operatorError.message}. Do not retry this calculation; contact an administrator to reconcile the incomplete record.`)
        return
      }
      setSaveMessage(`Saved successfully. Reference: ${reference}`)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save this calculation.')
    } finally {
      saveInProgress.current = false
      setSaving(false)
    }
  }
  const clearSaveFeedback = () => { setSaveMessage(''); setSaveError('') }
  const updateShared = <K extends keyof CalculationInput>(key: K, value: CalculationInput[K]) => { clearSaveFeedback(); setForm((current) => ({ ...current, [key]: value })) }
  const updateOperator = (id: string, key: keyof OperatorInput, value: string | number) => { clearSaveFeedback(); setForm((current) => ({ ...current, operators: current.operators.map((operator) => operator.id === id ? { ...operator, [key]: value } : operator) })) }
  const addOperator = () => { clearSaveFeedback(); setForm((current) => ({ ...current, operators: [...current.operators, { id: `operator-${Date.now()}`, name: '', smsParts: 0, rate: 0, sdPercent: 0 }] })) }
  const removeOperator = (id: string) => { clearSaveFeedback(); setForm((current) => ({ ...current, operators: current.operators.filter((operator) => operator.id !== id) })) }

  return <section className="space-y-8">
    <div className="flex flex-wrap items-start justify-between gap-4"><PageHeader title="New Calculation" description="Enter operator details and shared billing inputs to calculate SMS media profit." /><Link to="/calculations/import" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><FileSpreadsheet size={16} /> Import Excel</Link></div>
    {importNotice && <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"><span>Excel inputs transferred into this calculator. Review the values before proceeding.</span><button onClick={() => setImportNotice(false)} className="font-semibold">Dismiss</button></div>}
    <section className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="font-semibold">Shared inputs</h3><p className="mt-1 text-sm text-slate-500">These values apply to the complete calculation.</p><div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <NumberField label="Total phone numbers (A)" value={form.totalPhoneNumbers} onChange={(v) => updateShared('totalPhoneNumbers', v)} step="1" /><NumberField label="BTRC rate (H)" value={form.btrcRate} onChange={(v) => updateShared('btrcRate', v)} /><NumberField label="Selling price per SMS (N)" value={form.sellingPrice} onChange={(v) => updateShared('sellingPrice', v)} />
      <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">Billing number *</span><input value={form.billingNumber ?? ''} onChange={(e) => updateShared('billingNumber', e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></label><label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">Cheque number *</span><input value={form.chequeNumber ?? ''} onChange={(e) => updateShared('chequeNumber', e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></label>
    </div><div className="mt-4 grid gap-4 sm:grid-cols-2"><NumberField label="Cheque amount override (optional)" value={form.chequeOverride ?? 0} onChange={(v) => updateShared('chequeOverride', v === 0 ? null : v)} /><label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">Override reason {form.chequeOverride !== null ? '*' : '(if applicable)'}</span><input value={form.chequeOverrideReason ?? ''} onChange={(e) => updateShared('chequeOverrideReason', e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></label></div><p className="mt-3 text-xs text-slate-500">Approved settings: {settingsLoading ? 'Loading…' : approvedSettings ? `${approvedSettings.effective_month} · Selling price ৳${approvedSettings.selling_price} · BTRC ৳${approvedSettings.btrc_rate}` : 'No approved monthly settings found.'}</p></section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Operator details</h3><p className="mt-1 text-sm text-slate-500">Add each operator's SMS parts, rate and SD percentage.</p></div><button onClick={addOperator} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"><Plus size={16} /> Add operator</button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="px-3 py-3">Operator</th><th className="px-3 py-3">SMS parts (B)</th><th className="px-3 py-3">Rate (C)</th><th className="px-3 py-3">SD % (D)</th><th className="px-3 py-3 text-right">Operator cost (G)</th><th /></tr></thead><tbody>{form.operators.map((op) => { const calculated = result.operators.find((item) => item.id === op.id); return <tr key={op.id} className="border-b border-slate-100"><td className="px-3 py-3"><input value={op.name} onChange={(e) => updateOperator(op.id, 'name', e.target.value)} className="w-full min-w-36 rounded-md border px-2.5 py-2" /></td><td className="px-3 py-3"><input type="number" min="0" value={op.smsParts || ''} onChange={(e) => updateOperator(op.id, 'smsParts', numberValue(e.target.value))} className="w-28 rounded-md border px-2.5 py-2" /></td><td className="px-3 py-3"><input type="number" min="0" step="any" value={op.rate || ''} onChange={(e) => updateOperator(op.id, 'rate', numberValue(e.target.value))} className="w-24 rounded-md border px-2.5 py-2" /></td><td className="px-3 py-3"><input type="number" min="0" step="any" value={op.sdPercent || ''} onChange={(e) => updateOperator(op.id, 'sdPercent', numberValue(e.target.value))} className="w-20 rounded-md border px-2.5 py-2" /></td><td className="px-3 py-3 text-right">{money(calculated?.operatorCost ?? 0)}</td><td className="px-3 py-3 text-right"><button onClick={() => removeOperator(op.id)} disabled={form.operators.length === 1} className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={16} /></button></td></tr> })}</tbody></table></div><p className="mt-3 text-xs text-slate-400">Enter SD as a whole percentage; for example, enter 5 for 5%.</p></section>
    <section className="space-y-4"><div><h3 className="font-semibold">Calculation results</h3><p className="mt-1 text-sm text-slate-500">Results update automatically as you edit inputs.</p></div>{isLoss && <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle size={18} />The current inputs produce a loss after VAT.</div>}<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <ResultCard label="Total SMS parts" value={result.totalSmsParts.toLocaleString('en-BD')} /><ResultCard label="Total operator cost" value={money(result.totalOperatorCost)} /><ResultCard label="Total BTRC cost" value={money(result.totalBtrcCost)} /><ResultCard label="Total cost (K)" value={money(result.totalCost)} /><ResultCard label="Average cost / SMS (M)" value={money(result.averageCostPerSms)} /><ResultCard label="Profit / SMS (O)" value={money(result.profitPerSms)} /><ResultCard label="Gross profit (P)" value={money(result.grossProfit)} /><ResultCard label="Cheque amount (T)" value={money(result.chequeAmount)} /><ResultCard label="Extra VAT (Q)" value={money(result.extraVat)} /><ResultCard label="Profit after VAT (R)" value={money(result.profitAfterVat)} emphasis />
    </div></section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><h3 className="mb-4 font-semibold">Operator breakdown</h3><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="px-3 py-3">Operator</th><th className="px-3 py-3 text-right">Allocated numbers (I)</th><th className="px-3 py-3 text-right">BTRC cost (J)</th><th className="px-3 py-3 text-right">Total cost (K)</th><th className="px-3 py-3 text-right">Cost / SMS (L)</th><th className="px-3 py-3 text-right">Profit</th></tr></thead><tbody>{result.operators.map((op) => <tr key={op.id} className="border-b border-slate-100"><td className="px-3 py-3">{op.name}</td><td className="px-3 py-3 text-right">{op.allocatedPhoneNumbers.toLocaleString('en-BD', { maximumFractionDigits: 0 })}</td><td className="px-3 py-3 text-right">{money(op.btrcCost)}</td><td className="px-3 py-3 text-right">{money(op.totalCost)}</td><td className="px-3 py-3 text-right">{money(op.costPerSms)}</td><td className="px-3 py-3 text-right">{money(op.profit)}</td></tr>)}</tbody></table></div></section>
    <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Save calculation</h3><p className="mt-1 text-sm text-slate-500">Saved calculations and operator breakdowns become permanent history records.</p></div><button type="button" onClick={() => void saveCalculation()} disabled={saving || saveBlocked || Boolean(saveMessage) || settingsLoading || !approvedSettings} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"><Save size={16} />{saving ? 'Saving…' : 'Save calculation'}</button></div>{saveError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{saveError}</p>}{saveMessage && <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{saveMessage} <Link className="ml-2 font-semibold underline" to="/history">View history</Link></p>}</section>
  </section>
}
export default NewCalculationPage
