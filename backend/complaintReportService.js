const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { getPool, sql } = require('./db');
const ExcelJS = require('exceljs');

const STANDARD_CATEGORIES = [
  'Missing',
  'Quality Issue',
  'Wrong Items Delivered',
  'Poor Packing',
  'Order Delay',
  'Expire',
  'Item Out Of Stock',
  'Insufficient Qty'
];

/**
 * Fetch complaint breakdown for MTD period and Single Day
 */
async function getComplaintSummaryData(pool, locationId, singleDate, mtdStart, mtdEnd, month) {
  const locId = locationId && locationId !== 'all' ? reportOutletIds(locationId) : null;

  // Derive target month
  let targetMonth = month;
  if (!targetMonth) {
    if (singleDate) {
      targetMonth = singleDate.substring(0, 7);
    } else if (mtdStart) {
      targetMonth = mtdStart.substring(0, 7);
    } else {
      targetMonth = '2026-10';
    }
  }

  const [tYear, tMonthNum] = targetMonth.split('-').map(Number);
  const lastDay = new Date(tYear, tMonthNum, 0).getDate();
  const targetMtdStart = mtdStart || `${targetMonth}-01`;
  const targetMtdEnd = mtdEnd || `${targetMonth}-${String(lastDay).padStart(2, '0')}`;

  // If singleDate does not match target month, adjust to target month
  let targetSingleDate = singleDate;
  if (!targetSingleDate || !targetSingleDate.startsWith(targetMonth)) {
    targetSingleDate = `${targetMonth}-21`;
  }

  // Format month label like "October-2026"
  const mtdMonthObj = new Date(`${targetMtdStart}T00:00:00`);
  const monthName = mtdMonthObj.toLocaleString('en-US', { month: 'long' });
  const yearName = mtdMonthObj.getFullYear();
  const mtdLabel = `${monthName}-${yearName}`;

  // Format single date label like "21-October-2026"
  const singleDateObj = new Date(`${targetSingleDate}T00:00:00`);
  const dayNum = singleDateObj.getDate();
  const singleDateLabel = `${dayNum}-${monthName}-${yearName}`;

  // Query MTD complaints
  let locFilter = '';
  const mtdReq = pool.request()
    .input('start', sql.Date, targetMtdStart)
    .input('end', sql.Date, targetMtdEnd);
  
  if (locId) {
    bindOutlets(mtdReq, 'locId', locId);
    locFilter = `AND ${outletCondition('LocationID', 'locId', locId)}`;
  }

  const mtdRes = await mtdReq.query(`
    SELECT 
      Aggregator,
      ComplaintCategory,
      SUM(ComplaintCount) as totalCount
    FROM AggregatorComplaints
    WHERE ComplaintDate >= @start AND ComplaintDate <= @end
      ${locFilter}
    GROUP BY Aggregator, ComplaintCategory
  `);

  // Query Single Day complaints
  const dayReq = pool.request()
    .input('singleDay', sql.Date, targetSingleDate);
  if (locId) {
    bindOutlets(dayReq, 'locId', locId);
  }

  const dayRes = await dayReq.query(`
    SELECT 
      Aggregator,
      ComplaintCategory,
      SUM(ComplaintCount) as totalCount
    FROM AggregatorComplaints
    WHERE ComplaintDate = @singleDay
      ${locFilter}
    GROUP BY Aggregator, ComplaintCategory
  `);

  // Build lookup maps: key = `${aggregator}_${category}`
  const mtdMap = {};
  (mtdRes.recordset || []).forEach(r => {
    const key = `${r.Aggregator.toLowerCase()}_${r.ComplaintCategory.toLowerCase()}`;
    mtdMap[key] = (mtdMap[key] || 0) + Number(r.totalCount);
  });

  const dayMap = {};
  (dayRes.recordset || []).forEach(r => {
    const key = `${r.Aggregator.toLowerCase()}_${r.ComplaintCategory.toLowerCase()}`;
    dayMap[key] = (dayMap[key] || 0) + Number(r.totalCount);
  });

  function getCount(agg, cat, map) {
    const key = `${agg.toLowerCase()}_${cat.toLowerCase()}`;
    return map[key] || 0;
  }

  // 1. Zomato Table
  const zomatoRows = STANDARD_CATEGORIES.map(cat => {
    const mtdCount = getCount('Zomato', cat, mtdMap);
    const dayCount = getCount('Zomato', cat, dayMap);
    return {
      category: cat,
      mtd: mtdCount,
      day: dayCount
    };
  });
  const zomatoTotalMtd = zomatoRows.reduce((a, b) => a + b.mtd, 0);
  const zomatoTotalDay = zomatoRows.reduce((a, b) => a + b.day, 0);

  // 2. Swiggy Table
  const swiggyRows = STANDARD_CATEGORIES.map(cat => {
    const mtdCount = getCount('Swiggy', cat, mtdMap);
    const dayCount = getCount('Swiggy', cat, dayMap);
    return {
      category: cat,
      mtd: mtdCount,
      day: dayCount
    };
  });
  const swiggyTotalMtd = swiggyRows.reduce((a, b) => a + b.mtd, 0);
  const swiggyTotalDay = swiggyRows.reduce((a, b) => a + b.day, 0);

  // 3. Total Summary Table (Zomato + Swiggy)
  const totalSummaryRows = STANDARD_CATEGORIES.map(cat => {
    const zRow = zomatoRows.find(r => r.category === cat) || { mtd: 0, day: 0 };
    const sRow = swiggyRows.find(r => r.category === cat) || { mtd: 0, day: 0 };
    return {
      category: cat,
      mtd: zRow.mtd + sRow.mtd,
      day: zRow.day + sRow.day
    };
  });
  const grandTotalMtd = zomatoTotalMtd + swiggyTotalMtd;
  const grandTotalDay = zomatoTotalDay + swiggyTotalDay;

  // Location details
  const locationName = await outletName(pool, locId, 'All Outlets');

  // Available Months in database
  const monthsRequest = pool.request();
  if (locId) bindOutlets(monthsRequest, 'locId', locId);
  const monthsRes = await monthsRequest.query(`
    SELECT DISTINCT FORMAT(ComplaintDate, 'yyyy-MM') as MonthKey
    FROM AggregatorComplaints
    ${locId ? `WHERE ${outletCondition('LocationID', 'locId', locId)}` : ''}
    ORDER BY MonthKey DESC
  `);
  const availableMonths = (monthsRes.recordset || []).map(r => r.MonthKey);

  return {
    locationId: locId ? String(locId) : 'all',
    locationName,
    currentMonth: targetMonth,
    availableMonths,
    mtdLabel,
    singleDateLabel,
    targetMtdStart,
    targetMtdEnd,
    targetSingleDate,
    zomato: {
      rows: zomatoRows,
      totalMtd: zomatoTotalMtd,
      totalDay: zomatoTotalDay
    },
    swiggy: {
      rows: swiggyRows,
      totalMtd: swiggyTotalMtd,
      totalDay: swiggyTotalDay
    },
    totalSummary: {
      title: `Total Complaint Summary ${monthName.substring(0, 3)} ${yearName}`,
      rows: totalSummaryRows,
      totalMtd: grandTotalMtd,
      totalDay: grandTotalDay
    },
    generatedAt: new Date().toISOString()
  };
}

/**
 * Export Complaint Summary to Excel
 */
async function generateComplaintExcelWorkbook(reportData) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bikaner Elite Audit Analytics';
  wb.created = new Date();

  const ws = wb.addWorksheet('Complaint Summary', {
    views: [{ showGridLines: true }]
  });

  // Base styling palette
  const grayHeaderFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' } // soft light gray as in screenshot 1
  };
  const pinkHeaderFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD4A5B8' } // mauve pink as in screenshot 2
  };
  const totalFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF5F5F5' }
  };
  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    bottom: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    left: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    right: { style: 'thin', color: { argb: 'FFD0D0D0' } }
  };

  ws.columns = [
    { width: 28 }, // Col A: Group
    { width: 20 }, // Col B: MTD
    { width: 20 }, // Col C: Single Date
    { width: 6 },  // Col D: gap
    { width: 28 }, // Col E: Total Summary Group
    { width: 20 }, // Col F: Total MTD
    { width: 20 }  // Col G: Total Single Day
  ];

  // Title Block
  ws.mergeCells('A1:G1');
  const tCell = ws.getCell('A1');
  tCell.value = `BIKANER ELITE — AGGREGATOR CUSTOMER COMPLAINT AUDIT`;
  tCell.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FF1E293B' } };
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 30;

  ws.mergeCells('A2:G2');
  const subCell = ws.getCell('A2');
  subCell.value = `Outlet: ${reportData.locationName} | MTD Period: ${reportData.mtdLabel} | Audit Date: ${reportData.singleDateLabel}`;
  subCell.font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: 'FF64748B' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 20;

  // Helper to render a complaint table
  function renderTable(startRow, title1, title2, col1Title, rows, totalMtd, totalDay, headerBg = grayHeaderFill) {
    // Row 1: Date / Month Headers
    const r1 = ws.getRow(startRow);
    r1.height = 22;
    ws.getCell(`A${startRow}`).value = 'Date/ Month';
    ws.getCell(`B${startRow}`).value = reportData.mtdLabel;
    ws.getCell(`C${startRow}`).value = reportData.singleDateLabel;

    ['A', 'B', 'C'].forEach(c => {
      const cell = ws.getCell(`${c}${startRow}`);
      cell.fill = headerBg;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: c === 'A' ? 'left' : 'right', vertical: 'middle' };
      cell.border = borderThin;
    });

    // Row 2: Sub-headers ("Group", Channel Complaint, Channel Complaint)
    const r2Row = startRow + 1;
    const r2 = ws.getRow(r2Row);
    r2.height = 20;
    ws.getCell(`A${r2Row}`).value = 'Group';
    ws.getCell(`B${r2Row}`).value = title1;
    ws.getCell(`C${r2Row}`).value = title2;

    ['A', 'B', 'C'].forEach(c => {
      const cell = ws.getCell(`${c}${r2Row}`);
      cell.fill = headerBg;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: c === 'A' ? 'left' : 'right', vertical: 'middle' };
      cell.border = borderThin;
    });

    // Data rows
    let curRow = r2Row + 1;
    rows.forEach(r => {
      const rowObj = ws.getRow(curRow);
      rowObj.height = 19;
      ws.getCell(`A${curRow}`).value = r.category;
      ws.getCell(`B${curRow}`).value = Number(r.mtd);
      ws.getCell(`C${curRow}`).value = Number(r.day);

      ['A', 'B', 'C'].forEach(c => {
        const cell = ws.getCell(`${c}${curRow}`);
        cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: c === 'A' ? 'left' : 'right', vertical: 'middle' };
        cell.border = borderThin;
        if (c !== 'A') {
          cell.numFmt = '0.00';
        }
      });
      curRow++;
    });

    // Total row
    const totRow = ws.getRow(curRow);
    totRow.height = 22;
    ws.getCell(`A${curRow}`).value = 'Total';
    ws.getCell(`B${curRow}`).value = Number(totalMtd);
    ws.getCell(`C${curRow}`).value = Number(totalDay);

    ['A', 'B', 'C'].forEach(c => {
      const cell = ws.getCell(`${c}${curRow}`);
      cell.fill = totalFill;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: c === 'A' ? 'left' : 'right', vertical: 'middle' };
      cell.border = borderThin;
      if (c !== 'A') {
        cell.numFmt = '0.00';
      }
    });

    return curRow + 2; // return next starting row
  }

  // 1. Zomato Complaint Table (starts at row 4)
  const afterZomato = renderTable(
    4,
    'Zomato Complaint',
    'Zomato Complaint',
    'Group',
    reportData.zomato.rows,
    reportData.zomato.totalMtd,
    reportData.zomato.totalDay,
    grayHeaderFill
  );

  // 2. Swiggy Complaint Table (starts after Zomato)
  renderTable(
    afterZomato,
    'Swiggy Complaint',
    'Swiggy Complaint',
    'Group',
    reportData.swiggy.rows,
    reportData.swiggy.totalMtd,
    reportData.swiggy.totalDay,
    grayHeaderFill
  );

  // 3. Total Complaint Summary Table (rendered side-by-side in Columns E, F, G)
  const pinkStartRow = 4;
  // Merged Header Row for Pink Table
  ws.mergeCells(`E${pinkStartRow}:G${pinkStartRow}`);
  const pHeaderCell = ws.getCell(`E${pinkStartRow}`);
  pHeaderCell.value = reportData.totalSummary.title;
  pHeaderCell.fill = pinkHeaderFill;
  pHeaderCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
  pHeaderCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ['E', 'F', 'G'].forEach(c => { ws.getCell(`${c}${pinkStartRow}`).border = borderThin; });
  ws.getRow(pinkStartRow).height = 22;

  // Subheader Row: Group | Total Complaint | Total Complaint
  const pSubRow = pinkStartRow + 1;
  ws.getCell(`E${pSubRow}`).value = 'Group';
  ws.getCell(`F${pSubRow}`).value = 'Total Complaint';
  ws.getCell(`G${pSubRow}`).value = 'Total Complaint';
  ['E', 'F', 'G'].forEach(c => {
    const cell = ws.getCell(`${c}${pSubRow}`);
    cell.fill = pinkHeaderFill;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: c === 'E' ? 'left' : 'right', vertical: 'middle' };
    cell.border = borderThin;
  });
  ws.getRow(pSubRow).height = 20;

  // Data rows for Total Summary
  let curPRow = pSubRow + 1;
  reportData.totalSummary.rows.forEach(r => {
    ws.getRow(curPRow).height = 19;
    ws.getCell(`E${curPRow}`).value = r.category;
    ws.getCell(`F${curPRow}`).value = Number(r.mtd);
    ws.getCell(`G${curPRow}`).value = Number(r.day);

    ['E', 'F', 'G'].forEach(c => {
      const cell = ws.getCell(`${c}${curPRow}`);
      cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: c === 'E' ? 'left' : 'right', vertical: 'middle' };
      cell.border = borderThin;
      if (c !== 'E') {
        cell.numFmt = '0.00';
      }
    });
    curPRow++;
  });

  // Total Row for Total Summary
  ws.getRow(curPRow).height = 22;
  ws.getCell(`E${curPRow}`).value = 'Total';
  ws.getCell(`F${curPRow}`).value = Number(reportData.totalSummary.totalMtd);
  ws.getCell(`G${curPRow}`).value = Number(reportData.totalSummary.totalDay);

  ['E', 'F', 'G'].forEach(c => {
    const cell = ws.getCell(`${c}${curPRow}`);
    cell.fill = totalFill;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: c === 'E' ? 'left' : 'right', vertical: 'middle' };
    cell.border = borderThin;
    if (c !== 'E') {
      cell.numFmt = '0.00';
    }
  });

  return wb;
}

module.exports = {
  getComplaintSummaryData,
  generateComplaintExcelWorkbook,
  STANDARD_CATEGORIES
};
