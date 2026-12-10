import { logActivity } from '../../lib/activity/logActivity'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, Link, useSearchParams } from 'react-router-dom'
import { Plus, Trash2, AlertTriangle, FileSpreadsheet, Save } from 'lucide-react'
import PageHeader from '../../components/shared/PageHeader'
import {
  calculateSmsProfit,
  type CalculationInput,
  type OperatorInput,
} from '../../lib/calculations/sms-calculator'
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
  operators: [
    {
      id: 'operator-1',
      operatorId: null,
      name: '',
      smsParts: 0,
      rate: 0,
      sdPercent: 0,
    },
  ],
}

const numberValue = (value: string) =>
  value.trim() === ''
    ? 0
    : Number.isFinite(Number(value))
      ? Number(value)
      : 0

const money = (value: number) =>
  `৳${value.toLocaleString('en-BD', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`

function NumberField({
  label,
  value,
  onChange,
  step = 'any',
}: {
  label: string
  value: number
  onChange: (value: number) => void
  step?: string
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </span>
      <input
        type="number"
        min="0"
        step={step}
        value={value === 0 ? '' : value}
        onChange={(event) => onChange(numberValue(event.target.value))}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
        placeholder="0"
      />
    </label>
  )
}

function ResultCard({
  label,
  value,
  emphasis = false,
}: {
  label: string
  value: string
  emphasis?: boolean
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${emphasis
        ? 'border-slate-800 bg-slate-900 text-white'
        : 'border-slate-200 bg-white'
        }`}
    >
      <p className={`text-sm ${emphasis ? 'text-slate-300' : 'text-slate-500'}`}>
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function NewCalculationPage() {
  const location = useLocation()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const draftId = searchParams.get('draftId')

  const [draftName, setDraftName] = useState('')
  const [draftSaving, setDraftSaving] = useState(false)
  const [draftLoading, setDraftLoading] = useState(Boolean(draftId))
  const [draftSettingsId, setDraftSettingsId] = useState<string | null>(null)
  const [defaultTemplateId, setDefaultTemplateId] = useState<string | null>(null)
  const draftSaveInProgress = useRef(false)

  const imported = (
    location.state as { importedCalculation?: CalculationInput } | null
  )?.importedCalculation

  const [form, setForm] = useState<CalculationInput>(
    () => imported ?? initialInput,
  )
  const [importNotice, setImportNotice] = useState(Boolean(imported))

  const [approvedSettings, setApprovedSettings] = useState<{
    id: string
    effective_month: string
    selling_price: number
    btrc_rate: number
  } | null>(null)

  const [masterOperators, setMasterOperators] = useState<
    { id: string; name: string }[]
  >([])
  const [operatorsLoading, setOperatorsLoading] = useState(true)

  const [settingsLoading, setSettingsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveBlocked, setSaveBlocked] = useState(false)

  const saveInProgress = useRef(false)
  const templateApplied = useRef(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')

  const result = useMemo(() => calculateSmsProfit(form), [form])
  const isLoss = result.totalSmsParts > 0 && result.profitAfterVat < 0

  // Load the latest approved monthly settings.
  useEffect(() => {
    let active = true

    const loadSettings = async () => {
      setSettingsLoading(true)

      const now = new Date()
      const currentMonthStart =
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

      const { data, error } = await supabase
        .from('monthly_settings')
        .select('id, effective_month, selling_price, btrc_rate')
        .eq('status', 'approved')
        .lte('effective_month', currentMonthStart)
        .order('effective_month', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!active) return

      if (error) {
        setSaveError(
          `Could not load approved monthly settings: ${error.message}`,
        )
      }

      setApprovedSettings(
        data
          ? {
            ...data,
            selling_price: Number(data.selling_price),
            btrc_rate: Number(data.btrc_rate),
          }
          : null,
      )

      setSettingsLoading(false)
    }

    void loadSettings()

    return () => {
      active = false
    }
  }, [])

  // Load a saved draft without creating or changing any completed calculation.
  useEffect(() => {
    let active = true

    const loadDraft = async () => {
      if (!draftId) {
        setDraftLoading(false)
        return
      }

      if (!user) {
        setDraftLoading(false)
        setSaveError('Your session has expired. Please sign in again.')
        return
      }

      setDraftLoading(true)

      const { data, error } = await supabase
        .from('drafts')
        .select('id, name, draft_data, settings_id, template_id')
        .eq('id', draftId)
        .eq('created_by', user.id)
        .maybeSingle()

      if (!active) return

      if (error || !data) {
        setSaveError(
          error
            ? `Could not load this draft: ${error.message}`
            : 'Draft not found or you do not have permission to open it.',
        )
        setDraftLoading(false)
        return
      }

      const storedData = data.draft_data as
        | { version?: number; form?: unknown }
        | null
      const storedForm = storedData?.form

      if (
        !storedForm ||
        typeof storedForm !== 'object' ||
        !('operators' in storedForm) ||
        !Array.isArray((storedForm as { operators?: unknown }).operators)
      ) {
        setSaveError('This draft has an invalid or unsupported data format.')
        setDraftLoading(false)
        return
      }

      setForm(storedForm as CalculationInput)
      setDraftName(data.name ?? '')
      setDraftSettingsId(data.settings_id ?? null)
      setDefaultTemplateId(data.template_id ?? null)
      setImportNotice(false)
      setSaveMessage('')
      setSaveError('')
      setDraftLoading(false)
    }

    void loadDraft()

    return () => {
      active = false
    }
  }, [draftId, user])

  // Load active operators from the master Operators table.
  useEffect(() => {
    let active = true

    const loadOperators = async () => {
      setOperatorsLoading(true)

      const { data, error } = await supabase
        .from('operators')
        .select('id, name')
        .eq('is_active', true)
        .order('name')

      if (!active) return

      if (error) {
        setSaveError(`Could not load active operators: ${error.message}`)
        setMasterOperators([])
      } else {
        const activeOperators = data ?? []
        setMasterOperators(activeOperators)

        // Excel-imported values take priority over the default template.
        if (draftId) {
          templateApplied.current = true
        } else if (!imported && !templateApplied.current) {
          templateApplied.current = true

          const { data: defaultTemplate, error: templateError } =
            await supabase
              .from('operator_templates')
              .select('id')
              .eq('is_default', true)
              .maybeSingle()

          if (!active) return

          if (templateError) {
            setSaveError(
              `Could not load the default operator template: ${templateError.message}`,
            )
          } else if (defaultTemplate) {
            setDefaultTemplateId(defaultTemplate.id)

            const { data: templateRows, error: rowsError } =
              await supabase
                .from('template_operators')
                .select('operator_id, rate, sd_percentage')
                .eq('template_id', defaultTemplate.id)

            if (!active) return

            if (rowsError) {
              setSaveError(
                `Could not load template operators: ${rowsError.message}`,
              )
            } else {
              const operatorNames = new Map(
                activeOperators.map((operator) => [operator.id, operator.name]),
              )

              const templateOperators = (templateRows ?? [])
                .filter((row) => operatorNames.has(row.operator_id))
                .map((row) => ({
                  id: `template-${row.operator_id}`,
                  operatorId: row.operator_id,
                  name: operatorNames.get(row.operator_id) ?? '',
                  smsParts: 0,
                  rate: Number(row.rate),
                  sdPercent: Number(row.sd_percentage),
                }))

              if (templateOperators.length > 0) {
                setForm((current) => {
                  const stillUntouched =
                    current.operators.length === 1 &&
                    !current.operators[0].operatorId &&
                    !current.operators[0].name &&
                    current.operators[0].smsParts === 0 &&
                    current.operators[0].rate === 0 &&
                    current.operators[0].sdPercent === 0

                  return stillUntouched
                    ? { ...current, operators: templateOperators }
                    : current
                })
              }
            }
          }
        }
      }

      if (active) setOperatorsLoading(false)
    }

    void loadOperators()

    return () => {
      active = false
    }
  }, [imported, draftId])

  const clearSaveFeedback = () => {
    setSaveMessage('')
    setSaveError('')
  }

  const saveDraft = async () => {
    clearSaveFeedback()

    if (draftSaveInProgress.current) return

    if (!user) {
      setSaveError('Your session has expired. Please sign in again.')
      return
    }

    if (draftLoading) {
      setSaveError('Please wait until the draft finishes loading.')
      return
    }

    draftSaveInProgress.current = true
    setDraftSaving(true)

    try {
      const now = new Date().toISOString()
      const payload = {
        name: draftName.trim() || 'Untitled draft',
        draft_data: {
          version: 1,
          form,
        },
        settings_id: draftId
          ? draftSettingsId ?? approvedSettings?.id ?? null
          : approvedSettings?.id ?? draftSettingsId,
        template_id: defaultTemplateId,
        updated_at: now,
      }

      const isExistingDraft = Boolean(draftId)
      let savedDraftId = draftId

      if (savedDraftId) {
        const { data, error } = await supabase
          .from('drafts')
          .update(payload)
          .eq('id', savedDraftId)
          .eq('created_by', user.id)
          .select('id')
          .maybeSingle()

        if (error) throw error
        if (!data) {
          throw new Error(
            'Draft could not be updated. It may have been deleted or access may have changed.',
          )
        }

        savedDraftId = data.id
      } else {
        const { data, error } = await supabase
          .from('drafts')
          .insert({
            ...payload,
            created_by: user.id,
          })
          .select('id')
          .single()

        if (error) throw error
        savedDraftId = data.id
      }

      if (!savedDraftId) {
        throw new Error('Draft was saved, but its ID could not be confirmed.')
      }

      setDraftSettingsId(approvedSettings?.id ?? draftSettingsId)
      setDraftName(payload.name)
      setSaveMessage('Draft saved successfully.')

      void logActivity({
        userId: user.id,
        action: isExistingDraft ? 'draft.updated' : 'draft.created',
        entityType: 'draft',
        entityId: savedDraftId,
        details: {
          name: payload.name,
        },
      }).catch((error) => {
        console.error('Activity logging failed:', error)
      })

      setSearchParams({ draftId: savedDraftId }, { replace: true })
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Unable to save this draft.',
      )
    } finally {
      draftSaveInProgress.current = false
      setDraftSaving(false)
    }
  }

  const saveCalculation = async () => {
    setSaveError('')
    setSaveMessage('')

    if (
      saveInProgress.current ||
      saveBlocked ||
      saveMessage ||
      draftLoading
    ) return

    if (!user) {
      setSaveError('Your session has expired. Please sign in again.')
      return
    }

    if (settingsLoading || operatorsLoading) {
      setSaveError('Please wait until settings and operators finish loading.')
      return
    }

    if (!approvedSettings) {
      setSaveError(
        'No approved monthly settings were found. Approve a monthly settings record before saving.',
      )
      return
    }

    if (!form.billingNumber?.trim() || !form.chequeNumber?.trim()) {
      setSaveError('Billing number and cheque number are required.')
      return
    }

    const sharedNumbers = [
      form.totalPhoneNumbers,
      form.btrcRate,
      form.sellingPrice,
    ]

    if (
      sharedNumbers.some(
        (value) => !Number.isFinite(value) || value < 0,
      ) ||
      form.totalPhoneNumbers <= 0 ||
      form.sellingPrice <= 0
    ) {
      setSaveError(
        'Total phone numbers and selling price must be greater than zero. All numeric inputs must be valid non-negative numbers.',
      )
      return
    }

    if (
      form.operators.length === 0 ||
      form.operators.some(
        (operator) =>
          !operator.operatorId ||
          !operator.name.trim() ||
          !Number.isFinite(operator.smsParts) ||
          !Number.isFinite(operator.rate) ||
          !Number.isFinite(operator.sdPercent) ||
          operator.smsParts < 0 ||
          operator.rate < 0 ||
          operator.sdPercent < 0 ||
          operator.sdPercent > 100,
      )
    ) {
      setSaveError(
        'Select a valid master operator for every row and enter valid non-negative SMS parts, rate and SD percentage (0–100).',
      )
      return
    }

    const activeOperators = form.operators.filter(
      (operator) => operator.smsParts > 0,
    )

    if (!activeOperators.length || result.totalSmsParts <= 0) {
      setSaveError(
        'Add at least one operator with SMS parts greater than zero.',
      )
      return
    }

    const names = activeOperators.map((operator) =>
      operator.name.trim().toLowerCase(),
    )

    if (new Set(names).size !== names.length) {
      setSaveError('Operator names must be unique within a calculation.')
      return
    }

    if (
      form.chequeOverride !== null &&
      (!Number.isFinite(form.chequeOverride) ||
        form.chequeOverride < 0 ||
        !form.chequeOverrideReason?.trim())
    ) {
      setSaveError(
        'Enter a valid non-negative cheque override and provide a reason.',
      )
      return
    }

    // Keep the existing approved monthly-settings validation unchanged.
    if (
      Number(form.sellingPrice) !== approvedSettings.selling_price ||
      Number(form.btrcRate) !== approvedSettings.btrc_rate
    ) {
      setSaveError(
        `The inputs must match the latest approved settings (${approvedSettings.effective_month}: selling price ${approvedSettings.selling_price}, BTRC rate ${approvedSettings.btrc_rate}).`,
      )
      return
    }

    saveInProgress.current = true
    setSaving(true)

    try {
      // Revalidate selected master operators immediately before saving.
      const selectedOperatorIds = [
        ...new Set(
          activeOperators
            .map((operator) => operator.operatorId)
            .filter((id): id is string => Boolean(id)),
        ),
      ]

      const { data: currentActiveOperators, error: operatorValidationError } =
        await supabase
          .from('operators')
          .select('id, name')
          .eq('is_active', true)
          .in('id', selectedOperatorIds)

      if (operatorValidationError) {
        throw new Error(
          `Could not verify selected operators: ${operatorValidationError.message}`,
        )
      }

      const currentOperatorMap = new Map(
        (currentActiveOperators ?? []).map((operator) => [
          operator.id,
          operator.name,
        ]),
      )

      const invalidOperators = activeOperators.filter((operator) => {
        if (!operator.operatorId) return true

        const currentName = currentOperatorMap.get(operator.operatorId)

        return (
          !currentName ||
          currentName.trim().toLowerCase() !==
          operator.name.trim().toLowerCase()
        )
      })

      if (invalidOperators.length > 0) {
        throw new Error(
          `These operators are no longer active or have changed: ${invalidOperators
            .map((operator) => operator.name)
            .join(', ')}. Refresh the page and select active operators again.`,
        )
      }

      const now = new Date().toISOString()

      const reference = `SMS-${new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '')}-${crypto
          .randomUUID()
          .slice(0, 8)
          .toUpperCase()}`

      const { data: saved, error: parentError } = await supabase
        .from('calculations')
        .insert({
          reference,
          settings_id: approvedSettings.id,
          created_by: user.id,
          calculation_type: form.calculationType ?? 'manual',
          total_phone_count: form.totalPhoneNumbers,
          selling_price_snapshot: form.sellingPrice,
          btrc_rate_snapshot: form.btrcRate,
          calculated_cheque_amount: result.calculatedChequeAmount,
          actual_cheque_amount: result.chequeAmount,
          cheque_overridden: form.chequeOverride !== null,
          cheque_override_reason:
            form.chequeOverride !== null
              ? form.chequeOverrideReason?.trim()
              : null,
          cheque_overridden_by:
            form.chequeOverride !== null ? user.id : null,
          cheque_overridden_at:
            form.chequeOverride !== null ? now : null,
          billing_number: form.billingNumber.trim(),
          cheque_number: form.chequeNumber.trim(),
          total_sms_parts: result.totalSmsParts,
          total_cost: result.totalCost,
          average_cost_per_sms: result.averageCostPerSms,
          total_profit_before_vat: result.grossProfit,
          extra_vat: result.extraVat,
          profit_after_extra_vat: result.profitAfterVat,
        })
        .select('id')
        .single()

      if (parentError) throw parentError

      const operatorRows = result.operators
        .filter((operator) => operator.name.trim() && operator.smsParts > 0)
        .map((operator) => ({
          calculation_id: saved.id,
          operator_id: operator.operatorId ?? null,
          operator_name_snapshot: operator.name.trim(),
          sms_parts: operator.smsParts,
          rate_snapshot: operator.rate,
          sd_percentage_snapshot: operator.sdPercent,
          sd_charge_on_rate: operator.sdAmount,
          total_rate_per_sms: operator.rateWithSd,
          sms_cost: operator.operatorCost,
          allocated_phone_numbers: operator.allocatedPhoneNumbers,
          btrc_rate_snapshot: form.btrcRate,
          btrc_dipping_charge: operator.btrcCost,
          total_cost: operator.totalCost,
          cost_per_sms: operator.costPerSms,
          operator_revenue: operator.revenue,
          operator_profit: operator.profit,
        }))

      const { error: operatorError } = await supabase
        .from('calculation_operators')
        .insert(operatorRows)

      if (operatorError) {
        setSaveBlocked(true)
        setSaveError(
          `Calculation ${reference} was created, but its operator breakdown could not be saved: ${operatorError.message}. Do not retry this calculation; contact an administrator to reconcile the incomplete record.`,
        )
        return
      }

      setSaveMessage(`Saved successfully. Reference: ${reference}`)

      void logActivity({
        userId: user.id,
        action: 'calculation.created',
        entityType: 'calculation',
        entityId: saved.id,
        details: {
          reference,
          calculationType: form.calculationType ?? 'manual',
        },
      }).catch((error) => {
        console.error('Activity logging failed:', error)
      })
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Unable to save this calculation.',
      )
    } finally {
      saveInProgress.current = false
      setSaving(false)
    }
  }

  const updateShared = <K extends keyof CalculationInput>(
    key: K,
    value: CalculationInput[K],
  ) => {
    clearSaveFeedback()

    setForm((current) => ({
      ...current,
      [key]: value,
    }))
  }

  const updateOperator = (
    id: string,
    key: keyof OperatorInput,
    value: string | number | null,
  ) => {
    clearSaveFeedback()

    setForm((current) => ({
      ...current,
      operators: current.operators.map((operator) =>
        operator.id === id
          ? { ...operator, [key]: value }
          : operator,
      ),
    }))
  }

  const addOperator = () => {
    clearSaveFeedback()

    setForm((current) => ({
      ...current,
      operators: [
        ...current.operators,
        {
          id: `operator-${Date.now()}`,
          operatorId: null,
          name: '',
          smsParts: 0,
          rate: 0,
          sdPercent: 0,
        },
      ],
    }))
  }

  const removeOperator = (id: string) => {
    clearSaveFeedback()

    setForm((current) => ({
      ...current,
      operators: current.operators.filter(
        (operator) => operator.id !== id,
      ),
    }))
  }

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title="New Calculation"
          description="Enter operator details and shared billing inputs to calculate SMS media profit."
        />

        <Link
          to="/calculations/import"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <FileSpreadsheet size={16} />
          Import Excel
        </Link>
      </div>

      {importNotice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <span>
            Excel inputs transferred into this calculator. Review the values
            before proceeding.
          </span>
          <button
            onClick={() => setImportNotice(false)}
            className="font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {draftLoading && (
        <p
          role="status"
          className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800"
        >
          Loading saved draft…
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="font-semibold">Shared inputs</h3>
        <p className="mt-1 text-sm text-slate-500">
          These values apply to the complete calculation.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <NumberField
            label="Total phone numbers (A)"
            value={form.totalPhoneNumbers}
            onChange={(value) =>
              updateShared('totalPhoneNumbers', value)
            }
            step="1"
          />

          <NumberField
            label="BTRC rate (H)"
            value={form.btrcRate}
            onChange={(value) => updateShared('btrcRate', value)}
          />

          <NumberField
            label="Selling price per SMS (N)"
            value={form.sellingPrice}
            onChange={(value) => updateShared('sellingPrice', value)}
          />

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Billing number *
            </span>
            <input
              value={form.billingNumber ?? ''}
              onChange={(event) =>
                updateShared('billingNumber', event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Cheque number *
            </span>
            <input
              value={form.chequeNumber ?? ''}
              onChange={(event) =>
                updateShared('chequeNumber', event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Cheque amount override (optional)"
            value={form.chequeOverride ?? 0}
            onChange={(value) =>
              updateShared('chequeOverride', value === 0 ? null : value)
            }
          />

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Override reason{' '}
              {form.chequeOverride !== null ? '*' : '(if applicable)'}
            </span>
            <input
              value={form.chequeOverrideReason ?? ''}
              onChange={(event) =>
                updateShared('chequeOverrideReason', event.target.value)
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Approved settings:{' '}
          {settingsLoading
            ? 'Loading…'
            : approvedSettings
              ? `${approvedSettings.effective_month} · Selling price ৳${approvedSettings.selling_price} · BTRC ৳${approvedSettings.btrc_rate}`
              : 'No approved monthly settings found.'}
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">Operator details</h3>
            <p className="mt-1 text-sm text-slate-500">
              Select an active master operator and enter its SMS parts, rate
              and SD percentage.
            </p>
          </div>

          <button
            onClick={addOperator}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
          >
            <Plus size={16} />
            Add operator
          </button>
        </div>

        {operatorsLoading && (
          <p className="mb-3 text-sm text-slate-500">
            Loading active operators…
          </p>
        )}

        {!operatorsLoading && masterOperators.length === 0 && (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            No active operators found. Add or activate operators from the
            Operators page before creating a calculation.
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="px-3 py-3">Operator</th>
                <th className="px-3 py-3">SMS parts (B)</th>
                <th className="px-3 py-3">Rate (C)</th>
                <th className="px-3 py-3">SD % (D)</th>
                <th className="px-3 py-3 text-right">Operator cost (G)</th>
                <th />
              </tr>
            </thead>

            <tbody>
              {form.operators.map((op) => {
                const calculated = result.operators.find(
                  (item) => item.id === op.id,
                )

                return (
                  <tr key={op.id} className="border-b border-slate-100">
                    <td className="px-3 py-3">
                      <select
                        value={op.operatorId ?? ''}
                        disabled={
                          operatorsLoading || masterOperators.length === 0
                        }
                        onChange={(event) => {
                          const selected = masterOperators.find(
                            (operator) =>
                              operator.id === event.target.value,
                          )

                          clearSaveFeedback()

                          setForm((current) => ({
                            ...current,
                            operators: current.operators.map((operator) =>
                              operator.id === op.id
                                ? {
                                  ...operator,
                                  operatorId: selected?.id ?? null,
                                  name: selected?.name ?? '',
                                }
                                : operator,
                            ),
                          }))
                        }}
                        className="w-full min-w-36 rounded-md border px-2.5 py-2 disabled:bg-slate-100"
                      >
                        <option value="">
                          {operatorsLoading
                            ? 'Loading operators...'
                            : 'Select operator'}
                        </option>

                        {masterOperators.map((operator) => (
                          <option key={operator.id} value={operator.id}>
                            {operator.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min="0"
                        value={op.smsParts || ''}
                        onChange={(event) =>
                          updateOperator(
                            op.id,
                            'smsParts',
                            numberValue(event.target.value),
                          )
                        }
                        className="w-28 rounded-md border px-2.5 py-2"
                      />
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={op.rate || ''}
                        onChange={(event) =>
                          updateOperator(
                            op.id,
                            'rate',
                            numberValue(event.target.value),
                          )
                        }
                        className="w-24 rounded-md border px-2.5 py-2"
                      />
                    </td>

                    <td className="px-3 py-3">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={op.sdPercent || ''}
                        onChange={(event) =>
                          updateOperator(
                            op.id,
                            'sdPercent',
                            numberValue(event.target.value),
                          )
                        }
                        className="w-20 rounded-md border px-2.5 py-2"
                      />
                    </td>

                    <td className="px-3 py-3 text-right">
                      {money(calculated?.operatorCost ?? 0)}
                    </td>

                    <td className="px-3 py-3 text-right">
                      <button
                        onClick={() => removeOperator(op.id)}
                        disabled={form.operators.length === 1}
                        className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-30"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-xs text-slate-400">
          Enter SD as a whole percentage; for example, enter 5 for 5%.
        </p>
      </section>

      <section className="space-y-4">
        <div>
          <h3 className="font-semibold">Calculation results</h3>
          <p className="mt-1 text-sm text-slate-500">
            Results update automatically as you edit inputs.
          </p>
        </div>

        {isLoss && (
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle size={18} />
            The current inputs produce a loss after VAT.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ResultCard
            label="Total SMS parts"
            value={result.totalSmsParts.toLocaleString('en-BD')}
          />
          <ResultCard
            label="Total operator cost"
            value={money(result.totalOperatorCost)}
          />
          <ResultCard
            label="Total BTRC cost"
            value={money(result.totalBtrcCost)}
          />
          <ResultCard label="Total cost (K)" value={money(result.totalCost)} />
          <ResultCard
            label="Average cost / SMS (M)"
            value={money(result.averageCostPerSms)}
          />
          <ResultCard
            label="Profit / SMS (O)"
            value={money(result.profitPerSms)}
          />
          <ResultCard
            label="Gross profit (P)"
            value={money(result.grossProfit)}
          />
          <ResultCard
            label="Cheque amount (T)"
            value={money(result.chequeAmount)}
          />
          <ResultCard label="Extra VAT (Q)" value={money(result.extraVat)} />
          <ResultCard
            label="Profit after VAT (R)"
            value={money(result.profitAfterVat)}
            emphasis
          />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-4 font-semibold">Operator breakdown</h3>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="px-3 py-3">Operator</th>
                <th className="px-3 py-3 text-right">Allocated numbers (I)</th>
                <th className="px-3 py-3 text-right">BTRC cost (J)</th>
                <th className="px-3 py-3 text-right">Total cost (K)</th>
                <th className="px-3 py-3 text-right">Cost / SMS (L)</th>
                <th className="px-3 py-3 text-right">Profit</th>
              </tr>
            </thead>

            <tbody>
              {result.operators.map((operator) => (
                <tr key={operator.id} className="border-b border-slate-100">
                  <td className="px-3 py-3">{operator.name}</td>
                  <td className="px-3 py-3 text-right">
                    {operator.allocatedPhoneNumbers.toLocaleString('en-BD', {
                      maximumFractionDigits: 0,
                    })}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {money(operator.btrcCost)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {money(operator.totalCost)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {money(operator.costPerSms)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    {money(operator.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="space-y-4">
          <div>
            <h3 className="font-semibold">
              {draftId ? 'Update draft' : 'Save as draft'}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Drafts can be incomplete. Saving a draft does not create a
              completed calculation or add anything to calculation history.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-60 flex-1">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                Draft name
              </span>
              <input
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder="e.g. December operator calculation"
                maxLength={120}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
              />
            </label>

            <button
              type="button"
              onClick={() => void saveDraft()}
              disabled={draftSaving || draftLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save size={16} />
              {draftSaving ? 'Saving draft…' : draftId ? 'Update draft' : 'Save draft'}
            </button>
          </div>
        </div>

        <div className="my-5 border-t border-slate-200" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">Complete calculation</h3>
            <p className="mt-1 text-sm text-slate-500">
              This permanently saves the calculation and its operator
              breakdown to history. Completion validations and approved
              monthly-settings rules apply.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void saveCalculation()}
            disabled={
              saving ||
              draftLoading ||
              saveBlocked ||
              Boolean(saveMessage) ||
              settingsLoading ||
              operatorsLoading ||
              !approvedSettings ||
              masterOperators.length === 0
            }
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save size={16} />
            {saving ? 'Saving…' : 'Save calculation'}
          </button>
        </div>

        {saveError && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {saveError}
          </p>
        )}

        {saveMessage && (
          <p
            role="status"
            className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
          >
            {saveMessage}{' '}
            <Link className="ml-2 font-semibold underline" to="/history">
              View history
            </Link>
          </p>
        )}
      </section>
    </section>
  )
}

export default NewCalculationPage
