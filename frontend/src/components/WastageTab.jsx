import { reportFetch } from '../auth/api';
import React, { useState, useEffect } from 'react';
import {
  Trash2,
  AlertTriangle,
  Flame,
  TrendingDown,
  FileSpreadsheet,
  Download,
  Building2,
  Calendar,
  Layers,
  ThermometerSnowflake,
  Clock,
  CheckCircle2
} from 'lucide-react';

export default function WastageTab({ startDate, endDate, locationId, locations = [] }) {
  const [overview, setOverview] = useState(null);
  const [outletWastage, setOutletWastage] = useState([]);
  const [dailyTrend, setDailyTrend] = useState([]);
  const [topWasted, setTopWasted] = useState([]);
  const [reasons, setReasons] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchWastageData = async () => {
    setLoading(true);
    try {
      const locParam = locationId ? `&locationId=${locationId}` : '';
      const baseParams = `startDate=${startDate}&endDate=${endDate}${locParam}`;

      const [ovRes, outRes, trendRes, topRes, reasRes] = await Promise.all([
        reportFetch(`/api/wastage/overview?${baseParams}`).then(r => r.json()),
        reportFetch(`/api/wastage/outlets?startDate=${startDate}&endDate=${endDate}`).then(r => r.json()),
        reportFetch(`/api/wastage/trend?${baseParams}`).then(r => r.json()),
        reportFetch(`/api/wastage/top-products?${baseParams}&limit=12`).then(r => r.json()),
        reportFetch(`/api/wastage/reasons?${baseParams}`).then(r => r.json()),
      ]);

      setOverview(ovRes);
      setOutletWastage(outRes);
      setDailyTrend(trendRes);
      setTopWasted(topRes);
      setReasons(reasRes);
    } catch (err) {
      console.error('Failed to load wastage data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWastageData();
  }, [startDate, endDate, locationId]);

  // Export Wastage CSV
  const handleExportCSV = async () => {
    try {
      const locParam = locationId ? `&locationId=${locationId}` : '';
      const res = await reportFetch(`/api/reports/detailed?type=wastage-audit&startDate=${startDate}&endDate=${endDate}${locParam}`);
      const data = await res.json();
      if (!data || data.length === 0) return;

      const headers = Object.keys(data[0]);
      const csvRows = [
        headers.join(','),
        ...data.map(row =>
          headers.map(field => {
            const val = row[field] === null || row[field] === undefined ? '' : row[field];
            return `"${String(val).replace(/"/g, '""')}"`;
          }).join(',')
        )
      ];

      const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Bikaner_Elite_Wastage_Audit_${startDate}_to_${endDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.error('Failed to export wastage CSV:', e);
    }
  };

  const formatCurrency = (val) => {
    if (!val) return '₹0';
    if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
    return `₹${Math.round(val).toLocaleString()}`;
  };

  const maxLocCost = Math.max(...outletWastage.map(o => o.costLoss), 1);
  const totalReasonCost = reasons.reduce((s, r) => s + (Number(r.costLoss) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* 1. Header Banner & Action */}
      <div className="dashboard-card" style={{ padding: '1.25rem', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08), rgba(245, 158, 11, 0.05))' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#EF4444', padding: '0.4rem', borderRadius: '8px' }}>
                <Trash2 size={20} />
              </div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Wastage, Spoilage & Shrinkage Monitoring</h2>
              <span className="badge badge-gold" style={{ fontSize: '0.72rem' }}>
                Stock Journal Audit (Type 238)
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              Real-time audit of perishable discards, expired bakery/sweets, night closing wastage, and cold storage damages.
            </p>
          </div>

          <button className="btn-primary" onClick={handleExportCSV}>
            <Download size={16} /> Export Wastage Audit CSV
          </button>
        </div>
      </div>

      {/* 2. Wastage KPI Metric Cards */}
      <div className="kpi-grid">
        {/* Cost Loss */}
        <div className="kpi-card">
          <div className="kpi-header">
            <span className="kpi-title">Direct Cost Loss (Purchase Cost)</span>
            <div className="kpi-icon rose">
              <TrendingDown size={18} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: '#EF4444' }}>
            {overview ? formatCurrency(overview.totalCostLoss) : '...'}
          </div>
          <div className="kpi-subtext">
            <span>₹{overview ? overview.totalCostLoss.toLocaleString() : 0} purchase/production cost</span>
          </div>
        </div>

        {/* Lost Counter Revenue */}
        <div className="kpi-card">
          <div className="kpi-header">
            <span className="kpi-title">Lost Retail Counter Revenue</span>
            <div className="kpi-icon gold">
              <Flame size={18} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent-gold)' }}>
            {overview ? formatCurrency(overview.totalRetailLoss) : '...'}
          </div>
          <div className="kpi-subtext">
            <span>Potential retail sales forfeited</span>
          </div>
        </div>

        {/* Wasted Quantity */}
        <div className="kpi-card">
          <div className="kpi-header">
            <span className="kpi-title">Discarded Stock Volume</span>
            <div className="kpi-icon cyan">
              <Layers size={18} />
            </div>
          </div>
          <div className="kpi-value">
            {overview ? `${overview.totalQty.toLocaleString()}` : '...'}
          </div>
          <div className="kpi-subtext">
            <span>Kgs / Pieces discarded</span>
          </div>
        </div>

        {/* Wastage-to-Sales Ratio */}
        <div className="kpi-card">
          <div className="kpi-header">
            <span className="kpi-title">Wastage / Sales Ratio</span>
            <div className="kpi-icon emerald">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent-emerald)' }}>
            {overview ? `${overview.wastageRatioPct}%` : '...'}
          </div>
          <div className="kpi-subtext">
            <span className="badge badge-emerald" style={{ fontSize: '0.7rem' }}>
              ✓ Healthy (&lt; 1.0% Target)
            </span>
          </div>
        </div>
      </div>

      {/* 3. Charts: Outlet Comparison & Wastage Reasons */}
      <div className="charts-grid-equal">
        {/* Outlet Wastage Ranking */}
        <div className="dashboard-card">
          <div className="card-title-bar">
            <div>
              <div className="card-title">
                <Building2 size={18} style={{ color: '#EF4444' }} />
                Wastage Cost by Store Location
              </div>
              <div className="card-subtitle">
                Branches ranked by total monetary loss from discarded goods
              </div>
            </div>
          </div>

          <div className="outlet-rank-list">
            {outletWastage.map((o, idx) => {
              const widthPct = Math.max((o.costLoss / maxLocCost) * 100, 2);

              return (
                <div key={o.LocationID} className="outlet-rank-item">
                  <div className="outlet-rank-header">
                    <span className="outlet-name">
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>#{idx + 1}</span>
                      {o.LocationName}
                      <span className="outlet-tag">{o.LocationCode}</span>
                    </span>
                    <span className="outlet-metrics">
                      <strong style={{ color: '#EF4444' }}>₹{o.costLoss.toLocaleString()}</strong>
                      <span style={{ margin: '0 0.35rem', color: 'var(--text-muted)' }}>•</span>
                      <span>{o.totalQty.toLocaleString()} qty</span>
                      <span style={{ margin: '0 0.35rem', color: 'var(--text-muted)' }}>•</span>
                      <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>{o.wastageShare}%</span>
                    </span>
                  </div>
                  <div className="outlet-progress-bg">
                    <div
                      className="outlet-progress-fill"
                      style={{
                        width: `${widthPct}%`,
                        background: 'linear-gradient(90deg, #EF4444, #F59E0B)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Reasons / Cause Breakdown */}
        <div className="dashboard-card">
          <div className="card-title-bar">
            <div>
              <div className="card-title">
                <AlertTriangle size={18} style={{ color: 'var(--accent-gold)' }} />
                Wastage Causes & Root Reason Analysis
              </div>
              <div className="card-subtitle">
                Categorized from store supervisor audit vouchers
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {reasons.map((r, i) => {
              const share = totalReasonCost > 0 ? Math.round((r.costLoss / totalReasonCost) * 100) : 0;
              const icon =
                r.ReasonCategory.includes('Cold') ? <ThermometerSnowflake size={16} style={{ color: '#06B6D4' }} /> :
                r.ReasonCategory.includes('Night') ? <Clock size={16} style={{ color: '#F59E0B' }} /> :
                r.ReasonCategory.includes('Expire') ? <AlertTriangle size={16} style={{ color: '#EF4444' }} /> :
                <Trash2 size={16} style={{ color: '#94A3B8' }} />;

              return (
                <div key={i} className="payment-card" style={{ padding: '0.85rem 1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, fontSize: '0.85rem' }}>
                      {icon}
                      <span>{r.ReasonCategory}</span>
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text-primary)' }}>
                      ₹{Math.round(r.costLoss).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <span>{r.incidentCount} logged incidents • {Math.round(r.totalQty)} qty</span>
                    <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>{share}% of loss</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Top Wasted Items Table */}
      <div className="dashboard-card">
        <div className="card-title-bar">
          <div>
            <div className="card-title">
              <TrendingDown size={18} style={{ color: '#EF4444' }} />
              Top Discarded & Spoiled Products (Highest Financial Loss)
            </div>
            <div className="card-subtitle">
              Sweets, milk items, cakes, and kitchen bases with short shelf-life
            </div>
          </div>
        </div>

        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Product Name</th>
                <th>Department</th>
                <th className="num-cell">Qty Discarded</th>
                <th className="num-cell">Purchase Cost Loss</th>
                <th className="num-cell">Retail Revenue Lost</th>
                <th className="num-cell">Incidents</th>
              </tr>
            </thead>
            <tbody>
              {topWasted.map((p, idx) => (
                <tr key={p.ProductID || idx}>
                  <td style={{ fontWeight: 700, color: '#EF4444' }}>#{idx + 1}</td>
                  <td style={{ fontWeight: 600 }}>{p.ProductName}</td>
                  <td>
                    <span className="badge badge-gold">{p.DepartmentName}</span>
                  </td>
                  <td className="num-cell">{Math.round(p.totalQty * 100) / 100}</td>
                  <td className="num-cell" style={{ color: '#EF4444', fontWeight: 700 }}>
                    ₹{Math.round(p.costLoss).toLocaleString()}
                  </td>
                  <td className="num-cell" style={{ color: 'var(--accent-gold)' }}>
                    ₹{Math.round(p.retailLoss).toLocaleString()}
                  </td>
                  <td className="num-cell">{p.logCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
