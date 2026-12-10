export type OperatorInput = {
  id: string
  operatorId?: string | null
  name: string
  smsParts: number
  rate: number
  sdPercent: number
}

export type CalculationInput = {
  totalPhoneNumbers: number
  btrcRate: number
  sellingPrice: number
  operators: OperatorInput[]
  chequeOverride: number | null
  billingNumber?: string
  chequeNumber?: string
  chequeOverrideReason?: string
  calculationType?: 'manual' | 'excel_import' | 'duplicate' | 'recalculation'
}

export function calculateSmsProfit(input: CalculationInput) {
  const operatorsInput = input.operators.map((operator) => ({
    ...operator,
    smsParts: Math.max(0, Number.isFinite(operator.smsParts) ? operator.smsParts : 0),
  }))
  const totalSmsParts = operatorsInput.reduce((sum, item) => sum + item.smsParts, 0)
  const operators = operatorsInput.map((operator) => {
    const sdAmount = operator.rate * (operator.sdPercent / 100)
    const rateWithSd = operator.rate + sdAmount
    const operatorCost = operator.smsParts * rateWithSd
    const allocatedPhoneNumbers = totalSmsParts > 0
      ? input.totalPhoneNumbers * operator.smsParts / totalSmsParts
      : 0
    const btrcCost = input.btrcRate * allocatedPhoneNumbers
    const totalCost = operatorCost + btrcCost
    const costPerSms = operator.smsParts > 0 ? totalCost / operator.smsParts : 0
    const revenue = operator.smsParts * input.sellingPrice
    return {
      ...operator,
      sdAmount,
      rateWithSd,
      operatorCost,
      allocatedPhoneNumbers,
      btrcCost,
      totalCost,
      costPerSms,
      revenue,
      profit: revenue - totalCost,
    }
  })
  const totalOperatorCost = operators.reduce((sum, item) => sum + item.operatorCost, 0)
  const totalBtrcCost = operators.reduce((sum, item) => sum + item.btrcCost, 0)
  const totalCost = totalOperatorCost + totalBtrcCost
  const averageCostPerSms = totalSmsParts > 0 ? totalCost / totalSmsParts : 0
  const profitPerSms = input.sellingPrice - averageCostPerSms
  const grossProfit = profitPerSms * totalSmsParts
  const calculatedChequeAmount = totalSmsParts * input.sellingPrice
  const chequeAmount = input.chequeOverride ?? calculatedChequeAmount
  const extraVat = chequeAmount * 15 / 115
  const profitAfterVat = grossProfit - extraVat

  return {
    totalSmsParts,
    totalOperatorCost,
    totalBtrcCost,
    totalCost,
    averageCostPerSms,
    profitPerSms,
    grossProfit,
    calculatedChequeAmount,
    chequeAmount,
    extraVat,
    profitAfterVat,
    operators,
  }
}
