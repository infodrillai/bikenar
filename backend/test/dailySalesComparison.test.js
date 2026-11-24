const { test } = require('node:test');
const assert = require('node:assert/strict');
const { comparisonOptions, buildComparison, generateDailyComparisonExcel } = require('../dailySalesComparisonService');

test('validates dates and uses explicit full-month or matched ranges', () => {
  assert.throws(() => comparisonOptions('2026-02-30'), /valid/);
  assert.throws(() => comparisonOptions('2026-10-21', 2026), /earlier/);
  assert.throws(() => comparisonOptions('2026-10-21', null, 'bad'), /mode/);
  assert.equal(comparisonOptions('2026-10-21').previousEnd, '2025-10-31');
  assert.equal(comparisonOptions('2026-10-21', null, 'matched').previousEnd, '2025-10-21');
  assert.equal(comparisonOptions('2024-02-29', null, 'matched').previousEnd, '2023-02-28');
});
test('handles missing days, cutoff days, totals, independent daily averages and bill values', () => {
  const report = buildComparison([
    { date: '2026-10-01', channel: 'shop', sales: 200, bills: 4 },
    { date: '2026-10-02', channel: 'zomato', sales: 100, bills: 1 },
    { date: '2025-10-01', channel: 'shop', sales: 150, bills: 3 },
    { date: '2025-10-31', channel: 'shop', sales: 160, bills: 2 }
  ], comparisonOptions('2026-10-02'));
  assert.equal(report.rows.length, 31);
  assert.equal(report.rows[0].difference.sales.shop, 50);
  assert.equal(report.rows[30].current.sales.total, 0);
  assert.equal(report.rows[30].difference.sales.total, -160);
  assert.equal(report.totals.current.sales.total, 300);
  assert.equal(report.totals.difference.sales.total, -10);
  assert.equal(report.averageDaily.current.sales.total, 150);
  assert.equal(report.averageDaily.previous.sales.total, 10);
  assert.equal(report.averageDaily.difference.sales.total, 140);
  assert.equal(report.averageBillValue.current.total, 60);
  assert.equal(report.averageBillValue.previous.total, 62);
  assert.equal(report.averageBillValue.difference.total, -2);
  assert.equal(report.averageBillValue.current.resto, 0);
  const matched = buildComparison([{ date: '2025-10-31', channel: 'shop', sales: 160, bills: 2 }], comparisonOptions('2026-10-02', null, 'matched'));
  assert.equal(matched.totals.previous.sales.total, 0);
});
test('leap day has no invented prior-year date', () => {
  const report = buildComparison([], comparisonOptions('2024-02-29', null, 'matched'));
  assert.equal(report.rows.length, 29);
  assert.equal(report.rows[28].previousDate, null);
  assert.equal(report.rows[28].previous.sales.total, 0);
});
test('Excel keeps all 35 columns, correct periods, and summary values after serialization', async () => {
  const report = { ...buildComparison([{ date: '2026-10-01', channel: 'shop', sales: 200, bills: 4 }], comparisonOptions('2026-10-02')), locationName: 'Test Outlet' };
  const workbook = await generateDailyComparisonExcel(report);
  const ExcelJS = require('exceljs');
  const copy = new ExcelJS.Workbook();
  await copy.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = copy.worksheets[0];
  assert.equal(sheet.columnCount, 35);
  assert.equal(sheet.getCell('A3').value, 'October 2026');
  assert.equal(sheet.getCell('M3').value, 'October 2025');
  assert.equal(sheet.getCell('C5').value, 200);
  assert.equal(sheet.getCell('H5').value, 4);
  assert.equal(sheet.getCell('I5').value, 0); // Resto bills
  assert.equal(sheet.getCell('Z5').value, 200);
  assert.equal(sheet.getCell('G36').value, 200); // total sales summary
  assert.equal(sheet.getCell('G37').value, 100); // average per day
  assert.equal(sheet.getCell('G38').value, 50); // bill value
});
