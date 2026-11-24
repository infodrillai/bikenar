const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { getPool, sql } = require('./db');
const ExcelJS = require('exceljs');

// Helper to safely divide
function safeDiv(num, den) {
  if (!den || den === 0) return 0;
  return num / den;
}

// Format number to Indian Rupee style
function formatINR(val) {
  if (val === null || val === undefined) return '0.00';
  return Number(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Get channel sales breakdown for a specific date range and location
 */
async function getPeriodChannelData(pool, locationId, startDate, endDate) {
  const startStr = startDate.includes(' ') ? startDate : `${startDate} 00:00:00`;
  const endStr = endDate.includes(' ') ? endDate : `${endDate} 23:59:59`;

  const request = pool.request()
    .input('startDate', sql.VarChar, startStr)
    .input('endDate', sql.VarChar, endStr);

  let locFilter = '';
  if (locationId && locationId !== 'all') {
    const ids = reportOutletIds(locationId);
    bindOutlets(request, 'locationId', ids);
    locFilter = `AND ${outletCondition('h.LocationID', 'locationId', ids)}`;
  }

  const query = `
    SELECT 
      CASE 
        WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
        WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
        WHEN LOWER(h.VchIDPrefix) LIKE '%on%' THEN 'Other Online'
        WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'Resto'
        ELSE 'Shop'
      END as Channel,
      COUNT(DISTINCT h.SerialNumber) as billCount,
      SUM(d.FinalSaleAmount) as saleAmount,
      SUM(d.DiscountFinal) as discountAmount
    FROM SaleHeader h
    JOIN SaleDetail d ON h.SerialNumber = d.SerialNumber
    WHERE h.VoucherDate >= @startDate 
      AND h.VoucherDate <= @endDate
      ${locFilter}
    GROUP BY 
      CASE 
        WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
        WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
        WHEN LOWER(h.VchIDPrefix) LIKE '%on%' THEN 'Other Online'
        WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'Resto'
        ELSE 'Shop'
      END;
  `;

  const result = await request.query(query);
  const rows = result.recordset || [];

  const data = {
    shop: { sale: 0, discount: 0, bills: 0 },
    resto: { sale: 0, discount: 0, bills: 0 },
    swiggy: { sale: 0, discount: 0, bills: 0 },
    zomato: { sale: 0, discount: 0, bills: 0 },
    otherOnline: { sale: 0, discount: 0, bills: 0 },
  };

  rows.forEach(r => {
    const sale = Number(r.saleAmount) || 0;
    const disc = Number(r.discountAmount) || 0;
    const bills = Number(r.billCount) || 0;

    if (r.Channel === 'Shop') {
      data.shop = { sale, discount: disc, bills };
    } else if (r.Channel === 'Resto') {
      data.resto = { sale, discount: disc, bills };
    } else if (r.Channel === 'Swiggy') {
      data.swiggy = { sale, discount: disc, bills };
    } else if (r.Channel === 'Zomato') {
      data.zomato = { sale, discount: disc, bills };
    } else if (r.Channel === 'Other Online') {
      data.otherOnline = { sale, discount: disc, bills };
    }
  });

  // Calculate Subtotals
  const ttlOfflineSale = data.shop.sale + data.resto.sale;
  const ttlOfflineDisc = data.shop.discount + data.resto.discount;
  const ttlOfflineBills = data.shop.bills + data.resto.bills;

  const ttlOnlineSale = data.swiggy.sale + data.zomato.sale + data.otherOnline.sale;
  const ttlOnlineDisc = data.swiggy.discount + data.zomato.discount + data.otherOnline.discount;
  const ttlOnlineBills = data.swiggy.bills + data.zomato.bills + data.otherOnline.bills;

  const grandTotalSale = ttlOfflineSale + ttlOnlineSale;
  const grandTotalDisc = ttlOfflineDisc + ttlOnlineDisc;
  const grandTotalBills = ttlOfflineBills + ttlOnlineBills;

  return {
    sales: {
      shop: data.shop.sale,
      resto: data.resto.sale,
      ttlOffline: ttlOfflineSale,
      swiggy: data.swiggy.sale,
      zomato: data.zomato.sale,
      ttlOnline: ttlOnlineSale,
      grandTotal: grandTotalSale
    },
    discounts: {
      shop: data.shop.discount,
      resto: data.resto.discount,
      ttlOffline: ttlOfflineDisc,
      swiggy: data.swiggy.discount,
      zomato: data.zomato.discount,
      ttlOnline: ttlOnlineDisc,
      grandTotal: grandTotalDisc
    },
    discountPcts: {
      shop: safeDiv(data.shop.discount, data.shop.sale) * 100,
      resto: safeDiv(data.resto.discount, data.resto.sale) * 100,
      ttlOffline: safeDiv(ttlOfflineDisc, ttlOfflineSale) * 100,
      swiggy: safeDiv(data.swiggy.discount, data.swiggy.sale) * 100,
      zomato: safeDiv(data.zomato.discount, data.zomato.sale) * 100,
      ttlOnline: safeDiv(ttlOnlineDisc, ttlOnlineSale) * 100,
      grandTotal: safeDiv(grandTotalDisc, grandTotalSale) * 100
    },
    bills: {
      shop: data.shop.bills,
      resto: data.resto.bills,
      ttlOffline: ttlOfflineBills,
      swiggy: data.swiggy.bills,
      zomato: data.zomato.bills,
      ttlOnline: ttlOnlineBills,
      grandTotal: grandTotalBills
    },
    apc: {
      shop: safeDiv(data.shop.sale, data.shop.bills),
      resto: safeDiv(data.resto.sale, data.resto.bills),
      ttlOffline: safeDiv(ttlOfflineSale, ttlOfflineBills),
      swiggy: safeDiv(data.swiggy.sale, data.swiggy.bills),
      zomato: safeDiv(data.zomato.sale, data.zomato.bills),
      ttlOnline: safeDiv(ttlOnlineSale, ttlOnlineBills),
      grandTotal: safeDiv(grandTotalSale, grandTotalBills)
    }
  };
}

/**
 * Generate full Channel Matrix Report matching the user's screenshot
 * Supports dynamic arbitrary periods and custom comparison pairs
 */
async function generateChannelMatrixReport(locationId = 15, customPeriods = null, customComparisons = null) {
  const pool = await getPool();

  // Get Location Name
  const locationName = await outletName(pool, locationId && locationId !== 'all' ? reportOutletIds(locationId) : null, 'All Outlets (Consolidated)');

  // Growth calculation helper
  function calcGrowth(currVal, prevVal) {
    if (!prevVal || prevVal === 0) return 0;
    return ((currVal - prevVal) / prevVal) * 100;
  }

  // If no customPeriods, use default template (Sep 25, Sep 26, Oct 25, Oct 26)
  const isDefaultTemplate = !customPeriods || !Array.isArray(customPeriods) || customPeriods.length === 0;

  const periods = isDefaultTemplate ? [
    { key: 'sep25', label: 'September-2025', start: '2025-09-01', end: '2025-09-30' },
    { key: 'sep26', label: 'September-2026', start: '2026-09-01', end: '2026-09-30' },
    { key: 'oct25', label: 'October-2025', start: '2025-10-01', end: '2025-10-31' },
    { key: 'oct26', label: 'October-2026', start: '2026-10-01', end: '2026-10-19' },
  ] : customPeriods;

  let periodResults = [];
  let growthComparisons = [];

  if (isDefaultTemplate) {
    const aug26Period = { key: 'aug26', label: 'August-2026', start: '2026-08-01', end: '2026-08-31' };

    // Fetch all period datasets concurrently
    const [pSep25, pSep26, pOct25, pOct26, pAug26] = await Promise.all([
      getPeriodChannelData(pool, locationId, periods[0].start, periods[0].end),
      getPeriodChannelData(pool, locationId, periods[1].start, periods[1].end),
      getPeriodChannelData(pool, locationId, periods[2].start, periods[2].end),
      getPeriodChannelData(pool, locationId, periods[3].start, periods[3].end),
      getPeriodChannelData(pool, locationId, aug26Period.start, aug26Period.end),
    ]);

    periodResults = [
      { ...periods[0], data: pSep25 },
      { ...periods[1], data: pSep26 },
      { ...periods[2], data: pOct25 },
      { ...periods[3], data: pOct26 },
    ];

    growthComparisons = [
      {
        label: 'Aug-26 Vs Sep 26',
        sublabel: 'MoM Growth',
        growth: {
          shop: calcGrowth(pSep26.sales.shop, pAug26.sales.shop),
          resto: calcGrowth(pSep26.sales.resto, pAug26.sales.resto),
          ttlOffline: calcGrowth(pSep26.sales.ttlOffline, pAug26.sales.ttlOffline),
          swiggy: calcGrowth(pSep26.sales.swiggy, pAug26.sales.swiggy),
          zomato: calcGrowth(pSep26.sales.zomato, pAug26.sales.zomato),
          ttlOnline: calcGrowth(pSep26.sales.ttlOnline, pAug26.sales.ttlOnline),
          grandTotal: calcGrowth(pSep26.sales.grandTotal, pAug26.sales.grandTotal),
        }
      },
      {
        label: 'Sep 25 Vs Sep 26',
        sublabel: 'YoY Growth',
        growth: {
          shop: calcGrowth(pSep26.sales.shop, pSep25.sales.shop),
          resto: calcGrowth(pSep26.sales.resto, pSep25.sales.resto),
          ttlOffline: calcGrowth(pSep26.sales.ttlOffline, pSep25.sales.ttlOffline),
          swiggy: calcGrowth(pSep26.sales.swiggy, pSep25.sales.swiggy),
          zomato: calcGrowth(pSep26.sales.zomato, pSep25.sales.zomato),
          ttlOnline: calcGrowth(pSep26.sales.ttlOnline, pSep25.sales.ttlOnline),
          grandTotal: calcGrowth(pSep26.sales.grandTotal, pSep25.sales.grandTotal),
        }
      },
      {
        label: 'Sep-26 Vs Oct 26',
        sublabel: 'MoM Growth',
        growth: {
          shop: calcGrowth(pOct26.sales.shop, pSep26.sales.shop),
          resto: calcGrowth(pOct26.sales.resto, pSep26.sales.resto),
          ttlOffline: calcGrowth(pOct26.sales.ttlOffline, pSep26.sales.ttlOffline),
          swiggy: calcGrowth(pOct26.sales.swiggy, pSep26.sales.swiggy),
          zomato: calcGrowth(pOct26.sales.zomato, pSep26.sales.zomato),
          ttlOnline: calcGrowth(pOct26.sales.ttlOnline, pSep26.sales.ttlOnline),
          grandTotal: calcGrowth(pOct26.sales.grandTotal, pSep26.sales.grandTotal),
        }
      },
      {
        label: 'Oct 25 Vs Oct 26',
        sublabel: 'YoY Growth',
        growth: {
          shop: calcGrowth(pOct26.sales.shop, pOct25.sales.shop),
          resto: calcGrowth(pOct26.sales.resto, pOct25.sales.resto),
          ttlOffline: calcGrowth(pOct26.sales.ttlOffline, pOct25.sales.ttlOffline),
          swiggy: calcGrowth(pOct26.sales.swiggy, pOct25.sales.swiggy),
          zomato: calcGrowth(pOct26.sales.zomato, pOct25.sales.zomato),
          ttlOnline: calcGrowth(pOct26.sales.ttlOnline, pOct25.sales.ttlOnline),
          grandTotal: calcGrowth(pOct26.sales.grandTotal, pOct25.sales.grandTotal),
        }
      }
    ];
  } else {
    // Dynamic execution for any arbitrary list of periods
    const dataPromises = periods.map(p => getPeriodChannelData(pool, locationId, p.start, p.end));
    const rawData = await Promise.all(dataPromises);
    periodResults = periods.map((p, idx) => ({ ...p, data: rawData[idx] }));

    // Generate growth comparisons
    if (customComparisons && Array.isArray(customComparisons) && customComparisons.length > 0) {
      growthComparisons = customComparisons.map(c => {
        const pCurrent = periodResults[c.currIdx]?.data || periodResults[0].data;
        const pBase = periodResults[c.baseIdx]?.data || periodResults[0].data;
        return {
          label: c.label || `${periodResults[c.baseIdx]?.label} Vs ${periodResults[c.currIdx]?.label}`,
          sublabel: c.sublabel || 'Growth %',
          growth: {
            shop: calcGrowth(pCurrent.sales.shop, pBase.sales.shop),
            resto: calcGrowth(pCurrent.sales.resto, pBase.sales.resto),
            ttlOffline: calcGrowth(pCurrent.sales.ttlOffline, pBase.sales.ttlOffline),
            swiggy: calcGrowth(pCurrent.sales.swiggy, pBase.sales.swiggy),
            zomato: calcGrowth(pCurrent.sales.zomato, pBase.sales.zomato),
            ttlOnline: calcGrowth(pCurrent.sales.ttlOnline, pBase.sales.ttlOnline),
            grandTotal: calcGrowth(pCurrent.sales.grandTotal, pBase.sales.grandTotal),
          }
        };
      });
    } else {
      // Auto-generate step-by-step consecutive comparisons: P[i] vs P[i-1]
      for (let i = 1; i < periodResults.length; i++) {
        const curr = periodResults[i];
        const prev = periodResults[i - 1];
        growthComparisons.push({
          label: `${prev.label} Vs ${curr.label}`,
          sublabel: 'Growth %',
          growth: {
            shop: calcGrowth(curr.data.sales.shop, prev.data.sales.shop),
            resto: calcGrowth(curr.data.sales.resto, prev.data.sales.resto),
            ttlOffline: calcGrowth(curr.data.sales.ttlOffline, prev.data.sales.ttlOffline),
            swiggy: calcGrowth(curr.data.sales.swiggy, prev.data.sales.swiggy),
            zomato: calcGrowth(curr.data.sales.zomato, prev.data.sales.zomato),
            ttlOnline: calcGrowth(curr.data.sales.ttlOnline, prev.data.sales.ttlOnline),
            grandTotal: calcGrowth(curr.data.sales.grandTotal, prev.data.sales.grandTotal),
          }
        });
      }
    }
  }

  return {
    locationId: locationId || 'all',
    locationName,
    periods: periodResults,
    growthComparisons,
    isCustom: !isDefaultTemplate,
    generatedAt: new Date().toISOString()
  };
}

/**
 * Generate native Excel Workbook identical to the user's uploaded spreadsheet
 */
async function generateExcelWorkbook(reportData) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Bikaner Elite Analytics';
  wb.lastModifiedBy = 'Bikaner Elite Analytics';
  wb.created = new Date();
  wb.modified = new Date();

  const ws = wb.addWorksheet('Channel Performance Matrix', {
    views: [{ showGridLines: true }]
  });

  const periods = reportData.periods;
  const growthComp = reportData.growthComparisons;
  const locName = reportData.locationName;

  // Set dynamic column widths
  const maxCols = Math.max(periods.length, growthComp.length, 4);
  const colDefs = [{ width: 28 }];
  for (let i = 0; i < maxCols; i++) {
    colDefs.push({ width: 20 });
  }
  ws.columns = colDefs;

  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFDCE6F1' } // Soft ice blue
  };

  const offlineFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFC8E6C9' } // Light sage green
  };

  const onlineFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD5E8D4' } // Light pastel green
  };

  const grandTotalFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFF2CC' } // Soft pastel yellow/amber
  };

  const thinBorder = {
    top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    right: { style: 'thin', color: { argb: 'FFBFBFBF' } }
  };

  const doubleBottomBorder = {
    top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    bottom: { style: 'double', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FFBFBFBF' } }
  };

  // Helper to add a table section
  function addSection(sectionTitle, metricKey, isCurrency, isPercentage, isCount) {
    // 1. Month Header Row
    const headerRow = ws.addRow([sectionTitle, ...periods.map(p => p.label)]);
    headerRow.font = { bold: true, italic: true, name: 'Calibri', size: 11 };
    headerRow.fill = headerFill;
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
    headerRow.eachCell(c => { c.border = thinBorder; });

    // 2. Location Subheader Row
    const locRow = ws.addRow(['Location', ...periods.map(() => locName)]);
    locRow.font = { bold: true, name: 'Calibri', size: 10 };
    locRow.fill = headerFill;
    locRow.alignment = { vertical: 'middle', horizontal: 'center' };
    locRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
    locRow.eachCell(c => { c.border = thinBorder; });

    // Rows to render
    const rowDefinitions = [
      { label: `Shop ${sectionTitle}`, key: 'shop' },
      { label: `Resto ${sectionTitle}`, key: 'resto' },
      { label: `Ttl Offline ${sectionTitle}`, key: 'ttlOffline', isHighlight: 'offline' },
      { label: `Swiggy ${sectionTitle}`, key: 'swiggy' },
      { label: `Zomato ${sectionTitle}`, key: 'zomato' },
      { label: `Ttl Online ${sectionTitle}`, key: 'ttlOnline', isHighlight: 'online' },
      { label: `Grand Total ${isPercentage ? 'Dic % Age' : sectionTitle}`, key: 'grandTotal', isHighlight: 'grand' },
    ];

    rowDefinitions.forEach(rDef => {
      const rowValues = [rDef.label];
      periods.forEach(p => {
        const val = p.data[metricKey][rDef.key] || 0;
        rowValues.push(val);
      });

      const row = ws.addRow(rowValues);
      row.font = {
        name: 'Calibri',
        size: 10,
        bold: !!rDef.isHighlight,
        italic: rDef.label.startsWith('Shop') || rDef.label.startsWith('Resto') || rDef.label.startsWith('Swiggy') || rDef.label.startsWith('Zomato')
      };

      if (rDef.isHighlight === 'offline') row.fill = offlineFill;
      else if (rDef.isHighlight === 'online') row.fill = onlineFill;
      else if (rDef.isHighlight === 'grand') row.fill = grandTotalFill;

      row.eachCell((cell, colNumber) => {
        cell.border = rDef.isHighlight === 'grand' ? doubleBottomBorder : thinBorder;
        if (colNumber > 1) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          if (isPercentage) {
            cell.value = (cell.value || 0) / 100;
            cell.numFmt = '0.00%';
          } else if (isCurrency) {
            cell.numFmt = '#,##,##0.00';
          } else if (isCount) {
            cell.numFmt = '#,##0.00';
          }
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        }
      });
    });

    // Empty separator row
    const sep = ws.addRow([]);
    sep.height = 8;
  }

  // 1. Sales
  addSection('Sale', 'sales', true, false, false);

  // 2. Discounts
  addSection('Discount', 'discounts', true, false, false);

  // 3. Discount % Age
  addSection('Disc % Age', 'discountPcts', false, true, false);

  // 4. Number of Bills
  addSection('No Bill', 'bills', false, false, true);

  // 5. APC (Average Per Cover)
  addSection('APC', 'apc', false, false, true);

  // 6. Growth Section
  const growthHeaderRow = ws.addRow(['Month', ...growthComp.map(g => g.label)]);
  growthHeaderRow.font = { bold: true, italic: true, name: 'Calibri', size: 11 };
  growthHeaderRow.fill = headerFill;
  growthHeaderRow.alignment = { vertical: 'middle', horizontal: 'center' };
  growthHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  growthHeaderRow.eachCell(c => { c.border = thinBorder; });

  const growthLocRow = ws.addRow(['Location', ...growthComp.map(() => 'Growth % Age')]);
  growthLocRow.font = { bold: true, name: 'Calibri', size: 10 };
  growthLocRow.fill = headerFill;
  growthLocRow.alignment = { vertical: 'middle', horizontal: 'center' };
  growthLocRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  growthLocRow.eachCell(c => { c.border = thinBorder; });

  const growthRows = [
    { label: 'Shop Growth % Age', key: 'shop' },
    { label: 'Resto Growth % Age', key: 'resto' },
    { label: 'Ttl OfflineGrowth % Age', key: 'ttlOffline', isHighlight: 'offline' },
    { label: 'Swiggy Growth % Age', key: 'swiggy' },
    { label: 'Zomato Growth % Age', key: 'zomato' },
    { label: 'Ttl Online Growth % Age', key: 'ttlOnline', isHighlight: 'online' },
    { label: 'Grand Total Growth % Age', key: 'grandTotal', isHighlight: 'grand' },
  ];

  growthRows.forEach(rDef => {
    const rowValues = [rDef.label];
    growthComp.forEach(g => {
      const val = g.growth[rDef.key] || 0;
      rowValues.push(val / 100);
    });

    const row = ws.addRow(rowValues);
    row.font = { name: 'Calibri', size: 10, bold: !!rDef.isHighlight };

    row.eachCell((cell, colNumber) => {
      cell.border = rDef.isHighlight === 'grand' ? doubleBottomBorder : thinBorder;
      if (colNumber > 1) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = '0.00%';

        // Conditional formatting: Soft Red if negative, Soft Green if positive
        const numVal = cell.value;
        if (numVal < 0) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF28B82' } // Soft red
          };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } };
        } else {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFA7F3D0' } // Soft green
          };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
        }
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        if (rDef.isHighlight === 'offline') cell.fill = offlineFill;
        else if (rDef.isHighlight === 'online') cell.fill = onlineFill;
        else if (rDef.isHighlight === 'grand') cell.fill = grandTotalFill;
      }
    });
  });

  return wb;
}

module.exports = {
  generateChannelMatrixReport,
  generateExcelWorkbook
};
