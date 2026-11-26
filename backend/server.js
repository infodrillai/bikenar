require('dotenv').config();
const express = require('express');
const { installAuth } = require('./auth/http');
const { reportOutletIds } = require('./reportOutlets');
const path = require('node:path');
const { getPool, sql } = require('./db');
const { askAI } = require('./aiService');

const app = express();
app.set('trust proxy', true);
const PORT = process.env.PORT || 3001;

installAuth(app);

// Helper to sanitize dates
function parseDates(req) {
  let { startDate, endDate, locationId } = req.query;

  // Default to October 2026 if not provided
  if (!startDate) startDate = '2026-10-01';
  if (!endDate) endDate = '2026-10-19';

  const locId = locationId && locationId !== 'all' ? parseInt(locationId, 10) : null;
  return { startDate, endDate, locationId: locId };
}

// 1. Locations
app.get('/api/locations', async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT 
        LocationID, 
        LocationName, 
        CompanyName, 
        LocationCode, 
        CityID, 
        IsActive 
      FROM LocationMaster 
      WHERE IsActive = 1
      ORDER BY LocationID;
    `);
    const outletIds = reportOutletScope(req);
    res.json(outletIds ? result.recordset.filter(row => outletIds.includes(Number(row.LocationID))) : result.recordset);
  } catch (err) {
    console.error('Error fetching locations:', err);
    res.status(500).json({ error: err.message });
  }
});

function reportOutletScope(req) {
  return req.session.isSuperAdmin ? null : req.session.outletIds;
}

const outletFileSuffix = id => String(id).includes(',') ? 'selected-outlets' : id;

function summaryOutletScope(req) {
  const selection = req.query.locationId;
  return selection === undefined || selection === 'all' ? reportOutletScope(req) : reportOutletIds(selection);
}

// 2. Date Limits
app.get('/api/date-limits', async (req, res) => {
  try {
    const pool = await getPool();
    const request = pool.request();
    const outletIds = reportOutletScope(req);
    const outletParameters = outletIds?.map((id, index) => {
      const name = `allowedOutlet${index}`;
      request.input(name, sql.SmallInt, id);
      return `@${name}`;
    });
    const result = await request.query(`
      SELECT 
        MIN(VoucherDate) AS minDate, 
        MAX(VoucherDate) AS maxDate,
        COUNT(*) AS totalBills
      FROM SaleHeader
      ${outletParameters ? `WHERE LocationID IN (${outletParameters.join(', ')})` : ''};
    `);
    res.json(result.recordset[0]);
  } catch (err) {
    console.error('Error fetching date limits:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. KPI Overview
app.get('/api/overview', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    let wasteLocFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND LocationID = @locationId';
      wasteLocFilter = 'AND h.LocationID = @locationId';
    }

    // Main period query
    const mainKpiQuery = `
      SELECT 
        ISNULL(COUNT(*), 0) AS totalBills,
        ISNULL(SUM(BillAmount), 0) AS totalRevenue,
        ISNULL(AVG(BillAmount), 0) AS avgTicketSize,
        ISNULL(SUM(SubTotal), 0) AS subTotal,
        ISNULL(SUM(TaxTotal), 0) AS taxTotal,
        ISNULL(SUM(QtyTotal), 0) AS totalQty
      FROM SaleHeader
      WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
        ${locFilter};
    `;
    const kpiResult = await request.query(mainKpiQuery);
    const current = kpiResult.recordset[0];

    // Peak Hour calculation
    const peakHourQuery = `
      SELECT TOP 1
        DATEPART(HOUR, DateTimeIn) AS peakHour,
        COUNT(*) AS billCount,
        SUM(BillAmount) AS revenue
      FROM SaleHeader
      WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
        ${locFilter}
      GROUP BY DATEPART(HOUR, DateTimeIn)
      ORDER BY billCount DESC;
    `;
    const peakResult = await request.query(peakHourQuery);
    const peak = peakResult.recordset[0] || { peakHour: 19, billCount: 0, revenue: 0 };

    // Wastage quick metric
    const wasteSummaryQuery = `
      SELECT 
        ISNULL(SUM(d.PRateValue), 0) AS wasteCostLoss,
        ISNULL(SUM(d.SRateValue), 0) AS wasteRetailLoss,
        ISNULL(SUM(d.Quantity), 0) AS wasteQty,
        COUNT(*) AS wasteIncidents
      FROM StockJournalDetail d
      INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE d.JournalType = 238
        AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
        ${wasteLocFilter};
    `;
    const wasteResult = await request.query(wasteSummaryQuery);
    const waste = wasteResult.recordset[0] || { wasteCostLoss: 0, wasteRetailLoss: 0, wasteQty: 0, wasteIncidents: 0 };

    const totalRev = Number(current.totalRevenue) || 0;
    const wasteCost = Number(waste.wasteCostLoss) || 0;
    const wasteRatio = totalRev > 0 ? Math.round((wasteCost / totalRev) * 10000) / 100 : 0;

    res.json({
      totalRevenue: totalRev,
      totalBills: Number(current.totalBills) || 0,
      avgTicketSize: Math.round((Number(current.avgTicketSize) || 0) * 100) / 100,
      subTotal: Number(current.subTotal) || 0,
      taxTotal: Number(current.taxTotal) || 0,
      totalQty: Number(current.totalQty) || 0,
      peakHour: peak.peakHour,
      peakHourBills: Number(peak.billCount) || 0,
      peakHourRevenue: Number(peak.revenue) || 0,
      wasteCostLoss: Math.round(wasteCost),
      wasteRetailLoss: Math.round(Number(waste.wasteRetailLoss) || 0),
      wasteQty: Math.round(Number(waste.wasteQty) || 0),
      wasteIncidents: Number(waste.wasteIncidents) || 0,
      wasteRatioPct: wasteRatio,
    });
  } catch (err) {
    console.error('Error fetching overview KPIs:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. Sales Trend (Daily)
app.get('/api/sales-trend', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND LocationID = @locationId';
    }

    const query = `
      SELECT 
        FORMAT(VoucherDate, 'yyyy-MM-dd') AS saleDate,
        COUNT(*) AS billCount,
        SUM(BillAmount) AS totalRevenue,
        AVG(BillAmount) AS avgTicketSize,
        SUM(QtyTotal) AS totalQty
      FROM SaleHeader
      WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
        ${locFilter}
      GROUP BY FORMAT(VoucherDate, 'yyyy-MM-dd')
      ORDER BY saleDate ASC;
    `;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error fetching sales trend:', err);
    res.status(500).json({ error: err.message });
  }
});

// 5. Outlet / Branch Comparison
app.get('/api/outlet-comparison', async (req, res) => {
  try {
    const { startDate, endDate } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    const query = `
      SELECT 
        l.LocationID,
        l.LocationName,
        l.LocationCode,
        COUNT(s.SerialNumber) AS billCount,
        ISNULL(SUM(s.BillAmount), 0) AS totalRevenue,
        ISNULL(AVG(s.BillAmount), 0) AS avgTicketSize,
        ISNULL(SUM(s.QtyTotal), 0) AS totalQty
      FROM LocationMaster l
      LEFT JOIN SaleHeader s 
        ON l.LocationID = s.LocationID 
        AND s.VoucherDate >= @startDate 
        AND s.VoucherDate <= @endDate
      WHERE l.IsActive = 1
      GROUP BY l.LocationID, l.LocationName, l.LocationCode
      ORDER BY totalRevenue DESC;
    `;
    const result = await request.query(query);

    const totalRev = result.recordset.reduce((acc, row) => acc + (Number(row.totalRevenue) || 0), 0);
    const outletsWithShare = result.recordset.map(row => ({
      ...row,
      totalRevenue: Number(row.totalRevenue),
      billCount: Number(row.billCount),
      avgTicketSize: Math.round(Number(row.avgTicketSize) * 100) / 100,
      totalQty: Number(row.totalQty),
      revenueShare: totalRev > 0 ? Math.round((Number(row.totalRevenue) / totalRev) * 1000) / 10 : 0
    }));

    res.json(outletsWithShare);
  } catch (err) {
    console.error('Error fetching outlet comparison:', err);
    res.status(500).json({ error: err.message });
  }
});

// 6. Hourly Peak Sales
app.get('/api/hourly-sales', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND LocationID = @locationId';
    }

    const query = `
      SELECT 
        DATEPART(HOUR, DateTimeIn) AS hourOfDay,
        COUNT(*) AS billCount,
        SUM(BillAmount) AS totalRevenue,
        AVG(BillAmount) AS avgTicketSize
      FROM SaleHeader
      WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
        ${locFilter}
      GROUP BY DATEPART(HOUR, DateTimeIn)
      ORDER BY hourOfDay ASC;
    `;
    const result = await request.query(query);

    const hoursMap = {};
    result.recordset.forEach(r => {
      hoursMap[r.hourOfDay] = r;
    });

    const fullHours = Array.from({ length: 24 }, (_, i) => {
      const match = hoursMap[i];
      const hourLabel = i === 0 ? '12 AM' : i < 12 ? `${i} AM` : i === 12 ? '12 PM' : `${i - 12} PM`;
      return {
        hour: i,
        label: hourLabel,
        billCount: match ? Number(match.billCount) : 0,
        totalRevenue: match ? Math.round(Number(match.totalRevenue)) : 0,
        avgTicketSize: match ? Math.round(Number(match.avgTicketSize)) : 0,
      };
    });

    res.json(fullHours);
  } catch (err) {
    console.error('Error fetching hourly sales:', err);
    res.status(500).json({ error: err.message });
  }
});

// 7. Payment Modes (Tender Split)
app.get('/api/payment-modes', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND f.LocationID = @locationId';
    }

    const query = `
      SELECT 
        f.MOPName,
        SUM(f.PaymentAmount) AS totalAmount,
        SUM(CAST(f.PaymentCount AS BIGINT)) AS transactionCount
      FROM DashBoardDailyPaymentFact f
      WHERE f.SaleDate >= @startDate AND f.SaleDate <= @endDate
        ${locFilter}
      GROUP BY f.MOPName
      ORDER BY totalAmount DESC;
    `;
    const result = await request.query(query);

    const categorized = {
      'Cash': 0,
      'UPI / Paytm': 0,
      'Online Delivery (Zomato/Swiggy)': 0,
      'Credit Card': 0,
      'Credit Sale': 0,
      'Other': 0
    };

    result.recordset.forEach(r => {
      const name = r.MOPName.toLowerCase();
      const amt = Number(r.totalAmount) || 0;
      if (name.includes('cash')) {
        categorized['Cash'] += amt;
      } else if (name.includes('paytm') || name.includes('upi') || name.includes('neft')) {
        categorized['UPI / Paytm'] += amt;
      } else if (name.includes('zomato') || name.includes('swiggy')) {
        categorized['Online Delivery (Zomato/Swiggy)'] += amt;
      } else if (name.includes('card')) {
        categorized['Credit Card'] += amt;
      } else if (name.includes('credit sale')) {
        categorized['Credit Sale'] += amt;
      } else {
        categorized['Other'] += amt;
      }
    });

    res.json({
      details: result.recordset,
      categories: Object.entries(categorized).map(([name, amount]) => ({
        name,
        amount: Math.round(amount)
      }))
    });
  } catch (err) {
    console.error('Error fetching payment modes:', err);
    res.status(500).json({ error: err.message });
  }
});

// 8. Top Products
app.get('/api/top-products', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const limit = parseInt(req.query.limit || '10', 10);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate)
      .input('limit', sql.Int, limit);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND f.LocationID = @locationId';
    }

    const query = `
      SELECT TOP (@limit)
        p.ProductID,
        p.ProductName,
        ISNULL(d.DepartmentName, 'Other') AS DepartmentName,
        SUM(f.Quantity) AS totalQty,
        SUM(f.FinalSaleAmount) AS totalRevenue,
        SUM(CAST(f.BillCount AS BIGINT)) AS totalBills
      FROM DashBoardDailyProductFact f
      INNER JOIN ProductMaster p ON f.ProductID = p.ProductID
      LEFT JOIN DepartmentMaster d ON p.DepartmentID = d.DepartmentID
      WHERE f.SaleDate >= @startDate AND f.SaleDate <= @endDate
        ${locFilter}
      GROUP BY p.ProductID, p.ProductName, d.DepartmentName
      ORDER BY totalRevenue DESC;
    `;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error fetching top products:', err);
    res.status(500).json({ error: err.message });
  }
});

// 9. Wastage Overview KPIs
app.get('/api/wastage/overview', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    let saleLocFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND h.LocationID = @locationId';
      saleLocFilter = 'AND LocationID = @locationId';
    }

    const wasteQ = `
      SELECT 
        COUNT(*) AS logCount,
        ISNULL(SUM(d.Quantity), 0) AS totalQty,
        ISNULL(SUM(d.PRateValue), 0) AS totalCostLoss,
        ISNULL(SUM(d.SRateValue), 0) AS totalRetailLoss
      FROM StockJournalDetail d
      INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE d.JournalType = 238
        AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
        ${locFilter};
    `;
    const wasteRes = await request.query(wasteQ);
    const w = wasteRes.recordset[0];

    const salesQ = `
      SELECT ISNULL(SUM(BillAmount), 0) AS totalSalesRevenue
      FROM SaleHeader
      WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
        ${saleLocFilter};
    `;
    const salesRes = await request.query(salesQ);
    const salesRev = Number(salesRes.recordset[0].totalSalesRevenue) || 0;

    const costLoss = Number(w.totalCostLoss) || 0;
    const retailLoss = Number(w.totalRetailLoss) || 0;
    const wastageRatio = salesRev > 0 ? Math.round((costLoss / salesRev) * 10000) / 100 : 0;

    res.json({
      logCount: Number(w.logCount) || 0,
      totalQty: Math.round(Number(w.totalQty) * 100) / 100,
      totalCostLoss: Math.round(costLoss),
      totalRetailLoss: Math.round(retailLoss),
      totalSalesRevenue: Math.round(salesRev),
      wastageRatioPct: wastageRatio,
    });
  } catch (err) {
    console.error('Error fetching wastage overview:', err);
    res.status(500).json({ error: err.message });
  }
});

// 10. Wastage by Outlet / Branch
app.get('/api/wastage/outlets', async (req, res) => {
  try {
    const { startDate, endDate } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    const query = `
      SELECT 
        l.LocationID,
        l.LocationName,
        l.LocationCode,
        COUNT(d.SrlNo) AS logCount,
        ISNULL(SUM(d.Quantity), 0) AS totalQty,
        ISNULL(SUM(d.PRateValue), 0) AS costLoss,
        ISNULL(SUM(d.SRateValue), 0) AS retailLoss
      FROM LocationMaster l
      LEFT JOIN StockJournalHeader h 
        ON l.LocationID = h.LocationID 
        AND h.VoucherDate >= @startDate 
        AND h.VoucherDate <= @endDate
      LEFT JOIN StockJournalDetail d 
        ON h.SerialNumber = d.SerialNumber 
        AND d.JournalType = 238
      WHERE l.IsActive = 1
      GROUP BY l.LocationID, l.LocationName, l.LocationCode
      ORDER BY costLoss DESC;
    `;
    const result = await request.query(query);

    const totalCost = result.recordset.reduce((sum, r) => sum + (Number(r.costLoss) || 0), 0);
    const outlets = result.recordset.map(row => ({
      ...row,
      logCount: Number(row.logCount),
      totalQty: Math.round(Number(row.totalQty) * 100) / 100,
      costLoss: Math.round(Number(row.costLoss)),
      retailLoss: Math.round(Number(row.retailLoss)),
      wastageShare: totalCost > 0 ? Math.round((Number(row.costLoss) / totalCost) * 1000) / 10 : 0
    }));

    res.json(outlets);
  } catch (err) {
    console.error('Error fetching wastage by outlet:', err);
    res.status(500).json({ error: err.message });
  }
});

// 11. Wastage Trend (Daily)
app.get('/api/wastage/trend', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND h.LocationID = @locationId';
    }

    const query = `
      SELECT 
        FORMAT(h.VoucherDate, 'yyyy-MM-dd') AS wasteDate,
        COUNT(*) AS logCount,
        ISNULL(SUM(d.Quantity), 0) AS totalQty,
        ISNULL(SUM(d.PRateValue), 0) AS costLoss,
        ISNULL(SUM(d.SRateValue), 0) AS retailLoss
      FROM StockJournalDetail d
      INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE d.JournalType = 238
        AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
        ${locFilter}
      GROUP BY FORMAT(h.VoucherDate, 'yyyy-MM-dd')
      ORDER BY wasteDate ASC;
    `;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error fetching wastage trend:', err);
    res.status(500).json({ error: err.message });
  }
});

// 12. Top Wasted Items
app.get('/api/wastage/top-products', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const limit = parseInt(req.query.limit || '15', 10);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate)
      .input('limit', sql.Int, limit);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND h.LocationID = @locationId';
    }

    const query = `
      SELECT TOP (@limit)
        p.ProductID,
        p.ProductName,
        ISNULL(dep.DepartmentName, 'Other') AS DepartmentName,
        COUNT(*) AS logCount,
        ISNULL(SUM(d.Quantity), 0) AS totalQty,
        ISNULL(SUM(d.PRateValue), 0) AS costLoss,
        ISNULL(SUM(d.SRateValue), 0) AS retailLoss
      FROM StockJournalDetail d
      INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      LEFT JOIN ProductMaster p ON d.ProductID = p.ProductID
      LEFT JOIN DepartmentMaster dep ON p.DepartmentID = dep.DepartmentID
      WHERE d.JournalType = 238
        AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
        ${locFilter}
      GROUP BY p.ProductID, p.ProductName, dep.DepartmentName
      ORDER BY costLoss DESC;
    `;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error fetching top wasted products:', err);
    res.status(500).json({ error: err.message });
  }
});

// 13. Wastage Reason Classification
app.get('/api/wastage/reasons', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND h.LocationID = @locationId';
    }

    const query = `
      SELECT 
        CASE 
          WHEN LOWER(h.Narration) LIKE '%fridge%' OR LOWER(h.Narration) LIKE '%kharab%' THEN 'Cold Storage / Fridge Issue'
          WHEN LOWER(h.Narration) LIKE '%expir%' OR LOWER(h.Narration) LIKE '%date%' THEN 'Expired / Shelf Life Over'
          WHEN LOWER(h.Narration) LIKE '%night%' OR LOWER(h.Narration) LIKE '%closing%' THEN 'Daily Closing Unsold Waste'
          WHEN LOWER(h.Narration) LIKE '%sour%' OR LOWER(h.Narration) LIKE '%guest%' OR LOWER(h.Narration) LIKE '%taste%' THEN 'Quality / Taste Issue'
          WHEN LOWER(h.Narration) LIKE '%makhi%' OR LOWER(h.Narration) LIKE '%fly%' OR LOWER(h.Narration) LIKE '%pest%' THEN 'Pest / Contamination'
          WHEN LOWER(h.Narration) LIKE '%damage%' OR LOWER(h.Narration) LIKE '%break%' THEN 'Transit / Handling Damage'
          ELSE 'General Perishable Kitchen Discard'
        END AS ReasonCategory,
        COUNT(*) AS incidentCount,
        ISNULL(SUM(d.Quantity), 0) AS totalQty,
        ISNULL(SUM(d.PRateValue), 0) AS costLoss
      FROM StockJournalDetail d
      INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
      WHERE d.JournalType = 238
        AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
        ${locFilter}
      GROUP BY 
        CASE 
          WHEN LOWER(h.Narration) LIKE '%fridge%' OR LOWER(h.Narration) LIKE '%kharab%' THEN 'Cold Storage / Fridge Issue'
          WHEN LOWER(h.Narration) LIKE '%expir%' OR LOWER(h.Narration) LIKE '%date%' THEN 'Expired / Shelf Life Over'
          WHEN LOWER(h.Narration) LIKE '%night%' OR LOWER(h.Narration) LIKE '%closing%' THEN 'Daily Closing Unsold Waste'
          WHEN LOWER(h.Narration) LIKE '%sour%' OR LOWER(h.Narration) LIKE '%guest%' OR LOWER(h.Narration) LIKE '%taste%' THEN 'Quality / Taste Issue'
          WHEN LOWER(h.Narration) LIKE '%makhi%' OR LOWER(h.Narration) LIKE '%fly%' OR LOWER(h.Narration) LIKE '%pest%' THEN 'Pest / Contamination'
          WHEN LOWER(h.Narration) LIKE '%damage%' OR LOWER(h.Narration) LIKE '%break%' THEN 'Transit / Handling Damage'
          ELSE 'General Perishable Kitchen Discard'
        END
      ORDER BY costLoss DESC;
    `;
    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error fetching wastage reasons:', err);
    res.status(500).json({ error: err.message });
  }
});

// 14. Detailed Reports (including wastage)
app.get('/api/reports/detailed', async (req, res) => {
  try {
    const { startDate, endDate, locationId } = parseDates(req);
    const type = req.query.type || 'outlet-summary';
    const pool = await getPool();

    const request = pool.request()
      .input('startDate', sql.Date, startDate)
      .input('endDate', sql.Date, endDate);

    let locFilter = '';
    let wasteLocFilter = '';
    if (locationId) {
      request.input('locationId', sql.SmallInt, locationId);
      locFilter = 'AND LocationID = @locationId';
      wasteLocFilter = 'AND h.LocationID = @locationId';
    }

    let rows = [];

    if (type === 'outlet-summary') {
      const q = `
        SELECT 
          l.LocationName,
          l.LocationCode,
          COUNT(s.SerialNumber) AS BillCount,
          ISNULL(SUM(s.BillAmount), 0) AS TotalRevenue,
          ISNULL(AVG(s.BillAmount), 0) AS AvgTicketSize,
          ISNULL(SUM(s.TaxTotal), 0) AS TotalTax,
          ISNULL(SUM(s.QtyTotal), 0) AS TotalQuantity
        FROM LocationMaster l
        LEFT JOIN SaleHeader s ON l.LocationID = s.LocationID AND s.VoucherDate >= @startDate AND s.VoucherDate <= @endDate
        WHERE l.IsActive = 1
        GROUP BY l.LocationName, l.LocationCode
        ORDER BY TotalRevenue DESC;
      `;
      const resData = await request.query(q);
      rows = resData.recordset;
    } else if (type === 'daily-sales') {
      const q = `
        SELECT 
          FORMAT(VoucherDate, 'yyyy-MM-dd') AS SaleDate,
          COUNT(*) AS BillCount,
          SUM(BillAmount) AS TotalRevenue,
          AVG(BillAmount) AS AvgTicketSize,
          SUM(SubTotal) AS SubTotal,
          SUM(TaxTotal) AS TotalTax,
          SUM(QtyTotal) AS TotalQuantity
        FROM SaleHeader
        WHERE VoucherDate >= @startDate AND VoucherDate <= @endDate
          ${locFilter}
        GROUP BY FORMAT(VoucherDate, 'yyyy-MM-dd')
        ORDER BY SaleDate DESC;
      `;
      const resData = await request.query(q);
      rows = resData.recordset;
    } else if (type === 'product-sales') {
      let fLocFilter = locationId ? 'AND f.LocationID = @locationId' : '';
      const q = `
        SELECT TOP 50
          p.ProductName,
          ISNULL(d.DepartmentName, 'Other') AS DepartmentName,
          SUM(f.Quantity) AS TotalQuantity,
          SUM(f.FinalSaleAmount) AS TotalRevenue,
          SUM(CAST(f.BillCount AS BIGINT)) AS TotalBills
        FROM DashBoardDailyProductFact f
        INNER JOIN ProductMaster p ON f.ProductID = p.ProductID
        LEFT JOIN DepartmentMaster d ON p.DepartmentID = d.DepartmentID
        WHERE f.SaleDate >= @startDate AND f.SaleDate <= @endDate
          ${fLocFilter}
        GROUP BY p.ProductName, d.DepartmentName
        ORDER BY TotalRevenue DESC;
      `;
      const resData = await request.query(q);
      rows = resData.recordset;
    } else if (type === 'wastage-audit') {
      const q = `
        SELECT TOP 100
          FORMAT(h.VoucherDate, 'yyyy-MM-dd HH:mm') AS DiscardDate,
          l.LocationName AS Outlet,
          p.ProductName,
          ISNULL(dep.DepartmentName, 'Other') AS Department,
          d.Quantity AS QtyWasted,
          d.PRateValue AS CostLoss,
          d.SRateValue AS RetailRevenueLoss,
          ISNULL(h.Narration, '') AS WasteReason
        FROM StockJournalDetail d
        INNER JOIN StockJournalHeader h ON d.SerialNumber = h.SerialNumber
        LEFT JOIN LocationMaster l ON h.LocationID = l.LocationID
        LEFT JOIN ProductMaster p ON d.ProductID = p.ProductID
        LEFT JOIN DepartmentMaster dep ON p.DepartmentID = dep.DepartmentID
        WHERE d.JournalType = 238
          AND h.VoucherDate >= @startDate AND h.VoucherDate <= @endDate
          ${wasteLocFilter}
        ORDER BY h.VoucherDate DESC;
      `;
      const resData = await request.query(q);
      rows = resData.recordset;
    }

    res.json(rows);
  } catch (err) {
    console.error('Error fetching detailed report:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 🤖 AI DATA ASSISTANT & COPILOT ENDPOINTS
// ==========================================

// 15. Suggested Business Questions for Copilot
app.get('/api/ai/suggested-questions', (req, res) => {
  res.json([
    {
      category: 'Sales & Revenue',
      question: 'Which outlet generated the highest sales revenue this month, and what was its average bill size?'
    },
    {
      category: 'Top Products',
      question: 'What are our top 5 sweets by total revenue in October 2026?'
    },
    {
      category: 'Peak Hours',
      question: 'What is our busiest peak hour of the day for billing, and how many invoices were logged?'
    },
    {
      category: 'Wastage & Spoilage',
      question: 'Which branch had the highest wastage loss, and what items spoiled the most?'
    },
    {
      category: 'Payment Modes',
      question: 'What percentage of our sales comes from UPI/Paytm vs Cash vs Online Delivery (Zomato/Swiggy)?'
    },
    {
      category: 'Store Comparison',
      question: 'Compare Bailey Road and Ara in terms of total sales, bill volume, and average ticket size.'
    }
  ]);
});

// 16. Ask AI Chat Endpoint
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { message, history, apiKey, filters } = req.body;
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ success: false, error: 'A valid user message is required.' });
    }

    const result = await askAI({
      message,
      history: history || [],
      apiKey: apiKey || null,
      filters: filters || {}
    });

    res.json({
      success: true,
      answer: result.answer,
      sql: result.sql,
      data: result.data,
      rowCount: result.rowCount
    });
  } catch (err) {
    console.error('AI Copilot Error:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Failed to process AI question.'
    });
  }
});

// 17. Channel Performance Matrix & Growth Report
const { generateChannelMatrixReport, generateExcelWorkbook } = require('./channelMatrixService');

app.get('/api/reports/channel-matrix', async (req, res) => {
  try {
    const { locationId, periods, comparisons } = req.query;
    let parsedPeriods = null;
    let parsedComparisons = null;
    if (periods) {
      try {
        parsedPeriods = JSON.parse(periods);
      } catch (e) {}
    }
    if (comparisons) {
      try {
        parsedComparisons = JSON.parse(comparisons);
      } catch (e) {}
    }
    const report = await generateChannelMatrixReport(locationId, parsedPeriods, parsedComparisons);
    res.json(report);
  } catch (err) {
    console.error('Channel Matrix Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/reports/channel-matrix', async (req, res) => {
  try {
    const { locationId, periods, comparisons } = req.body;
    const report = await generateChannelMatrixReport(locationId, periods, comparisons);
    res.json(report);
  } catch (err) {
    console.error('Channel Matrix POST Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 18. Export Channel Matrix to Excel (.xlsx)
app.get('/api/reports/channel-matrix/export', async (req, res) => {
  try {
    const { locationId, periods, comparisons } = req.query;
    let parsedPeriods = null;
    let parsedComparisons = null;
    if (periods) {
      try {
        parsedPeriods = JSON.parse(periods);
      } catch (e) {}
    }
    if (comparisons) {
      try {
        parsedComparisons = JSON.parse(comparisons);
      } catch (e) {}
    }
    const report = await generateChannelMatrixReport(locationId, parsedPeriods, parsedComparisons);
    const workbook = await generateExcelWorkbook(report);

    const safeLocName = report.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const filename = `Channel_Performance_Matrix_${safeLocName}_${Date.now()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Channel Matrix Export Error:', err);
    res.status(500).send('Failed to generate Excel file: ' + err.message);
  }
});

app.post('/api/reports/channel-matrix/export', async (req, res) => {
  try {
    const { locationId, periods, comparisons } = req.body;
    const report = await generateChannelMatrixReport(locationId, periods, comparisons);
    const workbook = await generateExcelWorkbook(report);

    const safeLocName = report.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const filename = `Channel_Performance_Matrix_${safeLocName}_${Date.now()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Channel Matrix Export POST Error:', err);
    res.status(500).send('Failed to generate Excel file: ' + err.message);
  }
});

// 19. Store Performance & Operational Audit Report
const { generateOperationalAuditReport, generateOperationalAuditExcel } = require('./operationalAuditService');

app.get('/api/reports/operational-audit', async (req, res) => {
  try {
    const { locationId, month, singleDate } = req.query;
    const report = await generateOperationalAuditReport(
      locationId || 15,
      month || '2026-10',
      singleDate || '2026-10-19'
    );
    res.json(report);
  } catch (err) {
    console.error('Operational Audit Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 20. Export Store Performance & Operational Audit to Excel
app.get('/api/reports/operational-audit/export', async (req, res) => {
  try {
    const { locationId, month, singleDate } = req.query;
    const report = await generateOperationalAuditReport(
      locationId || 15,
      month || '2026-10',
      singleDate || '2026-10-19'
    );
    const workbook = await generateOperationalAuditExcel(report);

    const safeLocName = report.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const filename = `Operational_Audit_${safeLocName}_${report.mtdPeriod.key}_${Date.now()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Operational Audit Export Error:', err);
    res.status(500).send('Failed to generate Excel file: ' + err.message);
  }
});

// 21. Aggregator Complaint Summary Report
const { 
  getComplaintSummaryData, 
  generateComplaintExcelWorkbook 
} = require('./complaintReportService');

app.get('/api/reports/complaint-summary', async (req, res) => {
  try {
    const { locationId, singleDate, mtdStart, mtdEnd, month } = req.query;
    const pool = await getPool();
    const data = await getComplaintSummaryData(
      pool, 
      locationId || 15, 
      singleDate,
      mtdStart,
      mtdEnd,
      month
    );
    res.json(data);
  } catch (err) {
    console.error('Complaint Summary Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/complaint-summary/export', async (req, res) => {
  try {
    const { locationId, singleDate, mtdStart, mtdEnd, month } = req.query;
    const pool = await getPool();
    const data = await getComplaintSummaryData(
      pool, 
      locationId || 15, 
      singleDate,
      mtdStart,
      mtdEnd,
      month
    );
    const workbook = await generateComplaintExcelWorkbook(data);

    const safeLoc = data.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const filename = `Complaint_Audit_${safeLoc}_${data.mtdLabel}_${Date.now()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Complaint Summary Export Error:', err);
    res.status(500).send('Failed to generate Excel file: ' + err.message);
  }
});

// 22. Store Stock Audit & Inventory Variance Report
const {
  getStockVarianceReport,
  generateStockVarianceExcel
} = require('./stockVarianceService');

app.get('/api/reports/stock-variance', async (req, res) => {
  try {
    const { locationId, month, startDate, endDate, group, search, view, dateMode } = req.query;
    const pool = await getPool();
    const data = await getStockVarianceReport(
      pool,
      locationId || 15,
      month,
      startDate,
      endDate,
      group || 'all',
      search,
      view,
      dateMode
    );
    res.json(data);
  } catch (err) {
    console.error('Stock Variance Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/stock-variance/export', async (req, res) => {
  try {
    const { locationId, month, startDate, endDate, group, search, view, dateMode } = req.query;
    const pool = await getPool();
    const data = await getStockVarianceReport(
      pool,
      locationId || 15,
      month,
      startDate,
      endDate,
      group || 'all',
      search,
      view,
      dateMode
    );
    const workbook = await generateStockVarianceExcel(data);

    const safeLoc = data.locationName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const filename = `Stock_Variance_Report_${safeLoc}_${data.colMonthLabel}_${Date.now()}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('Stock Variance Export Error:', err);
    res.status(500).send('Failed to generate Excel file: ' + err.message);
  }
});

// Daily sales and bill-count comparison by matching calendar day.
const { getDailySalesComparison, generateDailyComparisonExcel } = require('./dailySalesComparisonService');
async function dailyComparisonRoute(req, res, exportExcel) {
  try {
    const { locationId, date, previousYear, mode } = req.query;
    const report = await getDailySalesComparison(await getPool(), locationId || '15', date, previousYear, mode);
    if (!exportExcel) return res.json(report);
    const workbook = await generateDailyComparisonExcel(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Daily_Sales_YoY_${report.currentEnd}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    const invalid = /valid|earlier|outlet|mode/i.test(err.message);
    res.status(invalid ? 400 : 500).json({ error: err.message });
  }
}
app.get('/api/reports/daily-sales-yoy', (req, res) => dailyComparisonRoute(req, res, false));
app.get('/api/reports/daily-sales-yoy/export', (req, res) => dailyComparisonRoute(req, res, true));

// Product-level channel quantity comparison, with shared variant mappings.
const { getProductSalesComparison, generateProductComparisonExcel } = require('./productSalesComparisonService');
async function productComparisonRoute(req, res, exportExcel) {
  try {
    const { locationId, date, mode, view, group, search } = req.query;
    const report = await getProductSalesComparison(await getPool(), locationId || '15', date, mode, view, group, search);
    if (!exportExcel) return res.json(report);
    const workbook = await generateProductComparisonExcel(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Product_Sales_Qty_YoY_${report.currentEnd}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(/valid|earlier|outlet|mode|view/i.test(err.message) ? 400 : 500).json({ error: err.message });
  }
}
app.get('/api/reports/product-sales-yoy', (req,res) => productComparisonRoute(req,res,false));
app.get('/api/reports/product-sales-yoy/export', (req,res) => productComparisonRoute(req,res,true));

// Voucher-level wastage ledger with mapped product quantities.
const { getWastageDetailReport, generateWastageDetailExcel } = require('./wastageDetailService');
async function wastageDetailRoute(req, res, exportExcel) {
  try {
    const { locationId, date, mode, group, search } = req.query;
    const report = await getWastageDetailReport(await getPool(), locationId || '15', date, mode, group, search);
    if (!exportExcel) return res.json(report);
    const workbook = await generateWastageDetailExcel(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Wastage_Detail_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(/invalid|outlet/i.test(err.message) ? 400 : 500).json({ error: err.message });
  }
}
app.get('/api/reports/wastage-detail', (req,res) => wastageDetailRoute(req,res,false));
app.get('/api/reports/wastage-detail/export', (req,res) => wastageDetailRoute(req,res,true));

// Supplier purchase-return ledger with shared quantity conversions.
const { getPurchaseReturnDetail, generatePurchaseReturnExcel } = require('./purchaseReturnDetailService');
async function purchaseReturnDetailRoute(req, res, exportExcel) {
  try {
    const { locationId, date, mode, group, search } = req.query;
    const report = await getPurchaseReturnDetail(await getPool(), locationId || '15', date, mode, group, search);
    if (!exportExcel) return res.json(report);
    const workbook = await generatePurchaseReturnExcel(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Purchase_Return_Detail_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(/invalid|outlet/i.test(err.message) ? 400 : 500).json({ error: err.message });
  }
}
app.get('/api/reports/purchase-return-detail', (req,res) => purchaseReturnDetailRoute(req,res,false));
app.get('/api/reports/purchase-return-detail/export', (req,res) => purchaseReturnDetailRoute(req,res,true));

// Outbound stock-transfer ledger, filtered by source and optional destination.
const { getTransferOutDetail, generateTransferOutExcel } = require('./transferOutDetailService');
async function transferOutDetailRoute(req, res, exportExcel) {
  try {
    const { locationId, date, mode, group, search, toLocationId } = req.query;
    const report = await getTransferOutDetail(await getPool(), locationId || '15', date, mode, group, search, toLocationId);
    if (!exportExcel) return res.json(report);
    const workbook = await generateTransferOutExcel(report);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Transfer_Out_Detail_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(/invalid|outlet/i.test(err.message) ? 400 : 500).json({ error: err.message });
  }
}
app.get('/api/reports/transfer-out-detail', (req,res) => transferOutDetailRoute(req,res,false));
app.get('/api/reports/transfer-out-detail/export', (req,res) => transferOutDetailRoute(req,res,true));

// Sales line ledger: paged JSON and a streaming full-filtered Excel export.
const { getSalesDetailReport, streamSalesDetailExcel } = require('./salesDetailService');
app.get('/api/reports/sales-detail', async (req,res) => {
  try { res.json(await getSalesDetailReport(await getPool(),req.query)); }
  catch(err) { res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message}); }
});
app.get('/api/reports/sales-detail/export', async (req,res) => {
  try {
    const pool=await getPool();
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition','attachment; filename="Sales_Detail.xlsx"');
    await streamSalesDetailExcel(pool,req.query,res);
  } catch(err) {
    if(res.headersSent) return res.destroy(err);
    res.removeHeader('Content-Disposition');
    res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});
  }
});

// Consumption ledger uses stock journal type 235 and the shared quantity mappings.
app.get('/api/reports/consumption-detail', async (req,res) => {
  try {
    const {locationId,date,mode,group,search}=req.query;
    res.json(await getWastageDetailReport(await getPool(),locationId||'15',date,mode,group,search,235));
  } catch(err) {res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
});
app.get('/api/reports/consumption-detail/export', async (req,res) => {
  try {
    const {locationId,date,mode,group,search}=req.query;
    const report=await getWastageDetailReport(await getPool(),locationId||'15',date,mode,group,search,235);
    const workbook=await generateWastageDetailExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Consumption_Detail_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);res.end();
  } catch(err) {res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
});

// Purchase voucher ledger with supplier, tax and mapped quantities.
const { getPurchaseDetail, generatePurchaseExcel } = require('./purchaseDetailService');
async function purchaseDetailRoute(req,res,exportExcel) {
  try {
    const {locationId,date,mode,group,search}=req.query;
    const report=await getPurchaseDetail(await getPool(),locationId||'15',date,mode,group,search);
    if(!exportExcel)return res.json(report);
    const wb=await generatePurchaseExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Purchase_Detail_${report.endDate}.xlsx"`);
    await wb.xlsx.write(res);res.end();
  }catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
}
app.get('/api/reports/purchase-detail',(req,res)=>purchaseDetailRoute(req,res,false));
app.get('/api/reports/purchase-detail/export',(req,res)=>purchaseDetailRoute(req,res,true));

const {getTransferInDetail,generateTransferInExcel}=require('./transferInDetailService');
async function transferInDetailRoute(req,res,exportExcel){
  try{
    const {locationId,date,mode,group,search,fromLocationId}=req.query;
    const report=await getTransferInDetail(await getPool(),locationId||'15',date,mode,group,search,fromLocationId);
    if(!exportExcel)return res.json(report);
    const wb=await generateTransferInExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Transfer_In_${report.endDate}.xlsx"`);
    await wb.xlsx.write(res);res.end();
  }catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
}
app.get('/api/reports/transfer-in-detail',(req,res)=>transferInDetailRoute(req,res,false));
app.get('/api/reports/transfer-in-detail/export',(req,res)=>transferInDetailRoute(req,res,true));

const {getSalesChallanDetail,generateSalesChallanExcel}=require('./salesChallanDetailService');
async function salesChallanDetailRoute(req,res,exportExcel){
  try{
    const {locationId,date,mode,group,search}=req.query;
    const report=await getSalesChallanDetail(await getPool(),locationId||'15',date,mode,group,search);
    if(!exportExcel)return res.json(report);
    const wb=await generateSalesChallanExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Sales_Challan_${report.endDate}.xlsx"`);
    await wb.xlsx.write(res);res.end();
  }catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
}
app.get('/api/reports/sales-challan-detail',(req,res)=>salesChallanDetailRoute(req,res,false));
app.get('/api/reports/sales-challan-detail/export',(req,res)=>salesChallanDetailRoute(req,res,true));

const {getSalesReturnDetail,generateSalesReturnExcel}=require('./salesReturnDetailService');
async function salesReturnDetailRoute(req,res,exportExcel){
  try{
    const {locationId,date,mode,group,search}=req.query;
    const report=await getSalesReturnDetail(await getPool(),locationId||'15',date,mode,group,search);
    if(!exportExcel)return res.json(report);
    const wb=await generateSalesReturnExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Sales_Return_${report.endDate}.xlsx"`);
    await wb.xlsx.write(res);res.end();
  }catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
}
app.get('/api/reports/sales-return-detail',(req,res)=>salesReturnDetailRoute(req,res,false));
app.get('/api/reports/sales-return-detail/export',(req,res)=>salesReturnDetailRoute(req,res,true));

// Production ledger uses stock journal type 73 and the shared quantity mappings.
app.get('/api/reports/production-detail', async (req,res) => {
  try {
    const {locationId,date,mode,group,search}=req.query;
    res.json(await getWastageDetailReport(await getPool(),locationId||'15',date,mode,group,search,73));
  } catch(err) {res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
});
app.get('/api/reports/production-detail/export', async (req,res) => {
  try {
    const {locationId,date,mode,group,search}=req.query;
    const report=await getWastageDetailReport(await getPool(),locationId||'15',date,mode,group,search,73);
    const workbook=await generateWastageDetailExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Production_Detail_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);
    await workbook.xlsx.write(res);res.end();
  } catch(err) {res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
});

const {getOpeningStockDetail,generateOpeningStockExcel}=require('./openingStockDetailService');
async function openingStockDetailRoute(req,res,exportExcel){
  try{
    const {locationId,date,group,search}=req.query;
    const report=await getOpeningStockDetail(await getPool(),locationId||'15',date,'day',group,search);
    if(!exportExcel)return res.json(report);
    const wb=await generateOpeningStockExcel(report);
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',`attachment; filename="Opening_Stock_${report.endDate}.xlsx"`);
    await wb.xlsx.write(res);res.end();
  }catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}
}
app.get('/api/reports/opening-stock-detail',(req,res)=>openingStockDetailRoute(req,res,false));
app.get('/api/reports/opening-stock-detail/export',(req,res)=>openingStockDetailRoute(req,res,true));

const {getFactoryReturns,generateFactoryReturnExcel}=require('./factoryReturnService');
async function factoryReturnsRoute(req,res,exportExcel){try{const report=await getFactoryReturns(await getPool(),req.query);if(!exportExcel)return res.json(report);const wb=await generateFactoryReturnExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Outlet_Factory_Return_${report.endDate}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/factory-returns',(req,res)=>factoryReturnsRoute(req,res,false));
app.get('/api/reports/factory-returns/export',(req,res)=>factoryReturnsRoute(req,res,true));

const {getOutletWastage,generateOutletWastageExcel}=require('./outletWastageService');
async function outletWastageRoute(req,res,exportExcel){try{const report=await getOutletWastage(await getPool(),req.query);if(!exportExcel)return res.json(report);const wb=await generateOutletWastageExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Outlet_Wastage_${report.endDate}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|outlet/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/outlet-wastage',(req,res)=>outletWastageRoute(req,res,false));
app.get('/api/reports/outlet-wastage/export',(req,res)=>outletWastageRoute(req,res,true));

const {getFactoryRecycle,generateFactoryRecycleExcel}=require('./factoryRecycleService');
async function factoryRecycleRoute(req,res,exportExcel){try{const report=await getFactoryRecycle(await getPool(),req.query);if(!exportExcel)return res.json(report);const wb=await generateFactoryRecycleExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Factory_Recycle_Wastage_${report.endDate}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/factory-recycle',(req,res)=>factoryRecycleRoute(req,res,false));
app.get('/api/reports/factory-recycle/export',(req,res)=>factoryRecycleRoute(req,res,true));

const {getFactorySummary,generateFactorySummaryExcel}=require('./factorySummaryService');
async function factorySummaryRoute(req,res,exportExcel){try{const report=await getFactorySummary(await getPool(),req.query);if(!exportExcel)return res.json(report);const wb=await generateFactorySummaryExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Factory_Summary_${report.date}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/factory-summary',(req,res)=>factorySummaryRoute(req,res,false));
app.get('/api/reports/factory-summary/export',(req,res)=>factorySummaryRoute(req,res,true));

const {getOutletSummary,generateOutletSummaryExcel}=require('./outletSummaryService');
async function outletSummaryRoute(req,res,exportExcel){try{const report=await getOutletSummary(await getPool(),req.query,summaryOutletScope(req));if(!exportExcel)return res.json(report);const wb=await generateOutletSummaryExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Outlet_Summary_${report.date}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/outlet-summary',(req,res)=>outletSummaryRoute(req,res,false));
app.get('/api/reports/outlet-summary/export',(req,res)=>outletSummaryRoute(req,res,true));

const {getFoodCost,generateFoodCostExcel}=require('./foodCostService');
async function foodCostRoute(req,res,exportExcel){try{const report=await getFoodCost(await getPool(),req.query);if(!exportExcel)return res.json(report);const wb=await generateFoodCostExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Food_Cost_${report.endDate}_${outletFileSuffix(report.locationId)}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/food-cost',(req,res)=>foodCostRoute(req,res,false));
app.get('/api/reports/food-cost/export',(req,res)=>foodCostRoute(req,res,true));

const {getDailyPurchase,generateDailyPurchaseExcel}=require('./dailyPurchaseService');
async function dailyPurchaseRoute(req,res,exportExcel){try{const report=await getDailyPurchase(await getPool(),{...req.query,period:'day'});if(!exportExcel)return res.json(report);const wb=await generateDailyPurchaseExcel(report);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Day_To_Day_Purchase_${report.endDate}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/daily-purchase',(req,res)=>dailyPurchaseRoute(req,res,false));
app.get('/api/reports/daily-purchase/export',(req,res)=>dailyPurchaseRoute(req,res,true));

app.get('/api/reports/monthly-purchase',async(req,res)=>{try{res.json(await getDailyPurchase(await getPool(),{...req.query,period:'month',metric:'rate'}));}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}});
app.get('/api/reports/monthly-purchase/export',async(req,res)=>{try{const r=await getDailyPurchase(await getPool(),{...req.query,period:'month',metric:'rate'});const wb=await generateDailyPurchaseExcel(r);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Monthly_Purchase_Rate_${r.endDate}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}});

const {getOutletChannelComparison,generateOutletChannelExcel}=require('./outletChannelComparisonService');
async function outletChannelRoute(req,res,exportExcel){try{const r=await getOutletChannelComparison(await getPool(),req.query,summaryOutletScope(req));if(!exportExcel)return res.json(r);const wb=await generateOutletChannelExcel(r);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Outlet_Channel_YoY_${r.date}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/outlet-channel-yoy',(req,res)=>outletChannelRoute(req,res,false));
app.get('/api/reports/outlet-channel-yoy/export',(req,res)=>outletChannelRoute(req,res,true));

const {getSalesSummary,generateSalesSummaryExcel}=require('./salesSummaryService');
async function salesSummaryRoute(req,res,exportExcel){try{const r=await getSalesSummary(await getPool(),req.query,summaryOutletScope(req));if(!exportExcel)return res.json(r);const wb=await generateSalesSummaryExcel(r);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="Sales_Summary_YoY_${r.date}.xlsx"`);await wb.xlsx.write(res);res.end();}catch(err){res.status(/invalid|select|comparison/i.test(err.message)?400:500).json({error:err.message});}}
app.get('/api/reports/sales-summary-yoy',(req,res)=>salesSummaryRoute(req,res,false));
app.get('/api/reports/sales-summary-yoy/export',(req,res)=>salesSummaryRoute(req,res,true));


app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

const frontendDist = path.join(__dirname, '../frontend/dist');
app.use(express.static(frontendDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(frontendDist, 'index.html'), err => {
    if (err) next();
  });
});

if (require.main === module) {
  if (process.env.NODE_ENV === 'production' &&
      !/^https?:\/\/[^/]+$/.test(process.env.APP_ORIGIN || '')) {
    throw new Error('Set APP_ORIGIN to the public origin.');
  }
  const HOST = process.env.HOST || '0.0.0.0';
  app.listen(PORT, HOST, () => console.log(`Bikaner Elite Dashboard API listening on ${HOST}:${PORT}`));
}

module.exports = app;
