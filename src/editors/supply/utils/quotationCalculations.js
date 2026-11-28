import { numericValue } from './formatters.js';

export function calculateArea(length, heightOrWidth) {
  const lengthValue = numericValue(length);
  const secondValue = numericValue(heightOrWidth);
  if (!lengthValue || !secondValue) return 0;
  return (lengthValue * secondValue) / 1_000_000;
}

function hasEnteredValue(value) {
  return value !== '' && value !== null && value !== undefined;
}

function calculateRow(row, area, hasAreaOverride = false) {
  const rate = numericValue(row.rate);
  const hasAmountOverride = hasEnteredValue(row.amountOverride);
  const hasAmount =
    hasAmountOverride || ((area > 0 || hasAreaOverride) && hasEnteredValue(row.rate));
  const calculatedAmount = Number((area * rate).toFixed(2));
  const amount = hasAmountOverride
    ? Number(numericValue(row.amountOverride).toFixed(2))
    : calculatedAmount;
  return { ...row, area, rate, calculatedAmount, amount, hasAmount, hasAmountOverride };
}

export function calculateJoineryQuotation(joinery) {
  const rows = joinery?.rows || [];
  const calculatedRows = rows.map((row) => {
    const calculatedArea = calculateArea(row.length, row.height);
    const hasAreaOverride = hasEnteredValue(row.areaOverride);
    const area = hasAreaOverride ? numericValue(row.areaOverride) : calculatedArea;
    return { ...calculateRow(row, area, hasAreaOverride), calculatedArea, hasAreaOverride };
  });
  const totalArea = calculatedRows.reduce((sum, row) => sum + row.area, 0);
  const calculatedPrice = calculatedRows.reduce((sum, row) => sum + row.amount, 0);
  const override = numericValue(joinery?.totalPriceOverride);
  const hasOverride = hasEnteredValue(joinery?.totalPriceOverride);
  const hasCalculatedPrice = calculatedRows.some((row) => row.hasAmount);
  const totalPrice = hasOverride ? override : calculatedPrice;
  return {
    rows: calculatedRows,
    totalArea,
    totalPrice,
    hasPrice: hasOverride || hasCalculatedPrice,
  };
}

export function calculateStoneQuotation(stone) {
  const rows = stone?.rows || [];
  const calculatedRows = rows.map((row) => {
    const calculatedArea = calculateArea(row.length, row.width);
    const hasAreaOverride = hasEnteredValue(row.areaOverride);
    const area = hasAreaOverride ? numericValue(row.areaOverride) : calculatedArea;
    return { ...calculateRow(row, area, hasAreaOverride), calculatedArea, hasAreaOverride };
  });
  const calculatedPrice = calculatedRows.reduce((sum, row) => sum + row.amount, 0);
  const override = numericValue(stone?.totalPriceOverride);
  const hasOverride = hasEnteredValue(stone?.totalPriceOverride);
  const hasCalculatedPrice = calculatedRows.some((row) => row.hasAmount);
  const totalPrice = hasOverride ? override : calculatedPrice;
  return { rows: calculatedRows, totalPrice, hasPrice: hasOverride || hasCalculatedPrice };
}

export function calculateAppendixTotals(appendix) {
  return {
    joinery: calculateJoineryQuotation(appendix?.joinery || {}),
    stone: calculateStoneQuotation(appendix?.stone || {}),
  };
}

/**
 * Returns the effective agreement prices, contract total and the four automatically
 * calculated payment amounts. Quotation totals take precedence whenever their sync
 * switch is enabled and a quotation price is available.
 */
export function calculateSupplyAgreementAmounts(data) {
  const appendixTotals = calculateAppendixTotals(data?.appendix);
  const commercial = data?.commercial || {};
  const paymentStages = data?.paymentStages || [];

  const joineryIsSynced = Boolean(
    data?.appendix?.joinery?.syncToContractPrice && appendixTotals.joinery.hasPrice,
  );
  const stoneIsSynced = Boolean(
    commercial.includeStone &&
    data?.appendix?.stone?.syncToContractPrice &&
    appendixTotals.stone.hasPrice,
  );

  const joineryPrice = joineryIsSynced
    ? appendixTotals.joinery.totalPrice
    : commercial.joineryPrice;
  const stonePrice = commercial.includeStone
    ? stoneIsSynced
      ? appendixTotals.stone.totalPrice
      : commercial.stonePrice
    : '';

  const productAndFreightTotal =
    numericValue(joineryPrice) + numericValue(stonePrice) + numericValue(commercial.freightCost);
  const hasProductAndFreightValue =
    joineryIsSynced ||
    stoneIsSynced ||
    hasEnteredValue(commercial.joineryPrice) ||
    (commercial.includeStone && hasEnteredValue(commercial.stonePrice)) ||
    hasEnteredValue(commercial.freightCost);

  const firstPayment = paymentStages[0]?.amount ?? '';
  // Keep the existing field for joinery so older saved agreements retain their fee.
  const joineryInstallationFee = commercial.installationFee;
  const stoneInstallationFee = commercial.includeStone ? commercial.stoneInstallationFee : '';
  const hasInstallationFee =
    hasEnteredValue(joineryInstallationFee) || hasEnteredValue(stoneInstallationFee);
  const totalInstallationFee =
    numericValue(joineryInstallationFee) + numericValue(stoneInstallationFee);

  const handlingFee = commercial.handlingFee;
  const wasteDisposalFee = commercial.wasteDisposalFee;
  const hasThirdPaymentValue =
    hasProductAndFreightValue || hasEnteredValue(handlingFee) || hasEnteredValue(wasteDisposalFee);

  const priceInputs = [
    joineryPrice,
    stonePrice,
    commercial.freightCost,
    handlingFee,
    wasteDisposalFee,
    joineryInstallationFee,
    stoneInstallationFee,
  ];
  const totalContractPrice = hasEnteredValue(commercial.totalOverride)
    ? commercial.totalOverride
    : priceInputs.some(hasEnteredValue)
      ? priceInputs.reduce((sum, value) => sum + numericValue(value), 0)
      : '';

  const automaticPaymentAmounts = [
    firstPayment,
    hasProductAndFreightValue ? productAndFreightTotal / 2 - numericValue(firstPayment) : '',
    hasThirdPaymentValue
      ? productAndFreightTotal / 2 + numericValue(handlingFee) + numericValue(wasteDisposalFee)
      : '',
    hasInstallationFee ? totalInstallationFee / 2 : '',
    hasInstallationFee ? totalInstallationFee / 2 : '',
  ];

  return {
    appendixTotals,
    joineryPrice,
    stonePrice,
    joineryIsSynced,
    stoneIsSynced,
    productAndFreightTotal,
    totalInstallationFee,
    totalContractPrice,
    automaticPaymentAmounts,
  };
}
