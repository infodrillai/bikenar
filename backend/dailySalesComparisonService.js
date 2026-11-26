const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { sql } = require('./db');
const ExcelJS = require('exceljs');
const channels = ['shop', 'resto', 'swiggy', 'zomato', 'total'];
const channelLabels = ['Shop', 'Resto', 'Swiggy', 'Zomato', 'Total'];
const empty = () => ({ sales: Object.fromEntries(channels.map(c => [c, 0])), bills: Object.fromEntries(channels.map(c => [c, 0])) });
const monthDays = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dateAt = (year, month, day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const nextDay = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
function comparisonOptions(date, previousYear, mode) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Select a valid report date.');
  const [year, month, day] = date.split('-').map(Number);
  const priorYear = previousYear == null || previousYear === '' ? year - 1 : Number(previousYear);
  if (!Number.isInteger(priorYear) || priorYear < 1900 || priorYear >= year) throw new Error('Comparison year must be earlier than the report year.');
  if (mode && !['full', 'matched'].includes(mode)) throw new Error('Invalid comparison mode.');
  const previousDays = mode === 'matched' ? Math.min(day, monthDays(priorYear, month)) : monthDays(priorYear, month);
  return { year, month, day, priorYear, previousDays, mode: mode || 'full', currentStart: dateAt(year, month, 1), currentEnd: date, previousStart: dateAt(priorYear, month, 1), previousEnd: dateAt(priorYear, month, previousDays) };
}
function buildComparison(records, options) {
  const daily = new Map();
  for (const record of records) {
    if (!channels.slice(0, 4).includes(record.channel)) continue;
    const date = String(record.date).slice(0, 10);
    if (!daily.has(date)) daily.set(date, empty());
    const values = daily.get(date);
    values.sales[record.channel] += Number(record.sales) || 0;
    values.bills[record.channel] += Number(record.bills) || 0;
    values.sales.total += Number(record.sales) || 0;
    values.bills.total += Number(record.bills) || 0;
  }
  const totals = { current: empty(), previous: empty(), difference: empty() };
  const rows = [];
  for (let day = 1; day <= Math.max(monthDays(options.year, options.month), monthDays(options.priorYear, options.month)); day++) {
    const currentDate = day <= monthDays(options.year, options.month) ? dateAt(options.year, options.month, day) : null;
    const previousDate = day <= monthDays(options.priorYear, options.month) ? dateAt(options.priorYear, options.month, day) : null;
    const current = day <= options.day ? daily.get(currentDate) || empty() : empty();
    const previous = day <= options.previousDays ? daily.get(previousDate) || empty() : empty();
    const difference = empty();
    for (const kind of ['sales', 'bills']) for (const channel of channels) {
      difference[kind][channel] = current[kind][channel] - previous[kind][channel];
      totals.current[kind][channel] += current[kind][channel];
      totals.previous[kind][channel] += previous[kind][channel];
      totals.difference[kind][channel] += difference[kind][channel];
    }
    rows.push({ day, currentDate, previousDate, current, previous, difference, includedCurrent: day <= options.day, includedPrevious: day <= options.previousDays, recordedCurrent: daily.has(currentDate), recordedPrevious: daily.has(previousDate) });
  }
  const averageDaily = { current: empty(), previous: empty(), difference: empty() };
  const averageBillValue = { current: {}, previous: {}, difference: {} };
  for (const channel of channels) {
    for (const kind of ['sales', 'bills']) {
      averageDaily.current[kind][channel] = totals.current[kind][channel] / options.day;
      averageDaily.previous[kind][channel] = totals.previous[kind][channel] / options.previousDays;
      averageDaily.difference[kind][channel] = averageDaily.current[kind][channel] - averageDaily.previous[kind][channel];
    }
    for (const period of ['current', 'previous']) averageBillValue[period][channel] = totals[period].bills[channel] ? totals[period].sales[channel] / totals[period].bills[channel] : 0;
    averageBillValue.difference[channel] = averageBillValue.current[channel] - averageBillValue.previous[channel];
  }
  const label = year => new Date(Date.UTC(year, options.month - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const currentDataDates = [...daily.keys()].filter(date => date >= options.currentStart && date <= options.currentEnd).sort();
  return { ...options, currentDataThrough: currentDataDates.at(-1) || null, currentRecordedDays: currentDataDates.length, currentLabel: label(options.year), previousLabel: label(options.priorYear), rows, totals, averageDaily, averageBillValue };
}
async function getDailySalesComparison(pool, locationId, date, previousYear, mode) {
  const options = comparisonOptions(date, previousYear, mode);
  const allLocations = locationId === 'all';
  const id = allLocations ? null : reportOutletIds(locationId || 15);
  const request = pool.request().input('currentStart', sql.Date, options.currentStart).input('currentEnd', sql.Date, nextDay(options.currentEnd))
    .input('previousStart', sql.Date, options.previousStart).input('previousEnd', sql.Date, nextDay(options.previousEnd));
  if (!allLocations) bindOutlets(request, 'locationId', id);
  const channelCase = `CASE WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'swiggy' WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'zomato' WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'resto' WHEN LOWER(h.VchIDPrefix) LIKE '%on' THEN 'online_other' ELSE 'shop' END`;
  const result = await request.query(`SELECT CONVERT(char(10), h.VoucherDate, 23) AS [date], ${channelCase} AS channel,
    SUM(d.FinalSaleAmount) AS sales, COUNT(DISTINCT h.SerialNumber) AS bills
    FROM SaleHeader h JOIN SaleDetail d ON h.SerialNumber = d.SerialNumber
    WHERE ((h.VoucherDate >= @currentStart AND h.VoucherDate < @currentEnd) OR (h.VoucherDate >= @previousStart AND h.VoucherDate < @previousEnd))
      ${allLocations ? '' : `AND ${outletCondition('h.LocationID', 'locationId', id)}`}
    GROUP BY CONVERT(char(10), h.VoucherDate, 23), ${channelCase}`);
  const locationName = await outletName(pool, id);
  return { ...buildComparison(result.recordset || [], options), locationId: allLocations ? 'all' : String(id), locationName };
}
const dateLabel = date => date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
const weekday = date => date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : '—';
async function generateDailyComparisonExcel(report) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Daily Sales YoY', { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
  sheet.columns = Array.from({ length: 35 }, (_, i) => ({ width: [0, 12, 24].includes(i) ? 19 : [1, 13].includes(i) ? 8 : 16 }));
  sheet.mergeCells(1, 1, 1, 35);
  sheet.getCell('A1').value = `${report.locationName} — DAILY SALES & BILLS YOY`;
  sheet.mergeCells(2, 1, 2, 35);
  sheet.getCell('A2').value = `Current: ${report.currentStart} to ${report.currentEnd} (${report.day} days) | Previous: ${report.previousStart} to ${report.previousEnd} (${report.previousDays} days). Difference = current − previous. Latest recorded current-period sale: ${report.currentDataThrough || 'none'}.`;
  sheet.mergeCells('A3:L3'); sheet.getCell('A3').value = report.currentLabel;
  sheet.mergeCells('M3:X3'); sheet.getCell('M3').value = report.previousLabel;
  sheet.mergeCells('Y3:AI3'); sheet.getCell('Y3').value = 'Difference (current − previous)';
  const headers = ['Date', 'Day', ...channelLabels.map(c => `${c} Sale`), ...channelLabels.map(c => `${c} Bills`)];
  sheet.getRow(4).values = [...headers, ...headers, 'Day', ...channelLabels.map(c => `${c} Sale Δ`), ...channelLabels.map(c => `${c} Bills Δ`)];
  const values = item => [...channels.map(c => item.sales[c]), ...channels.map(c => item.bills[c])];
  report.rows.forEach(row => sheet.addRow([dateLabel(row.currentDate), weekday(row.currentDate), ...values(row.current), dateLabel(row.previousDate), weekday(row.previousDate), ...values(row.previous), row.day, ...values(row.difference)]));
  for (const [label, data] of [['Total', report.totals], ['Average per day', report.averageDaily]]) sheet.addRow([label, '', ...values(data.current), label, '', ...values(data.previous), label, ...values(data.difference)]);
  const apc = p => [...channels.map(c => report.averageBillValue[p][c]), ...Array(5).fill(null)];
  sheet.addRow(['Average bill value', '', ...apc('current'), 'Average bill value', '', ...apc('previous'), 'Average bill value Δ', ...apc('difference')]);
  sheet.eachRow((row, n) => {
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      cell.font = { name: 'Calibri', size: 11, bold: n <= 4 || n > report.rows.length + 4 };
      cell.border = { right: { style: 'thin', color: { argb: 'FFD9D9D9' } }, bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } } };
      cell.alignment = { horizontal: typeof cell.value === 'number' ? 'right' : 'left', vertical: 'middle' };
      if (typeof cell.value === 'number') { cell.numFmt = '#,##0.00;[Red](#,##0.00);"-"'; if (c >= 25 && cell.value < 0) cell.font.color = { argb: 'FFB91C1C' }; }
      if (n === 3 || n === 4) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c <= 12 ? 'FFDCE6F1' : c <= 24 ? 'FFE2EFDA' : 'FFFCE4D6' } };
      if (n > report.rows.length + 4) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F3F4' } };
    });
    row.height = n <= 4 ? 30 : 22;
  });
  sheet.getRow(4).alignment = { wrapText: true };
  sheet.getRow(4).height = 36;
  sheet.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return workbook;
}
module.exports = { getDailySalesComparison, generateDailyComparisonExcel, comparisonOptions, buildComparison, channels };
