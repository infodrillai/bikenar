const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { getPool, sql } = require('./db');
const ExcelJS = require('exceljs');
const { consolidateStockRows } = require('./productReportMapping');

/**
 * Fetch Stock Variance & Reconciliation Report
 */
async function getStockVarianceReport(pool, locationId, month, startDate, endDate, groupFilter, search, view = 'consolidated', dateMode = 'asOf') {
  const locId = reportOutletIds(locationId && locationId !== 'all' ? locationId : 15);

  // Determine period dates
  let targetMonth = month || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).substring(0, 7);
  let targetStart = startDate;
  let targetEnd = endDate;

  if (!targetStart || !targetEnd) {
    const [y, m] = targetMonth.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    targetStart = `${targetMonth}-01`;
    targetEnd = `${targetMonth}-${String(lastDay).padStart(2, '0')}`;
  }

  const isValidDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!isValidDate(targetStart) || !isValidDate(targetEnd) || targetStart > targetEnd) {
    throw new Error('Select a valid start and end date, with start on or before end.');
  }
  if (dateMode === 'day') targetStart = targetEnd;
  targetMonth = targetStart.substring(0, 7);

  const startStr = targetStart.includes(' ') ? targetStart : `${targetStart} 00:00:00`;
  const endStr = targetEnd.includes(' ') ? targetEnd : `${targetEnd} 23:59:59`;

  // Show the selected cutoff date explicitly in report and export headings.
  const cutoffLabel = new Date(`${targetEnd}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const colMonthLabel = `${dateMode === 'day' ? 'On' : 'As of'} ${cutoffLabel}`;

  const locationName = await outletName(pool, locId);

  const query = `
    WITH Sales AS (
      SELECT 
        d.ProductID,
        SUM(CASE WHEN LOWER(h.TPChannel) NOT LIKE '%zomato%' AND LOWER(h.TPChannel) NOT LIKE '%swiggy%' THEN d.Quantity ELSE 0 END) as AlaCarteSale,
        SUM(CASE WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN d.Quantity ELSE 0 END) as SwiggySale,
        SUM(CASE WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN d.Quantity ELSE 0 END) as ZomatoSale
      FROM SaleDetail d
      JOIN SaleHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
      GROUP BY d.ProductID
    ),
    Purchases AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as PurchaseQty
      FROM PurchaseDetail d
      JOIN PurchaseHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
      GROUP BY d.ProductID
    ),
    TransferIn AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as TransferInQty
      FROM StockTransferDetail d
      JOIN StockTransferHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.ToLocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
      GROUP BY d.ProductID
    ),
    TransferOut AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as TransferOutQty
      FROM StockTransferDetail d
      JOIN StockTransferHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.FromLocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
      GROUP BY d.ProductID
    ),
    Production AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as ProductionQty
      FROM StockJournalDetail d
      JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
        AND d.JournalType = 73
      GROUP BY d.ProductID
    ),
    Wastage AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as WastageQty
      FROM StockJournalDetail d
      JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
        AND d.JournalType = 238
      GROUP BY d.ProductID
    ),
    Consumption AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as ConsumptionQty
      FROM StockJournalDetail d
      JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
        AND d.JournalType = 237
      GROUP BY d.ProductID
    ),
    PurchaseReturns AS (
      SELECT 
        prd.ProductID,
        SUM(prd.Quantity) as ReturnQty
      FROM PurchaseReturnDetail prd
      JOIN PurchaseReturnHeader prh ON prd.SerialNumber = prh.SerialNumber
      WHERE ${outletCondition('prh.LocationID', 'locId', locId)} AND prh.VoucherDate >= @startStr AND prh.VoucherDate <= @endStr
      GROUP BY prd.ProductID
    ),
    PhysStock AS (
      SELECT 
        d.ProductID,
        SUM(d.Quantity) as PhysicalQty
      FROM PhysicalStockDetail d
      JOIN PhysicalStockHeader h ON d.SerialNumber = h.SerialNumber
      WHERE ${outletCondition('h.LocationID', 'locId', locId)} AND h.VoucherDate >= @startStr AND h.VoucherDate <= @endStr
      GROUP BY d.ProductID
    )
    SELECT 
      p.ProductID,
      CASE 
        WHEN pg.ProductGroupName = 'Bakery_1' THEN 'Bakery'
        ELSE ISNULL(pg.ProductGroupName, 'Other')
      END as [Group],
      ISNULL(sg.SubGroupName, 'General') as [SubGroup],
      p.ProductName,
      CASE 
        WHEN u.UnitName = 'Kgs' THEN 'KG'
        WHEN u.UnitName IN ('Pcs', 'Pac') THEN 'NOS'
        ELSE ISNULL(u.UnitName, 'NOS')
      END as Unit,
      ISNULL(pur.PurchaseQty, 0) as PurchaseQty,
      ISNULL(ti.TransferInQty, 0) as TransferInQty,
      ISNULL(prod.ProductionQty, 0) as ProductionQty,
      ISNULL(s.AlaCarteSale, 0) as AlaCarteSale,
      ISNULL(s.SwiggySale, 0) as SwiggySale,
      ISNULL(s.ZomatoSale, 0) as ZomatoSale,
      ISNULL(to_out.TransferOutQty, 0) as TransferOutQty,
      ISNULL(pr.ReturnQty, 0) as ReturnQty,
      ISNULL(w.WastageQty, 0) as WastageQty,
      ISNULL(c.ConsumptionQty, 0) as ConsumptionQty,
      ISNULL(ps.PhysicalQty, 0) as PhysicalQty
    FROM ProductMaster p
    LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID = pg.ProductGroupID
    LEFT JOIN SubGroupMaster sg ON p.SubGroupID = sg.SubGroupID
    LEFT JOIN UnitMaster u ON p.UnitID = u.UnitID
    LEFT JOIN Purchases pur ON p.ProductID = pur.ProductID
    LEFT JOIN TransferIn ti ON p.ProductID = ti.ProductID
    LEFT JOIN TransferOut to_out ON p.ProductID = to_out.ProductID
    LEFT JOIN Production prod ON p.ProductID = prod.ProductID
    LEFT JOIN Sales s ON p.ProductID = s.ProductID
    LEFT JOIN PurchaseReturns pr ON p.ProductID = pr.ProductID
    LEFT JOIN Wastage w ON p.ProductID = w.ProductID
    LEFT JOIN Consumption c ON p.ProductID = c.ProductID
    LEFT JOIN PhysStock ps ON p.ProductID = ps.ProductID
    WHERE 1=1
      AND (
        pur.PurchaseQty > 0 
        OR ti.TransferInQty > 0 
        OR prod.ProductionQty > 0 
        OR s.AlaCarteSale > 0 
        OR s.SwiggySale > 0 
        OR s.ZomatoSale > 0 
        OR w.WastageQty > 0 
        OR c.ConsumptionQty > 0 
        OR to_out.TransferOutQty <> 0
        OR pr.ReturnQty <> 0
        OR ps.PhysicalQty <> 0
        OR p.ProductName LIKE '%Honey Bliss%'
        OR p.ProductName LIKE '%Gujiya%'
        OR p.ProductName LIKE '%Bread%'
      )
    ORDER BY [Group], [SubGroup], p.ProductName;
  `;

  const req = pool.request()
    .input('startStr', sql.VarChar, startStr)
    .input('endStr', sql.VarChar, endStr);

  const res = await bindOutlets(req, 'locId', locId).query(query);

  // Compute calculated columns for each row
  const sourceRows = (res.recordset || []).map(r => {
    const openingQty = 0;
    const saleChallan = 0;
    const staffQty = 0;
    const productionQty = Number(r.ProductionQty) || 0;

    const purchaseQty = Number(r.PurchaseQty) || 0;
    const transferInQty = Number(r.TransferInQty) || 0;

    // Total Inflow
    const totalQty = openingQty + purchaseQty + transferInQty + productionQty;

    // Sales
    const alaCarteSale = Number(r.AlaCarteSale) || 0;
    const swiggySale = Number(r.SwiggySale) || 0;
    const zomatoSale = Number(r.ZomatoSale) || 0;
    const totalSale = alaCarteSale + swiggySale + zomatoSale;

    // Other Outflows
    const transferOutQty = Number(r.TransferOutQty) || 0;
    const returnQty = Number(r.ReturnQty) || 0;
    const wastageQty = Number(r.WastageQty) || 0;
    const consumptionQty = Number(r.ConsumptionQty) || 0;

    const totalConsumptionQty = totalSale + saleChallan + transferOutQty + returnQty + wastageQty + staffQty + consumptionQty;

    // Closing Qty (System Stock) = Inflow - Outflow
    const closingQty = Math.round((totalQty - totalConsumptionQty) * 100) / 100;

    const physicalQty = Number(r.PhysicalQty) || 0;

    const varianceQty = Math.round((physicalQty - closingQty) * 100) / 100;

    let varianceType = 'zero';
    if (varianceQty > 0) varianceType = 'surplus'; // green
    else if (varianceQty < 0) varianceType = 'shortage'; // red

    return {
      productId: r.ProductID,
      group: r.Group,
      subGroup: r.SubGroup,
      productName: r.ProductName.replace(/^[0-9]+-/, '').replace(/^x-/, ''), // clean name
      rawProductName: r.ProductName,
      unit: r.Unit,
      openingQty,
      purchaseQty,
      transferInQty,
      productionQty,
      totalQty,
      alaCarteSale,
      swiggySale,
      zomatoSale,
      totalSale,
      saleChallan,
      transferOutQty,
      returnQty,
      wastageQty,
      staffQty,
      consumptionQty,
      totalConsumptionQty,
      closingQty,
      physicalQty,
      varianceQty,
      varianceType
    };
  });

  const reportView = view === 'separate' ? 'separate' : 'consolidated';
  const normalizedSearch = String(search || '').trim().toLowerCase();
  const rows = reportView === 'consolidated'
    ? consolidateStockRows(sourceRows, groupFilter, search)
    : sourceRows.filter(row =>
      (!groupFilter || groupFilter === 'all' || row.group.toLowerCase().includes(groupFilter.toLowerCase())) &&
      (!normalizedSearch || [row.rawProductName, row.group, row.subGroup, row.productId]
        .some(value => String(value || '').toLowerCase().includes(normalizedSearch))))
      .map(row => ({ ...row, productName: row.rawProductName }));

  // Calculate totals and summary stats
  const totalItems = rows.length;
  const shortageCount = rows.filter(r => r.varianceQty < 0).length;
  const surplusCount = rows.filter(r => r.varianceQty > 0).length;
  const balancedCount = rows.filter(r => r.varianceQty === 0).length;

  const totalInflow = rows.reduce((a, b) => a + b.totalQty, 0);
  const totalOutflow = rows.reduce((a, b) => a + b.totalConsumptionQty, 0);
  const totalSalesAll = rows.reduce((a, b) => a + b.totalSale, 0);

  // Available Groups for filter tabs
  const groupSet = new Set(rows.map(r => r.group));
  const availableGroups = ['all', ...Array.from(groupSet)];

  return {
    dateMode: dateMode === 'day' ? 'day' : 'asOf',
    view: reportView,
    locationId: String(locId),
    locationName,
    targetMonth,
    targetStart,
    targetEnd,
    colMonthLabel,
    totalItems,
    shortageCount,
    surplusCount,
    balancedCount,
    totalInflow,
    totalOutflow,
    totalSalesAll,
    availableGroups,
    rows
  };
}

/**
 * Generate native Excel workbook matching the screenshot formatting
 */
async function generateStockVarianceExcel(reportData) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bikaner Elite Audit Analytics';
  wb.created = new Date();

  const ws = wb.addWorksheet('Stock Variance Report', {
    views: [{ showGridLines: true, state: 'frozen', xSplit: 4, ySplit: 3 }]
  });

  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    bottom: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    left: { style: 'thin', color: { argb: 'FFD0D0D0' } },
    right: { style: 'thin', color: { argb: 'FFD0D0D0' } }
  };

  // Color Fills from Screenshot
  const standardHeaderFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFEFEFEF' } // soft light gray
  };
  const grayTotalQtyFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD0D0D0' } // darker gray as in screenshot
  };
  const lightGreenSaleFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD2E4D2' } // soft light green
  };
  const mediumGreenSaleFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFBED8BE' } // deeper green for Total Sale
  };
  const shortageFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFD2D2' } // soft red
  };
  const surplusFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD4EFDF' } // soft green
  };

  // Setup column definitions
  ws.columns = [
    { width: 14 }, // A: Group
    { width: 18 }, // B: Sub Group
    { width: 32 }, // C: Product Name
    { width: 8 },  // D: Unit
    { width: 14 }, // E: Opening Qty
    { width: 14 }, // F: Purchase Qty
    { width: 14 }, // G: Transfer In Qty
    { width: 14 }, // H: Production Qty
    { width: 14 }, // I: Total Qty (Gray)
    { width: 15 }, // J: Oct-26 Ala Carte Sale
    { width: 15 }, // K: Oct-26 Swiggy Sale
    { width: 15 }, // L: Oct-26 Zomato Sale
    { width: 16 }, // M: Oct-26 Total Sale (Green)
    { width: 14 }, // N: Sale Challan
    { width: 15 }, // O: Transfer Out Qty
    { width: 14 }, // P: Return Qty
    { width: 14 }, // Q: Wastage Qty
    { width: 14 }, // R: Staff Qty
    { width: 16 }, // S: Consumption Qty
    { width: 22 }, // T: Total Consumption Qty
    { width: 14 }, // U: Closing Qty
    { width: 14 }, // V: Physical Qty
    { width: 15 }  // W: Variance Qty
  ];

  // Title Block (Row 1)
  ws.mergeCells('A1:W1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `BIKANER ELITE — STORE STOCK AUDIT & INVENTORY VARIANCE REPORT (${reportData.locationName.toUpperCase()})`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getRow(1).height = 26;

  // Sub-header Row (Row 2): Month label tags above sales columns
  const mLabel = reportData.colMonthLabel;
  ws.getCell('J2').value = mLabel;
  ws.getCell('K2').value = mLabel;
  ws.getCell('L2').value = mLabel;
  ws.getCell('M2').value = mLabel;

  ['J', 'K', 'L', 'M'].forEach(c => {
    const cell = ws.getCell(`${c}2`);
    cell.fill = c === 'M' ? mediumGreenSaleFill : lightGreenSaleFill;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = borderThin;
  });
  ws.getRow(2).height = 18;

  // Header Row (Row 3): Full column titles
  const headers = [
    { col: 'A', title: 'Group', fill: standardHeaderFill },
    { col: 'B', title: 'Sub Group', fill: standardHeaderFill },
    { col: 'C', title: 'Product Name', fill: standardHeaderFill },
    { col: 'D', title: 'Unit', fill: standardHeaderFill },
    { col: 'E', title: 'Opening Qty', fill: standardHeaderFill },
    { col: 'F', title: 'Purchase Qty', fill: standardHeaderFill },
    { col: 'G', title: 'Transfer In Qty', fill: standardHeaderFill },
    { col: 'H', title: 'Production Qty', fill: standardHeaderFill },
    { col: 'I', title: 'Total Qty', fill: grayTotalQtyFill },
    { col: 'J', title: 'Ala Carte Sale', fill: lightGreenSaleFill },
    { col: 'K', title: 'Swiggy Sale', fill: lightGreenSaleFill },
    { col: 'L', title: 'Zomato Sale', fill: lightGreenSaleFill },
    { col: 'M', title: 'Total Sale', fill: mediumGreenSaleFill },
    { col: 'N', title: 'Sale Challan', fill: standardHeaderFill },
    { col: 'O', title: 'Transfer Out Qty', fill: standardHeaderFill },
    { col: 'P', title: 'Return Qty', fill: standardHeaderFill },
    { col: 'Q', title: 'Wastage Qty', fill: standardHeaderFill },
    { col: 'R', title: 'Staff Qty', fill: standardHeaderFill },
    { col: 'S', title: 'Consumption Qty', fill: standardHeaderFill },
    { col: 'T', title: 'Total Consumption Qty', fill: standardHeaderFill },
    { col: 'U', title: 'Closing Qty', fill: standardHeaderFill },
    { col: 'V', title: 'Physical Qty', fill: standardHeaderFill },
    { col: 'W', title: 'Variance Qty', fill: standardHeaderFill }
  ];

  headers.forEach(h => {
    const cell = ws.getCell(`${h.col}3`);
    cell.value = h.title;
    cell.fill = h.fill;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: ['A', 'B', 'C'].includes(h.col) ? 'left' : 'right', vertical: 'middle' };
    cell.border = borderThin;
  });
  ws.getRow(3).height = 22;

  // Render Data Rows
  let curRow = 4;
  reportData.rows.forEach(r => {
    ws.getRow(curRow).height = 19;

    ws.getCell(`A${curRow}`).value = r.group;
    ws.getCell(`B${curRow}`).value = r.subGroup;
    ws.getCell(`C${curRow}`).value = r.productName;
    ws.getCell(`D${curRow}`).value = r.unit;

    // Numbers
    ws.getCell(`E${curRow}`).value = r.openingQty;
    ws.getCell(`F${curRow}`).value = r.purchaseQty;
    ws.getCell(`G${curRow}`).value = r.transferInQty;
    ws.getCell(`H${curRow}`).value = r.productionQty;
    ws.getCell(`I${curRow}`).value = r.totalQty;

    ws.getCell(`J${curRow}`).value = r.alaCarteSale;
    ws.getCell(`K${curRow}`).value = r.swiggySale;
    ws.getCell(`L${curRow}`).value = r.zomatoSale;
    ws.getCell(`M${curRow}`).value = r.totalSale;

    ws.getCell(`N${curRow}`).value = r.saleChallan;
    ws.getCell(`O${curRow}`).value = r.transferOutQty;
    ws.getCell(`P${curRow}`).value = r.returnQty;
    ws.getCell(`Q${curRow}`).value = r.wastageQty;
    ws.getCell(`R${curRow}`).value = r.staffQty;
    ws.getCell(`S${curRow}`).value = r.consumptionQty;
    ws.getCell(`T${curRow}`).value = r.totalConsumptionQty;
    ws.getCell(`U${curRow}`).value = r.closingQty;
    ws.getCell(`V${curRow}`).value = r.physicalQty;
    ws.getCell(`W${curRow}`).value = r.varianceQty;

    // Apply borders & number formats
    headers.forEach(h => {
      const cell = ws.getCell(`${h.col}${curRow}`);
      cell.border = borderThin;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF000000' } };

      if (['A', 'B', 'C'].includes(h.col)) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else if (h.col === 'D') {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '0.00; (0.00); "-"';
      }

      // Column shading
      if (h.col === 'I') {
        cell.fill = grayTotalQtyFill;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
      } else if (h.col === 'M') {
        cell.fill = mediumGreenSaleFill;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
      } else if (h.col === 'T') {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
      } else if (h.col === 'W') {
        // Variance column coloring
        if (r.varianceQty < 0) {
          cell.fill = shortageFill;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
        } else if (r.varianceQty > 0) {
          cell.fill = surplusFill;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
        }
      }
    });

    curRow++;
  });

  return wb;
}

module.exports = {
  getStockVarianceReport,
  generateStockVarianceExcel
};
