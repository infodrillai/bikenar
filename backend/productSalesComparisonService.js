const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { sql } = require('./db');
const ExcelJS = require('exceljs');
const { comparisonOptions } = require('./dailySalesComparisonService');
const { consolidateStockRows } = require('./productReportMapping');
const metrics = ['Total', 'Ala Carte Sale', 'Swiggy Sale', 'Zomato Sale'];
const normalized = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const round = value => Math.round((value + Number.EPSILON) * 1e6) / 1e6;
const zero = () => [0, 0, 0, 0];
const monthDays = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dateAt = (year, month, day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const nextDay = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const labelDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' });
function buildProductComparison(products, sales, options, view = 'consolidated', group = 'all', search = '') {
  if (!['separate', 'consolidated'].includes(view)) throw new Error('Invalid product view.');
  const sources = products.map(p => ({ productId: p.ProductID, rawProductName: p.ProductName, productName: p.ProductName,
    group: (p.Group || 'Other').trim().replace(/_1$/, ''), subGroup: (p.SubGroup || 'General').trim(), unit: p.Unit || 'NOS' }));
  const identities = view === 'consolidated' ? consolidateStockRows(sources) : sources.map(row => ({ ...row,
    sourceProducts: [{ productId: row.productId, productName: row.rawProductName, conversionQty: 1 }], mappingStatus: 'separate' }));
  const availableGroups = [...new Set(identities.map(row => row.group))].sort();
  const aliases = new Map();
  const rows = identities.filter(row => (!group || group === 'all' || normalized(row.group) === normalized(group)) &&
    (!search || [row.productName, row.group, row.subGroup, ...row.sourceProducts.flatMap(p => [p.productName, p.productId])].some(v => normalized(v).includes(normalized(search)))))
    .map(row => {
      const result = { productId: row.productId, group: row.group, subGroup: row.subGroup, productName: row.productName, unit: row.unit,
        mappingStatus: row.mappingStatus, sourceProducts: row.sourceProducts, buckets: { current: zero(), previous: zero(), difference: zero() } };
      for (const source of row.sourceProducts) aliases.set(String(source.productId), { row: result, factor: source.conversionQty });
      return result;
    });
  const dates = [];
  for (const sale of sales) {
    const date = String(sale.date).slice(0, 10);
    const period = date >= options.currentStart && date <= options.currentEnd ? 'current' : date >= options.previousStart && date <= options.previousEnd ? 'previous' : null;
    if (!period) continue;
    if (period === 'current') dates.push(date);
    const match = aliases.get(String(sale.ProductID));
    if (!match || !['alaCarte', 'swiggy', 'zomato'].includes(sale.channel)) continue;
    const quantity = (Number(sale.quantity) || 0) * match.factor;
    const channelIndex = { alaCarte: 1, swiggy: 2, zomato: 3 }[sale.channel];
    const daily = match.row.buckets[date] ||= zero();
    daily[0] += quantity;
    daily[channelIndex] += quantity;
    match.row.buckets[period][0] += quantity;
    match.row.buckets[period][channelIndex] += quantity;
  }
  for (const row of rows) {
    row.buckets.difference = row.buckets.current.map((value, i) => value - row.buckets.previous[i]);
    for (const key of Object.keys(row.buckets)) row.buckets[key] = row.buckets[key].map(round);
  }
  rows.sort((a, b) => a.group.localeCompare(b.group) || a.subGroup.localeCompare(b.subGroup) || a.productName.localeCompare(b.productName));
  const monthLabel = year => new Date(Date.UTC(year, options.month - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const columnGroups = [
    { key: 'difference', label: 'Difference', type: 'difference' },
    { key: 'current', label: monthLabel(options.year), type: 'current' },
    { key: 'previous', label: monthLabel(options.priorYear), type: 'previous' }
  ];
  for (let day = Math.max(monthDays(options.year, options.month), monthDays(options.priorYear, options.month)); day >= 1; day--) {
    for (const [year, type, days] of [[options.year, 'current', monthDays(options.year, options.month)], [options.priorYear, 'previous', monthDays(options.priorYear, options.month)]]) {
      if (day <= days) { const date = dateAt(year, options.month, day); columnGroups.push({ key: date, label: labelDate(date), type }); }
    }
  }
  return { ...options, view, group, search, metrics, columnGroups, rows, totalItems: rows.length, availableGroups,
    currentDataThrough: dates.sort().at(-1) || null, mappedItems: rows.filter(row => row.mappingStatus === 'mapped').length,
    unresolvedItems: rows.filter(row => ['unmapped', 'conflict'].includes(row.mappingStatus)).length };
}
async function getProductSalesComparison(pool, locationId, date, mode = 'full', view = 'consolidated', group = 'all', search = '') {
  const options = comparisonOptions(date, null, mode);
  const all = locationId === 'all';
  const id = all ? null : reportOutletIds(locationId || 15);
  const products = await pool.request().query(`SELECT p.ProductID,p.ProductName,ISNULL(pg.ProductGroupName,'Other') [Group],ISNULL(sg.SubGroupName,'General') SubGroup,
    CASE WHEN UPPER(u.UnitName) IN ('KG','KGS') THEN 'KG' WHEN UPPER(u.UnitName) IN ('PCS','PAC','NOS') THEN 'NOS' ELSE ISNULL(u.UnitName,'NOS') END Unit
    FROM ProductMaster p LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID
    LEFT JOIN SubGroupMaster sg ON p.SubGroupID=sg.SubGroupID LEFT JOIN UnitMaster u ON p.UnitID=u.UnitID`);
  const req = pool.request().input('currentStart', sql.Date, options.currentStart).input('currentEnd', sql.Date, nextDay(options.currentEnd))
    .input('previousStart', sql.Date, options.previousStart).input('previousEnd', sql.Date, nextDay(options.previousEnd));
  if (!all) bindOutlets(req, 'locationId', id);
  const channelCase = `CASE WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'swiggy' WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'zomato' ELSE 'alaCarte' END`;
  const sales = await req.query(`SELECT d.ProductID,CONVERT(char(10),h.VoucherDate,23) [date],${channelCase} channel,SUM(d.Quantity) quantity
    FROM SaleHeader h JOIN SaleDetail d ON h.SerialNumber=d.SerialNumber
    WHERE ((h.VoucherDate>=@currentStart AND h.VoucherDate<@currentEnd) OR (h.VoucherDate>=@previousStart AND h.VoucherDate<@previousEnd))
      ${all ? '' : `AND ${outletCondition('h.LocationID', 'locationId', id)}`}
    GROUP BY d.ProductID,CONVERT(char(10),h.VoucherDate,23),${channelCase}`);
  const locationName = await outletName(pool, id);
  return { ...buildProductComparison(products.recordset || [], sales.recordset || [], options, view, group, search), locationId: all ? 'all' : String(id), locationName };
}
async function generateProductComparisonExcel(report) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Product Sales Qty YoY', { views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }] });
  const count = 4 + report.columnGroups.length * 4;
  ws.columns = [{ width: 18 }, { width: 24 }, { width: 38 }, { width: 10 }, ...Array.from({ length: count - 4 }, () => ({ width: 16 }))];
  ws.mergeCells(1,1,1,count); ws.getCell('A1').value = `${report.locationName} — PRODUCT SALES QUANTITY YOY (${report.view})`;
  ws.mergeCells(2,1,2,count); ws.getCell('A2').value = `${report.currentStart} to ${report.currentEnd} vs ${report.previousStart} to ${report.previousEnd}. Quantities in each row's unit. Latest current-period sale: ${report.currentDataThrough || 'none'}.`;
  ['Group', 'Sub Group', 'Product Name', 'Unit'].forEach((value,i) => { ws.mergeCells(3,i+1,4,i+1); ws.getCell(3,i+1).value=value; });
  report.columnGroups.forEach((group,i) => {
    const col = 5+i*4; ws.mergeCells(3,col,3,col+3); ws.getCell(3,col).value=group.label;
    report.metrics.forEach((metric,j) => { ws.getCell(4,col+j).value=metric; });
  });
  report.rows.forEach(row => ws.addRow([row.group,row.subGroup,row.productName,row.unit,...report.columnGroups.flatMap(group => row.buckets[group.key] || zero())]));
  ws.eachRow((row, index) => {
    row.height = index <= 4 ? 26 : 20;
    row.eachCell({ includeEmpty: true }, (cell,col) => {
      cell.font = { name: 'Calibri', size: 10, bold: index <= 4 || col>=5 && (col-5)%4===0 };
      cell.border = { right: { style:'thin',color:{argb:'FFD9D9D9'} },bottom:{style:'thin',color:{argb:'FFD9D9D9'}} };
      cell.alignment={ horizontal:col<=4?'left':'right',vertical:'middle',wrapText:index===4 };
      if (typeof cell.value === 'number') cell.numFmt='#,##0.00;[Red](#,##0.00);"-"';
      if (index === 3 || index === 4) {
        const group=col<=4?null:report.columnGroups[Math.floor((col-5)/4)];
        const fill=!group?'FFEFEFEF':group.type==='difference'?'FFFCE4D6':group.type==='current'?'FFDCE6F1':'FFE2EFDA';
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:fill}};
      }
      if (index>4 && col>=5 && col<=8 && Number(cell.value)<0) cell.font.color={argb:'FFB91C1C'};
    });
  });
  ws.autoFilter={from:{row:4,column:1},to:{row:4,column:count}};
  return wb;
}
module.exports={ getProductSalesComparison,generateProductComparisonExcel,buildProductComparison };
