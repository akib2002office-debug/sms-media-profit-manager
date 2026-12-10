
import { useState } from 'react'
import type ExcelJS from 'exceljs'
import { AlertCircle, ArrowLeft, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../../components/shared/PageHeader'
import { supabase } from '../../lib/supabase/client'
import type { CalculationInput, OperatorInput } from '../../lib/calculations/sms-calculator'

type ImportedOperator = {
  name: string
  smsParts: number
  rate: number
  sdPercent: number
}

type ParsedWorkbook = {
  fileName: string
  sheetName: string
  operators: ImportedOperator[]
  totalPhoneNumbers: number
  btrcRate: number
  sellingPrice: number
  billingNumber: string
  chequeNumber: string
  chequeAmount: number | null
  notes: string[]
}

const text = (value: ExcelJS.CellValue): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    if ('result' in value) return text(value.result as ExcelJS.CellValue)
    if ('text' in value && typeof value.text === 'string') return value.text
    if ('richText' in value && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('')
    return ''
  }
  return String(value)
}

const numeric = (value: ExcelJS.CellValue, label: string, options: { optional?: boolean } = {}): number | null => {
  const raw = text(value).replace(/,/g, '').trim()
  if (!raw) {
    if (options.optional) return null
    throw new Error(`${label} is required.`)
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a valid number.`)
  if (parsed < 0) throw new Error(`${label} cannot be negative.`)
  return parsed
}

const cell = (sheet: ExcelJS.Worksheet, row: number, column: number) =>
  sheet.getRow(row).getCell(column).value

const normalizedLabel = (value: ExcelJS.CellValue) =>
  text(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const findField = (sheet: ExcelJS.Worksheet, label: string): ExcelJS.CellValue => {
  const expected = normalizedLabel(label)
  for (let row = 1; row <= sheet.rowCount; row += 1) {
    if (normalizedLabel(cell(sheet, row, 1)) === expected) return cell(sheet, row, 2)
  }
  return null
}

const parseVerticalTemplate = (sheet: ExcelJS.Worksheet) => {
  const totalPhoneNumbers = numeric(findField(sheet, 'Total Phone Numbers'), 'Total Phone Numbers')!
  const btrcRate = numeric(findField(sheet, 'BTRC Rate'), 'BTRC Rate')!
  const sellingPrice = numeric(findField(sheet, 'Selling Price per SMS'), 'Selling Price per SMS')!
  const billingNumber = text(findField(sheet, 'Billing Number')).trim()
  const chequeNumber = text(findField(sheet, 'Cheque Number')).trim()
  const overrideValue = findField(sheet, 'Cheque Amount Override')
  const chequeAmount = numeric(overrideValue, 'Cheque Amount Override', { optional: true })

  const operators: ImportedOperator[] = []
  for (let row = 1; row <= sheet.rowCount; row += 1) {
    if (normalizedLabel(cell(sheet, row, 1)) !== 'operator name') continue
    const name = text(cell(sheet, row, 2)).trim()
    const smsPartsLabel = normalizedLabel(cell(sheet, row + 1, 1))
    const rateLabel = normalizedLabel(cell(sheet, row + 2, 1))
    const sdLabel = normalizedLabel(cell(sheet, row + 3, 1))
    if (smsPartsLabel !== 'sms parts' || rateLabel !== 'rate' || sdLabel !== 'sd percentage') {
      throw new Error(`Operator block near row ${row} is incomplete. Expected Operator Name, SMS Parts, Rate and SD Percentage in order.`)
    }
    const smsPartsText = text(cell(sheet, row + 1, 2)).trim()
    const rateText = text(cell(sheet, row + 2, 2)).trim()
    const sdText = text(cell(sheet, row + 3, 2)).trim()
    if (!name && !smsPartsText && !rateText && !sdText) continue
    if (!name) throw new Error(`Operator name is missing near row ${row}.`)
    if (!smsPartsText || !rateText || !sdText) throw new Error(`Operator "${name}" has a missing SMS Parts, Rate or SD Percentage value.`)
    const smsParts = numeric(cell(sheet, row + 1, 2), `${name} SMS Parts`)!
    const rate = numeric(cell(sheet, row + 2, 2), `${name} Rate`)!
    const sdPercent = numeric(cell(sheet, row + 3, 2), `${name} SD Percentage`)!
    if (sdPercent > 100) throw new Error(`Operator "${name}" SD Percentage cannot exceed 100%.`)
    operators.push({ name, smsParts, rate, sdPercent })
  }

  if (!operators.length) throw new Error('No operator blocks were found. Use the latest vertical Calculation Form template.')
  if (totalPhoneNumbers <= 0) throw new Error('Total Phone Numbers must be greater than zero.')
  if (sellingPrice <= 0) throw new Error('Selling Price per SMS must be greater than zero.')
  if (!operators.some((operator) => operator.smsParts > 0)) throw new Error('At least one operator must have SMS Parts greater than zero.')
  const duplicateNames = operators.map((operator) => operator.name.trim().toLowerCase()).filter((name, index, all) => all.indexOf(name) !== index)
  if (duplicateNames.length) throw new Error(`Duplicate operator name found: ${duplicateNames[0]}.`)
  return { operators, totalPhoneNumbers, btrcRate, sellingPrice, billingNumber, chequeNumber, chequeAmount }
}

const parseLegacyTemplate = (sheet: ExcelJS.Worksheet) => {
  const headerText = [6, 7, 8]
    .map((row) => Array.from({ length: 22 }, (_, index) => text(cell(sheet, row, index + 2))).join(' '))
    .join(' ')
    .toLowerCase()
  if (!headerText.includes('phone number count') || !headerText.includes('sms part count')) {
    throw new Error('This workbook does not match the latest vertical template or the previous SMS workbook format.')
  }

  const operators: ImportedOperator[] = []
  for (let row = 9; row <= sheet.rowCount; row += 1) {
    const name = text(cell(sheet, row, 2)).trim()
    if (!name || /^(opr cost|total|grand total|summary)$/i.test(name)) continue
    const smsParts = numeric(cell(sheet, row, 4), `Row ${row} SMS Parts`)!
    const rate = numeric(cell(sheet, row, 5), `Row ${row} Rate`)!
    const sdPercent = numeric(cell(sheet, row, 6), `Row ${row} SD Percentage`)! * 100
    if (sdPercent > 100) throw new Error(`Operator "${name}" SD Percentage cannot exceed 100%.`)
    operators.push({ name, smsParts, rate, sdPercent })
  }

  if (!operators.length || !operators.some((operator) => operator.smsParts > 0)) throw new Error('At least one operator row with SMS parts greater than zero is required.')
  const totalPhoneNumbers = numeric(cell(sheet, 9, 3), 'Total Phone Numbers')!
  const btrcRate = numeric(cell(sheet, 9, 10), 'BTRC Rate')!
  const sellingPrice = numeric(cell(sheet, 9, 16), 'Selling Price per SMS')!
  if (totalPhoneNumbers <= 0) throw new Error('Total Phone Numbers must be greater than zero.')
  if (sellingPrice <= 0) throw new Error('Selling Price per SMS must be greater than zero.')
  const duplicateNames = operators.map((operator) => operator.name.trim().toLowerCase()).filter((name, index, all) => all.indexOf(name) !== index)
  if (duplicateNames.length) throw new Error(`Duplicate operator name found: ${duplicateNames[0]}.`)

  return {
    operators,
    totalPhoneNumbers,
    btrcRate,
    sellingPrice,
    billingNumber: text(cell(sheet, 9, 21)).trim(),
    chequeNumber: text(cell(sheet, 9, 23)).trim(),
    chequeAmount: numeric(cell(sheet, 9, 22), 'Cheque Amount Override', { optional: true }),
  }
}

function ExcelImportPage() {
  const navigate = useNavigate()
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [transferring, setTransferring] = useState(false)

  const readWorkbook = async (file?: File) => {
    if (!file) return
    if (!/\.(xlsx|xlsm)$/i.test(file.name)) {
      setError('Please choose an .xlsx or .xlsm workbook.')
      setParsed(null)
      return
    }

    setLoading(true)
    setError('')
    setParsed(null)

    try {
      const { default: ExcelJS } = await import('exceljs')
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(await file.arrayBuffer())
      const sheet = workbook.worksheets[0]
      if (!sheet) throw new Error('No worksheet found.')

      // Prefer the latest vertical form; retain support for the older office workbook.
      const verticalHasFields = normalizedLabel(cell(sheet, 5, 1)) === 'total phone numbers'
      const shared = verticalHasFields ? parseVerticalTemplate(sheet) : parseLegacyTemplate(sheet)
      const notes: string[] = []
      if (!shared.billingNumber) notes.push('Billing Number is blank.')
      if (!shared.chequeNumber) notes.push('Cheque Number is blank.')

      setParsed({ fileName: file.name, sheetName: sheet.name, ...shared, notes })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to read this workbook.')
    } finally {
      setLoading(false)
    }
  }

  const transferImportedData = async () => {
    if (!parsed || transferring) return

    setTransferring(true)
    setError('')

    try {
      const { data: activeOperators, error: operatorsError } = await supabase
        .from('operators')
        .select('id, name')
        .eq('is_active', true)

      if (operatorsError) {
        throw new Error(`Unable to verify operators: ${operatorsError.message}`)
      }

      const operatorMap = new Map(
        (activeOperators ?? []).map((operator) => [
          operator.name.trim().toLowerCase(),
          operator,
        ])
      )

      const unmatchedNames: string[] = []

      const operators: OperatorInput[] = parsed.operators.map((operator, index) => {
        const matched = operatorMap.get(operator.name.trim().toLowerCase())

        if (!matched) unmatchedNames.push(operator.name)

        return {
          id: `imported-${index + 1}`,
          operatorId: matched?.id ?? null,
          name: matched?.name ?? operator.name,
          smsParts: operator.smsParts,
          rate: operator.rate,
          sdPercent: operator.sdPercent,
        }
      })

      if (unmatchedNames.length > 0) {
        throw new Error(
          `These workbook operators are not active in Operators: ${unmatchedNames.join(', ')}. Add or activate them, then import again.`
        )
      }

      const input: CalculationInput = {
        totalPhoneNumbers: parsed.totalPhoneNumbers,
        btrcRate: parsed.btrcRate,
        sellingPrice: parsed.sellingPrice,
        chequeOverride: parsed.chequeAmount,
        billingNumber: parsed.billingNumber,
        chequeNumber: parsed.chequeNumber,
        calculationType: 'excel_import',
        operators,
      }

      navigate('/calculations/new', {
        state: { importedCalculation: input },
      })
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to transfer imported data.'
      )
    } finally {
      setTransferring(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Excel Import & Review"
          description="Import the standard vertical Excel form, review detected values, then transfer them into the calculator."
        />
        <button
          onClick={() => navigate('/calculations/new')}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft size={16} /> Back to calculator
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
            <FileSpreadsheet size={22} />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Choose your SMS workbook</h3>
            <p className="mt-1 text-sm text-slate-500">
              Use the latest vertical Calculation Form: shared inputs first, operator blocks one after another, then billing and cheque details. Older office workbooks are also supported.
            </p>
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-9 text-center hover:border-slate-500 hover:bg-slate-100">
          <Upload size={25} className="text-slate-500" />
          <span className="mt-3 text-sm font-semibold text-slate-800">
            {loading ? 'Reading workbook…' : 'Choose Excel file'}
          </span>
          <span className="mt-1 text-xs text-slate-500">.xlsx or .xlsm</span>
          <input
            type="file"
            accept=".xlsx,.xlsm"
            className="sr-only"
            disabled={loading || transferring}
            onChange={(event) => {
              void readWorkbook(event.target.files?.[0])
              event.currentTarget.value = ''
            }}
          />
        </label>

        {error && (
          <div className="mt-4 flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={17} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {parsed && (
        <>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={18} /> Workbook recognized
            </div>
            <p className="mt-1">
              {parsed.fileName} · {parsed.sheetName} · {parsed.operators.length} operator rows detected
            </p>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-semibold text-slate-900">Shared inputs detected</h3>
            <p className="mt-1 text-sm text-slate-500">Read from the shared input fields in the vertical form.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                ['Total phone numbers', parsed.totalPhoneNumbers.toLocaleString('en-BD')],
                ['BTRC rate', String(parsed.btrcRate)],
                ['Selling price per SMS', String(parsed.sellingPrice)],
                ['Billing number', parsed.billingNumber || 'Not provided'],
                ['Cheque amount override', parsed.chequeAmount === null ? 'Automatic calculation' : `৳${parsed.chequeAmount.toLocaleString('en-BD')}`],
                ['Cheque number', parsed.chequeNumber || 'Not provided'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="mt-1 font-semibold text-slate-800">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-semibold text-slate-900">Operator rows</h3>
            <p className="mt-1 text-sm text-slate-500">
              One operator block is read at a time. SD is entered as a whole percentage (for example, 15 for 15%).
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-3 py-3">Operator</th>
                    <th className="px-3 py-3 text-right">SMS parts (B)</th>
                    <th className="px-3 py-3 text-right">Rate (C)</th>
                    <th className="px-3 py-3 text-right">SD % (D)</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.operators.map((operator) => (
                    <tr key={operator.name} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-3 font-medium">{operator.name}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{operator.smsParts.toLocaleString('en-BD')}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{operator.rate}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{operator.sdPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>Review:</strong> Verify the detected values before transferring them. Billing and cheque identifiers are transferred to the calculator and can be saved with the calculation.
            </div>

            {parsed.notes.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-800">
                {parsed.notes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            )}

            <button
              onClick={() => void transferImportedData()}
              disabled={transferring || loading}
              className="mt-5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {transferring ? 'Verifying operators…' : 'Use imported data in calculator'}
            </button>
          </section>
        </>
      )}
    </section>
  )
}

export default ExcelImportPage
