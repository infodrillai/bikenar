const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { getPool, sql } = require('./db');
const ExcelJS = require('exceljs');

// Helper to safely divide
function safeDiv(num, den) {
  if (!den || den === 0) return 0;
  return num / den;
}

/**
 * Fetch all sections for a specific date range and location
 */
async function getOperationalAuditData(pool, locationId, startDate, endDate) {
  const startStr = startDate.includes(' ') ? startDate : `${startDate} 00:00:00`;
  const endStr = endDate.includes(' ') ? endDate : `${endDate} 23:59:59`;

  const locId = locationId && locationId !== 'all' ? reportOutletIds(locationId) : null;

  // 1. Sales Breakdown
  const saleReq = pool.request()
    .input('start', sql.VarChar, startStr)
    .input('end', sql.VarChar, endStr);
  let saleLocFilter = '';
  if (locId) {
    bindOutlets(saleReq, 'locId', locId);
    saleLocFilter = `AND ${outletCondition('h.LocationID', 'locId', locId)}`;
  }

  const saleRes = await saleReq.query(`
    SELECT 
      CASE 
        WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
        WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
        WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'Resto'
        ELSE 'Shop'
      END as Channel,
      SUM(d.FinalSaleAmount) as saleAmount
    FROM SaleHeader h
    JOIN SaleDetail d ON h.SerialNumber = d.SerialNumber
    WHERE h.VoucherDate >= @start AND h.VoucherDate <= @end
      ${saleLocFilter}
    GROUP BY 
      CASE 
        WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
        WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
        WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'Resto'
        ELSE 'Shop'
      END;
  `);

  let shopSale = 0, restoSale = 0, swiggySale = 0, zomatoSale = 0;
  (saleRes.recordset || []).forEach(r => {
    const amt = Number(r.saleAmount) || 0;
    if (r.Channel === 'Shop') shopSale = amt;
    else if (r.Channel === 'Resto') restoSale = amt;
    else if (r.Channel === 'Swiggy') swiggySale = amt;
    else if (r.Channel === 'Zomato') zomatoSale = amt;
  });
  const totalSale = shopSale + restoSale + swiggySale + zomatoSale;

  // Standard Product Groups to display in order
  const standardProductGroups = [
    'Sweet',
    'Bakery_1',
    'Namkeen',
    'Raw Material',
    'Restaurant',
    'Beverage',
    'Packing',
    "Hamper's",
    'Happy Janmashtami',
    'Packing Material',
    'Consumable',
    'Desserts',
    'Services'
  ];

  // 2. Purchases by Product Group
  const purchReq = pool.request()
    .input('start', sql.VarChar, startStr)
    .input('end', sql.VarChar, endStr);
  let purchLocFilter = '';
  if (locId) {
    bindOutlets(purchReq, 'locId', locId);
    purchLocFilter = `AND ${outletCondition('ph.LocationID', 'locId', locId)}`;
  }

  const purchRes = await purchReq.query(`
    SELECT 
      pg.ProductGroupName,
      SUM(pd.ItemValue) as totalValue
    FROM PurchaseHeader ph
    JOIN PurchaseDetail pd ON ph.SerialNumber = pd.SerialNumber
    JOIN ProductMaster p ON pd.ProductID = p.ProductID
    JOIN ProductGroupMaster pg ON p.ProductGroupID = pg.ProductGroupID
    WHERE ph.VoucherDate >= @start AND ph.VoucherDate <= @end
      ${purchLocFilter}
    GROUP BY pg.ProductGroupName;
  `);

  const purchMap = {};
  (purchRes.recordset || []).forEach(r => {
    purchMap[r.ProductGroupName] = Number(r.totalValue) || 0;
  });

  const purchaseList = standardProductGroups.map(name => ({
    name,
    amount: purchMap[name] || 0
  }));
  const totalPurchase = purchaseList.reduce((acc, curr) => acc + curr.amount, 0);

  // 3. Purchase Returns by Product Group
  const prReq = pool.request()
    .input('start', sql.VarChar, startStr)
    .input('end', sql.VarChar, endStr);
  let prLocFilter = '';
  if (locId) {
    bindOutlets(prReq, 'locId', locId);
    prLocFilter = `AND ${outletCondition('prh.LocationID', 'locId', locId)}`;
  }

  let prMap = {};
  try {
    const prRes = await prReq.query(`
      SELECT 
        pg.ProductGroupName,
        SUM(prd.ItemValue) as totalValue
      FROM PurchaseReturnHeader prh
      JOIN PurchaseReturnDetail prd ON prh.SerialNumber = prd.SerialNumber
      JOIN ProductMaster p ON prd.ProductID = p.ProductID
      JOIN ProductGroupMaster pg ON p.ProductGroupID = pg.ProductGroupID
      WHERE prh.VoucherDate >= @start AND prh.VoucherDate <= @end
        ${prLocFilter}
      GROUP BY pg.ProductGroupName;
    `);
    (prRes.recordset || []).forEach(r => {
      prMap[r.ProductGroupName] = Number(r.totalValue) || 0;
    });
  } catch (err) {
    // If PurchaseReturnDetail doesn't exist, fallback to empty
  }

  const purchaseReturnList = standardProductGroups.map(name => ({
    name,
    amount: prMap[name] || 0
  }));
  const totalPurchaseReturn = purchaseReturnList.reduce((acc, curr) => acc + curr.amount, 0);

  // 4. Wastage by Product Group (JournalType = 238)
  const wasteReq = pool.request()
    .input('start', sql.VarChar, startStr)
    .input('end', sql.VarChar, endStr);
  let wasteLocFilter = '';
  if (locId) {
    bindOutlets(wasteReq, 'locId', locId);
    wasteLocFilter = `AND ${outletCondition('h.LocationID', 'locId', locId)}`;
  }

  const wasteRes = await wasteReq.query(`
    SELECT 
      pg.ProductGroupName,
      SUM(d.SRateValue) as saleVal
    FROM StockJournalDetail d
    JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
    JOIN ProductMaster p ON d.ProductID = p.ProductID
    JOIN ProductGroupMaster pg ON p.ProductGroupID = pg.ProductGroupID
    WHERE d.JournalType = 238
      AND h.VoucherDate >= @start AND h.VoucherDate <= @end
      ${wasteLocFilter}
    GROUP BY pg.ProductGroupName;
  `);

  const wasteMap = {};
  (wasteRes.recordset || []).forEach(r => {
    wasteMap[r.ProductGroupName] = Number(r.saleVal) || 0;
  });

  const wastageList = standardProductGroups.map(name => ({
    name,
    amount: wasteMap[name] || 0
  }));
  const totalWastage = wastageList.reduce((acc, curr) => acc + curr.amount, 0);

  // 5. Cancellations: Zomato & Swiggy
  const zomatoCancellationReasons = [
    'Items out of stock',
    'Cancelled by Customer',
    'Cancelled by Zomato',
    'Restaurant is closed',
    'Kitchen is full'
  ];

  const swiggyCancellationReasons = [
    'Customer',
    'Restaurant',
    'Swiggy'
  ];

  // Query online cancelled/void items in SaleDetail
  const cancelReq = pool.request()
    .input('start', sql.VarChar, startStr)
    .input('end', sql.VarChar, endStr);
  let cancelLocFilter = '';
  if (locId) {
    bindOutlets(cancelReq, 'locId', locId);
    cancelLocFilter = `AND ${outletCondition('h.LocationID', 'locId', locId)}`;
  }

  let zomatoCancelMap = {
    'Items out of stock': 0,
    'Cancelled by Customer': 0,
    'Cancelled by Zomato': 0,
    'Restaurant is closed': 0,
    'Kitchen is full': 0
  };

  let swiggyCancelMap = {
    'Customer': 0,
    'Restaurant': 0,
    'Swiggy': 0
  };

  try {
    const cancelRes = await cancelReq.query(`
      SELECT 
        CASE 
          WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
          WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
          ELSE 'Other'
        END as Aggregator,
        d.CancellationReasonID,
        ISNULL(crm.CancellationReasonName, '') as ReasonName,
        ISNULL(d.Remarks, '') as Remarks,
        SUM(d.Quantity * ISNULL(NULLIF(d.InputRate, 0), ISNULL(p.StandardSalePrice, 0))) as cancelledAmount
      FROM SaleDetail d
      JOIN SaleHeader h ON d.SerialNumber = h.SerialNumber
      JOIN ProductMaster p ON d.ProductID = p.ProductID
      LEFT JOIN CancellationReasonMaster crm ON d.CancellationReasonID = crm.CancellationReasonID
      WHERE (d.CancellationReasonID > 0 OR d.VoidDateTime > '1900-01-01' OR LOWER(d.Remarks) LIKE '%cancel%')
        AND h.VoucherDate >= @start AND h.VoucherDate <= @end
        ${cancelLocFilter}
      GROUP BY 
        CASE 
          WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
          WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
          ELSE 'Other'
        END,
        d.CancellationReasonID,
        ISNULL(crm.CancellationReasonName, ''),
        ISNULL(d.Remarks, '');
    `);

    (cancelRes.recordset || []).forEach(r => {
      const amt = Number(r.cancelledAmount) || 0;
      const lowerRem = (r.Remarks || '').toLowerCase();
      const reasonName = (r.ReasonName || '').toLowerCase();
      const reasonId = Number(r.CancellationReasonID);

      if (r.Aggregator === 'Zomato') {
        if (lowerRem.includes('stock')) {
          zomatoCancelMap['Items out of stock'] += amt;
        } else if (lowerRem.includes('close')) {
          zomatoCancelMap['Restaurant is closed'] += amt;
        } else if (lowerRem.includes('kitchen') || lowerRem.includes('full')) {
          zomatoCancelMap['Kitchen is full'] += amt;
        } else if (reasonId === 9 || lowerRem.includes('customer') || reasonName.includes('customer')) {
          zomatoCancelMap['Cancelled by Customer'] += amt;
        } else {
          // Reason ID 13 (Online Cancellation) or other Zomato partner cancels
          zomatoCancelMap['Cancelled by Zomato'] += amt;
        }
      } else if (r.Aggregator === 'Swiggy') {
        if (reasonId === 9 || lowerRem.includes('customer') || reasonName.includes('customer')) {
          swiggyCancelMap['Customer'] += amt;
        } else if (reasonId === 10 || reasonId === 8 || lowerRem.includes('resto') || lowerRem.includes('restaurant')) {
          swiggyCancelMap['Restaurant'] += amt;
        } else {
          // Reason ID 13 (Online Cancellation) or other Swiggy partner cancels
          swiggyCancelMap['Swiggy'] += amt;
        }
      }
    });
  } catch (err) {
    console.error('Error fetching cancellations:', err);
  }

  const zomatoCancelList = zomatoCancellationReasons.map(name => ({
    name,
    amount: zomatoCancelMap[name] || 0
  }));
  const totalZomatoCancel = zomatoCancelList.reduce((acc, curr) => acc + curr.amount, 0);

  const swiggyCancelList = swiggyCancellationReasons.map(name => ({
    name,
    amount: swiggyCancelMap[name] || 0
  }));
  const totalSwiggyCancel = swiggyCancelList.reduce((acc, curr) => acc + curr.amount, 0);

  // 6. Other Data (Transfer In, Transfer Out, Sale Return, Sale Challan Pending)
  let transferIn = 0, transferOut = 0, saleReturn = 0, saleChallanPending = 0;

  // Transfer In & Out
  try {
    const transInReq = pool.request()
      .input('start', sql.VarChar, startStr)
      .input('end', sql.VarChar, endStr);
    let transInFilter = locId ? `AND ${outletCondition('ToLocationID', 'locId', locId)}` : '';
    if (locId) bindOutlets(transInReq, 'locId', locId);

    const tinRes = await transInReq.query(`
      SELECT SUM(SRateTotal) as total FROM StockTransferHeader
      WHERE VoucherDate >= @start AND VoucherDate <= @end ${transInFilter}
    `);
    transferIn = Number(tinRes.recordset[0]?.total) || 0;

    const transOutReq = pool.request()
      .input('start', sql.VarChar, startStr)
      .input('end', sql.VarChar, endStr);
    let transOutFilter = locId ? `AND ${outletCondition('FromLocationID', 'locId', locId)}` : '';
    if (locId) bindOutlets(transOutReq, 'locId', locId);

    const toutRes = await transOutReq.query(`
      SELECT SUM(SRateTotal) as total FROM StockTransferHeader
      WHERE VoucherDate >= @start AND VoucherDate <= @end ${transOutFilter}
    `);
    transferOut = Number(toutRes.recordset[0]?.total) || 0;
  } catch (err) {}

  // Sale Return
  try {
    const srReq = pool.request()
      .input('start', sql.VarChar, startStr)
      .input('end', sql.VarChar, endStr);
    let srLocFilter = locId ? `AND ${outletCondition('LocationID', 'locId', locId)}` : '';
    if (locId) bindOutlets(srReq, 'locId', locId);

    const srRes = await srReq.query(`
      SELECT SUM(BillAmount) as total FROM SaleReturnHeader
      WHERE VoucherDate >= @start AND VoucherDate <= @end ${srLocFilter}
    `);
    saleReturn = Number(srRes.recordset[0]?.total) || 0;
  } catch (err) {}

  // Sale Challan Pending
  try {
    const scReq = pool.request()
      .input('start', sql.VarChar, startStr)
      .input('end', sql.VarChar, endStr);
    let scLocFilter = locId ? `AND ${outletCondition('LocationID', 'locId', locId)}` : '';
    if (locId) bindOutlets(scReq, 'locId', locId);

    const scRes = await scReq.query(`
      SELECT SUM(BillAmount) as total FROM SaleChallanHeader
      WHERE VoucherDate >= @start AND VoucherDate <= @end ${scLocFilter}
    `);
    saleChallanPending = Number(scRes.recordset[0]?.total) || 0;
  } catch (err) {}

  const otherDataList = [
    { name: 'Miscellaneous', amount: 0 },
    { name: 'Transfer In', amount: transferIn },
    { name: 'Transfer Out', amount: transferOut },
    { name: 'Sale Challan Pending', amount: saleChallanPending },
    { name: 'Staff', amount: 0 },
    { name: 'Sale Return', amount: saleReturn }
  ];
  const totalOtherData = otherDataList.reduce((acc, curr) => acc + curr.amount, 0);

  return {
    sales: {
      shop: shopSale,
      resto: restoSale,
      swiggy: swiggySale,
      zomato: zomatoSale,
      totalSale
    },
    purchases: {
      items: purchaseList,
      totalPurchase
    },
    purchaseReturns: {
      items: purchaseReturnList,
      totalPurchaseReturn
    },
    wastage: {
      items: wastageList,
      totalWastage
    },
    cancellationZomato: {
      items: zomatoCancelList,
      totalZomatoCancel
    },
    cancellationSwiggy: {
      items: swiggyCancelList,
      totalSwiggyCancel
    },
    otherData: {
      items: otherDataList,
      totalOtherData
    }
  };
}

/**
 * Generate full two-column Operational Audit Report (MTD vs Single Date)
 */
async function generateOperationalAuditReport(locationId = 15, mtdMonth = '2026-10', singleDate = '2026-10-19') {
  const pool = await getPool();

  // Get Location Name
  const locationName = await outletName(pool, locationId && locationId !== 'all' ? reportOutletIds(locationId) : null, 'All Outlets (Consolidated)');

  // MTD Date range
  const [year, month] = mtdMonth.split('-');
  const mtdStart = `${year}-${month}-01`;
  // calculate last day or up to current single date
  const lastDay = new Date(parseInt(year, 10), parseInt(month, 10), 0).getDate();
  const mtdEnd = `${year}-${month}-${lastDay < 10 ? '0' + lastDay : lastDay}`;

  // Month label (e.g. "October-2026")
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const mtdLabel = `${monthNames[parseInt(month, 10) - 1]}-${year}`;

  // Single date label (e.g. "21-October-2026" or "19-October-2026")
  const [sYear, sMonth, sDay] = singleDate.split('-');
  const singleLabel = `${sDay}-${monthNames[parseInt(sMonth, 10) - 1]}-${sYear}`;

  // Fetch both concurrently
  const [mtdData, singleData] = await Promise.all([
    getOperationalAuditData(pool, locationId, mtdStart, mtdEnd),
    getOperationalAuditData(pool, locationId, singleDate, singleDate)
  ]);

  return {
    locationId: locationId || 'all',
    locationName,
    mtdPeriod: {
      key: mtdMonth,
      label: mtdLabel,
      start: mtdStart,
      end: mtdEnd,
      data: mtdData
    },
    singleDatePeriod: {
      key: singleDate,
      label: singleLabel,
      date: singleDate,
      data: singleData
    },
    generatedAt: new Date().toISOString()
  };
}

/**
 * Generate native Excel Workbook for Store Performance & Operational Audit
 */
async function generateOperationalAuditExcel(reportData) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bikaner Elite Analytics';
  wb.created = new Date();

  const ws = wb.addWorksheet('Operational Audit', {
    views: [{ showGridLines: true }]
  });

  ws.columns = [
    { width: 32 }, // Item / Category
    { width: 18 }, // MTD Amount
    { width: 12 }, // MTD %
    { width: 18 }, // Single Date Amount
    { width: 12 }, // Single Date %
  ];

  const mtdLabel = reportData.mtdPeriod.label;
  const singleLabel = reportData.singleDatePeriod.label;
  const locName = reportData.locationName;

  const mtdData = reportData.mtdPeriod.data;
  const singleData = reportData.singleDatePeriod.data;

  const mtdTotalSale = mtdData.sales.totalSale || 1;
  const singleTotalSale = singleData.sales.totalSale || 1;

  // Header Styles
  const topHeaderFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD9D9D9' } // Neutral gray
  };

  const sectionHeaderFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF2CEE6' } // Soft pink / lavender
  };

  const totalSaleFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2EFDA' } // Light pastel green
  };

  const grandSubtotalFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFC8E6C9' } // Deeper soft green
  };

  const thinBorder = {
    top: { style: 'thin', color: { argb: 'FFD3D3D3' } },
    left: { style: 'thin', color: { argb: 'FFD3D3D3' } },
    bottom: { style: 'thin', color: { argb: 'FFD3D3D3' } },
    right: { style: 'thin', color: { argb: 'FFD3D3D3' } }
  };

  const doubleBorder = {
    top: { style: 'thin', color: { argb: 'FFD3D3D3' } },
    left: { style: 'thin', color: { argb: 'FFD3D3D3' } },
    bottom: { style: 'double', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FFD3D3D3' } }
  };

  // 1. Top Header Row
  const headRow = ws.addRow([locName, mtdLabel, '% Age', singleLabel, '% Age']);
  headRow.font = { bold: true, name: 'Calibri', size: 10 };
  headRow.fill = topHeaderFill;
  headRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  headRow.eachCell(c => { c.border = thinBorder; });

  // Helper to add data rows
  function addRow(label, mtdVal, singleVal, isTotal = false, totalBg = totalSaleFill) {
    const mtdPct = safeDiv(mtdVal, mtdTotalSale);
    const sPct = safeDiv(singleVal, singleTotalSale);

    const r = ws.addRow([label, mtdVal, mtdPct, singleVal, sPct]);
    r.font = { name: 'Calibri', size: 10, bold: isTotal };
    if (isTotal) r.fill = totalBg;

    r.eachCell((cell, col) => {
      cell.border = isTotal ? doubleBorder : thinBorder;
      if (col === 1) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else if (col === 2 || col === 4) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '#,##,##0.00';
      } else if (col === 3 || col === 5) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '0.00%';
      }
    });
    return r;
  }

  function addSectionHeader(title) {
    const r = ws.addRow([title, '', '', '', '']);
    r.font = { bold: true, name: 'Calibri', size: 10 };
    r.fill = sectionHeaderFill;
    r.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
    r.eachCell(c => { c.border = thinBorder; });
    return r;
  }

  // 1. Sales Rows
  addRow('Shop Sale', mtdData.sales.shop, singleData.sales.shop);
  addRow('Resto Sale', mtdData.sales.resto, singleData.sales.resto);
  addRow('Swiggy Sale', mtdData.sales.swiggy, singleData.sales.swiggy);
  addRow('Zomato Sale', mtdData.sales.zomato, singleData.sales.zomato);
  addRow('Total Sale', mtdData.sales.totalSale, singleData.sales.totalSale, true, totalSaleFill);

  // 2. Purchase Section
  addSectionHeader('Purchase');
  mtdData.purchases.items.forEach((item, idx) => {
    const sItem = singleData.purchases.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Sale', mtdData.purchases.totalPurchase, singleData.purchases.totalPurchase, true, totalSaleFill);

  // 3. Purchase Return Section
  addSectionHeader('Purchase Return');
  mtdData.purchaseReturns.items.forEach((item, idx) => {
    const sItem = singleData.purchaseReturns.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Sale', mtdData.purchaseReturns.totalPurchaseReturn, singleData.purchaseReturns.totalPurchaseReturn, true, totalSaleFill);

  // 4. Wastage Section
  addSectionHeader('Wastage');
  mtdData.wastage.items.forEach((item, idx) => {
    const sItem = singleData.wastage.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Sale', mtdData.wastage.totalWastage, singleData.wastage.totalWastage, true, totalSaleFill);

  // 5. Cancellation Zomato Section
  addSectionHeader('Cancellation Zomato');
  mtdData.cancellationZomato.items.forEach((item, idx) => {
    const sItem = singleData.cancellationZomato.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Return', mtdData.cancellationZomato.totalZomatoCancel, singleData.cancellationZomato.totalZomatoCancel, true, totalSaleFill);

  // 6. Cancellation Swiggy Section
  addSectionHeader('Cancellation Swiggy');
  mtdData.cancellationSwiggy.items.forEach((item, idx) => {
    const sItem = singleData.cancellationSwiggy.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Return', mtdData.cancellationSwiggy.totalSwiggyCancel, singleData.cancellationSwiggy.totalSwiggyCancel, true, totalSaleFill);

  // 7. Other Data Section
  addSectionHeader('Other Data');
  mtdData.otherData.items.forEach((item, idx) => {
    const sItem = singleData.otherData.items[idx];
    addRow(item.name, item.amount, sItem?.amount || 0);
  });
  addRow('Total Other Data', mtdData.otherData.totalOtherData, singleData.otherData.totalOtherData, true, grandSubtotalFill);

  return wb;
}

module.exports = {
  generateOperationalAuditReport,
  generateOperationalAuditExcel
};
