import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrateSupplyAgreement } from '../src/app/migrations.js';
import { defaultAgreement } from '../src/editors/supply/data/defaultAgreement.js';
import { numericValue } from '../src/editors/supply/utils/formatters.js';
import {
  calculateAppendixTotals,
  calculateSupplyAgreementAmounts,
} from '../src/editors/supply/utils/quotationCalculations.js';
import { mergeAgreement } from '../src/utils/storage.js';

for (const kind of ['joinery', 'stone']) {
  const row = (rate) => ({ length: '2000', height: '1500', width: '1500', rate });
  const quotation = (rows) => ({
    rows,
    defaultRate: '',
    totalPriceOverride: '',
    syncToContractPrice: true,
  });
  const total = (value) => calculateAppendixTotals({ [kind]: value })[kind];

  test(`${kind}: independent rates, decimals, zero, empty and deleted rows`, () => {
    const value = quotation([row('100.50'), row('200'), row('0'), row('')]);
    assert.equal(total(value).totalPrice, 901.5);
    assert.equal(total({ ...value, rows: value.rows.slice(1) }).totalPrice, 600);
    assert.equal(total(quotation([row('0')])).hasPrice, true);
    assert.equal(total(quotation([row('')])).hasPrice, false);
    assert.equal(total(quotation([])).totalPrice, 0);
  });

  test(`${kind}: legacy migration preserves amounts and survives export/import`, () => {
    const rows = ['', undefined, null, '0', 0, '200'].map(row);
    const value = { ...quotation(rows), defaultRate: '150' };
    const expected = rows.reduce((sum, item) => sum + 3 * (numericValue(item.rate) || 150), 0);
    const original = { appendix: { [kind]: value } };
    const migrated = migrateSupplyAgreement(original);
    assert.equal(total(migrated.appendix[kind]).totalPrice, expected);
    assert.equal(original.appendix[kind].defaultRate, '150');
    assert.equal(migrated.appendix[kind].defaultRate, '');
    assert.deepEqual(migrateSupplyAgreement(migrated), migrated);
    migrated.appendix[kind].rows[0].rate = '0';
    const restored = migrateSupplyAgreement(
      mergeAgreement(defaultAgreement, JSON.parse(JSON.stringify(migrated))),
    );
    assert.equal(restored.appendix[kind].rows[0].rate, '0');
    assert.equal(total(restored.appendix[kind]).totalPrice, expected - 450);
  });

  test(`${kind}: total override and agreement synchronisation`, () => {
    const value = quotation([row('100'), row('200')]);
    const data = mergeAgreement(defaultAgreement, {
      appendix: { [kind]: value },
      commercial: { includeStone: true },
    });
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 900);
    data.appendix[kind].totalPriceOverride = '1200';
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 1200);
    data.appendix[kind].totalPriceOverride = '0';
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 0);
    data.appendix[kind].totalPriceOverride = '';
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 900);
    data.appendix[kind].syncToContractPrice = false;
    data.commercial[`${kind}Price`] = '700';
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], '700');
  });
  test(`${kind}: row amount overrides, zero, reset, sync and persistence`, () => {
    const value = quotation([{ ...row('100'), amountOverride: '250.25' }, row('200')]);
    assert.equal(total(value).totalPrice, 850.25);
    value.rows[0].rate = '500';
    assert.equal(total(value).rows[0].amount, 250.25);
    value.rows[0].amountOverride = '0';
    assert.equal(total(value).totalPrice, 600);
    value.rows[0].amountOverride = '';
    assert.equal(total(value).totalPrice, 2100);
    value.rows = [{ amountOverride: '123.45' }];
    assert.equal(total(value).hasPrice, true);
    assert.equal(total(value).totalPrice, 123.45);
    const data = migrateSupplyAgreement(
      mergeAgreement(
        defaultAgreement,
        JSON.parse(
          JSON.stringify({
            appendix: { [kind]: value },
            commercial: { includeStone: true },
          }),
        ),
      ),
    );
    assert.equal(data.appendix[kind].rows[0].amountOverride, '123.45');
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 123.45);
    data.appendix[kind].totalPriceOverride = '900';
    assert.equal(calculateSupplyAgreementAmounts(data)[`${kind}Price`], 900);
  });

  test(`${kind}: totals sum the displayed rounded row amounts`, () => {
    const value = quotation([row('100.111'), row('100.111')]);
    assert.equal(total(value).rows[0].amount, 300.33);
    assert.equal(total(value).totalPrice, 600.66);
  });
}

test('joinery: manual projection area updates totals and survives dimension changes', () => {
  const row = { length: '1000', height: '1000', rate: '200', areaOverride: '2.75' };
  const totals = () =>
    calculateAppendixTotals({
      joinery: { rows: [row, { length: '1000', height: '2000', rate: '100' }] },
    }).joinery;
  assert.equal(totals().rows[0].amount, 550);
  assert.equal(totals().totalArea, 4.75);
  assert.equal(totals().totalPrice, 750);
  row.length = '3000';
  assert.equal(totals().rows[0].area, 2.75);
  row.amountOverride = '123';
  row.areaOverride = '4';
  assert.equal(totals().rows[0].amount, 123);
  row.amountOverride = '';
  assert.equal(totals().rows[0].amount, 800);
  row.areaOverride = '';
  assert.equal(totals().rows[0].area, 3);
  assert.equal(totals().rows[0].amount, 600);
  assert.equal(totals().rows[0].hasAreaOverride, false);
});

test('joinery: manual area works without dimensions, including zero', () => {
  for (const areaOverride of ['2.5', '0', 0]) {
    const row = { areaOverride, rate: '100' };
    const result = calculateAppendixTotals({ joinery: { rows: [row] } }).joinery;
    assert.equal(result.totalArea, Number(areaOverride));
    assert.equal(result.totalPrice, Number(areaOverride) * 100);
    assert.equal(result.hasPrice, true);
    assert.equal(result.rows[0].hasAreaOverride, true);
  }
});

test('joinery: area overrides survive JSON import and sync to the agreement', () => {
  const saved = {
    appendix: {
      joinery: { rows: [{ areaOverride: '3.25', rate: '200' }], syncToContractPrice: true },
    },
  };
  const restored = migrateSupplyAgreement(
    mergeAgreement(defaultAgreement, JSON.parse(JSON.stringify(saved))),
  );
  assert.equal(restored.appendix.joinery.rows[0].areaOverride, '3.25');
  assert.equal(calculateSupplyAgreementAmounts(restored).joineryPrice, 650);
  restored.appendix.joinery.rows[0].areaOverride = '0';
  assert.equal(calculateSupplyAgreementAmounts(restored).joineryPrice, 0);
  for (const areaOverride of ['', undefined, null]) {
    const result = calculateAppendixTotals({
      joinery: { rows: [{ length: '2000', height: '1500', rate: '100', areaOverride }] },
    }).joinery;
    assert.equal(result.totalArea, 3);
    assert.equal(result.totalPrice, 300);
  }
});

test('stone: manual area takes precedence over length and width until reset', () => {
  const row = { length: '1000', width: '600', rate: '200' };
  const totals = () => calculateAppendixTotals({ stone: { rows: [row] } }).stone;
  assert.equal(totals().rows[0].area, 0.6);
  assert.equal(totals().totalPrice, 120);
  row.areaOverride = '2.75';
  assert.equal(totals().rows[0].area, 2.75);
  assert.equal(totals().totalPrice, 550);
  row.length = '3000';
  row.width = '800';
  assert.equal(totals().rows[0].calculatedArea, 2.4);
  assert.equal(totals().rows[0].area, 2.75);
  row.amountOverride = '123.45';
  row.areaOverride = '4';
  assert.equal(totals().totalPrice, 123.45);
  row.amountOverride = '';
  assert.equal(totals().totalPrice, 800);
  for (const automatic of ['', undefined, null]) {
    row.areaOverride = automatic;
    assert.equal(totals().rows[0].area, 2.4);
    assert.equal(totals().rows[0].hasAreaOverride, false);
    assert.equal(totals().totalPrice, 480);
  }
});

test('stone: manual area supports missing dimensions and zero without creating an unpriced amount', () => {
  for (const areaOverride of ['2.5', '0', 0]) {
    const quotation = { rows: [{ areaOverride, rate: '100' }] };
    const result = calculateAppendixTotals({ stone: quotation }).stone;
    assert.equal(result.rows[0].area, Number(areaOverride));
    assert.equal(result.rows[0].hasAreaOverride, true);
    assert.equal(result.totalPrice, Number(areaOverride) * 100);
    assert.equal(result.hasPrice, true);
    quotation.rows[0].rate = '';
    assert.equal(calculateAppendixTotals({ stone: quotation }).stone.hasPrice, false);
  }
  const result = calculateAppendixTotals({ stone: { rows: [{ rate: '100' }] } }).stone;
  assert.equal(result.rows[0].hasAreaOverride, false);
  assert.equal(result.hasPrice, false);
});

test('stone: area overrides survive JSON import, respect total overrides and sync to the agreement', () => {
  const saved = {
    appendix: {
      stone: {
        rows: [{ length: '2000', width: '1500', areaOverride: '3.25', rate: '200' }],
        syncToContractPrice: true,
      },
    },
  };
  const restore = (data) =>
    migrateSupplyAgreement(mergeAgreement(defaultAgreement, JSON.parse(JSON.stringify(data))));
  const restored = restore(saved);
  assert.equal(restored.appendix.stone.rows[0].areaOverride, '3.25');
  assert.equal(calculateSupplyAgreementAmounts(restored).stonePrice, 650);
  restored.appendix.stone.totalPriceOverride = '500';
  restored.appendix.stone.rows[0].areaOverride = '4';
  assert.equal(calculateSupplyAgreementAmounts(restored).stonePrice, 500);
  restored.appendix.stone.totalPriceOverride = '';
  assert.equal(calculateSupplyAgreementAmounts(restored).stonePrice, 800);
  restored.appendix.stone.rows[0].areaOverride = '0';
  assert.equal(calculateSupplyAgreementAmounts(restore(restored)).stonePrice, 0);
  delete restored.appendix.stone.rows[0].areaOverride;
  const legacy = restore(restored);
  const legacyTotals = calculateSupplyAgreementAmounts(legacy);
  assert.equal(legacyTotals.appendixTotals.stone.rows[0].hasAreaOverride, false);
  assert.equal(legacyTotals.stonePrice, 600);
});

test('supply: separate installation fees contribute once to the contract and payment totals', () => {
  const data = mergeAgreement(defaultAgreement, {
    commercial: {
      joineryPrice: '40000',
      stonePrice: '10000',
      freightCost: '5000',
      handlingFee: '1000',
      wasteDisposalFee: '500',
      installationFee: '12000',
      stoneInstallationFee: '3000',
    },
  });
  data.paymentStages[0].amount = '2000';
  const result = calculateSupplyAgreementAmounts(data);
  assert.equal(result.totalInstallationFee, 15000);
  assert.equal(result.totalContractPrice, 71500);
  assert.deepEqual(result.automaticPaymentAmounts, ['2000', 25500, 29000, 7500, 7500]);
  assert.equal(
    result.automaticPaymentAmounts.reduce((sum, v) => sum + numericValue(v), 0),
    71500,
  );
});

test('supply: excluding stone removes its product and installation fees without discarding them', () => {
  const data = mergeAgreement(defaultAgreement, {
    commercial: {
      includeStone: false,
      joineryPrice: '40000',
      stonePrice: '10000',
      installationFee: '12000',
      stoneInstallationFee: '3000',
    },
  });
  const result = calculateSupplyAgreementAmounts(data);
  assert.equal(result.totalContractPrice, 52000);
  assert.equal(result.totalInstallationFee, 12000);
  assert.deepEqual(result.automaticPaymentAmounts.slice(3), [6000, 6000]);
  assert.equal(data.commercial.stoneInstallationFee, '3000');
  data.commercial.includeStone = true;
  assert.equal(calculateSupplyAgreementAmounts(data).totalContractPrice, 65000);
});

test('supply: blank, zero, decimal and stone-only installation fees are handled independently', () => {
  const data = mergeAgreement(defaultAgreement, {});
  const result = () => calculateSupplyAgreementAmounts(data);
  assert.equal(result().totalContractPrice, '');
  assert.deepEqual(result().automaticPaymentAmounts.slice(3), ['', '']);
  data.commercial.stoneInstallationFee = '2400.50';
  assert.equal(result().totalContractPrice, 2400.5);
  assert.deepEqual(result().automaticPaymentAmounts.slice(3), [1200.25, 1200.25]);
  data.commercial.installationFee = '1000.50';
  assert.equal(result().totalContractPrice, 3401);
  assert.deepEqual(result().automaticPaymentAmounts.slice(3), [1700.5, 1700.5]);
  for (const zero of ['0', 0]) {
    data.commercial.stoneInstallationFee = zero;
    data.commercial.installationFee = '';
    assert.equal(result().totalContractPrice, 0);
    assert.deepEqual(result().automaticPaymentAmounts.slice(3), [0, 0]);
  }
  data.commercial.stoneInstallationFee = '';
  assert.equal(result().totalContractPrice, '');
  assert.deepEqual(result().automaticPaymentAmounts.slice(3), ['', '']);
});

test('supply: contract total overrides keep precedence over split installation fees', () => {
  const data = mergeAgreement(defaultAgreement, {
    commercial: { installationFee: '1000', stoneInstallationFee: '500' },
  });
  for (const override of ['1234.56', '0', 0]) {
    data.commercial.totalOverride = override;
    assert.equal(calculateSupplyAgreementAmounts(data).totalContractPrice, override);
  }
  data.commercial.totalOverride = '';
  assert.equal(calculateSupplyAgreementAmounts(data).totalContractPrice, 1500);
});

test('supply: older saved fees retain their amount and both fees survive JSON round trips', () => {
  const restore = (value) =>
    migrateSupplyAgreement(mergeAgreement(defaultAgreement, JSON.parse(JSON.stringify(value))));
  const old = { commercial: { installationFee: '12000' } };
  const restored = restore(old);
  assert.equal(restored.commercial.installationFee, '12000');
  assert.equal(restored.commercial.stoneInstallationFee, '');
  assert.equal(calculateSupplyAgreementAmounts(restored).totalContractPrice, 12000);
  assert.deepEqual(
    calculateSupplyAgreementAmounts(restored).automaticPaymentAmounts.slice(3),
    [6000, 6000],
  );
  restored.commercial.installationFee = '9000';
  restored.commercial.stoneInstallationFee = '3000';
  const reimported = restore(restored);
  assert.equal(reimported.commercial.installationFee, '9000');
  assert.equal(reimported.commercial.stoneInstallationFee, '3000');
  assert.equal(calculateSupplyAgreementAmounts(reimported).totalContractPrice, 12000);
  assert.deepEqual(old, { commercial: { installationFee: '12000' } });
});
