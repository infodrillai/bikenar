import { reportFetch } from '../auth/api';
import React, { useState, useEffect } from 'react';
import { Download, Printer, Search, RefreshCw, FileText } from 'lucide-react';

export default function DetailedReportsTab({ startDate, endDate, locationId, locations = [] }) {
  const [reportType, setReportType] = useState('outlet-summary');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchReport = async () => {
    setLoading(true);
    try {
      const locParam = locationId ? `&locationId=${locationId}` : '';
      const res = await reportFetch(`/api/reports/detailed?type=${reportType}&startDate=${startDate}&endDate=${endDate}${locParam}`);
      const json = await res.json();
      setData(json || []);
    } catch (err) {
      console.error('Failed to load report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType, startDate, endDate, locationId]);

  // Export to CSV
  const handleExportCSV = () => {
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
    link.setAttribute('download', `Bikaner_Elite_${reportType}_${startDate}_to_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  // Filter rows
  const filteredData = data.filter(row => {
    if (!searchQuery) return true;
    return Object.values(row).some(val =>
      String(val).toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const headers = data.length > 0 ? Object.keys(data[0]) : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Report Controls */}
      <div className="dashboard-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          {/* Report Type Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
              Report Type:
            </span>
            <button
              className={`btn-preset ${reportType === 'outlet-summary' ? 'active' : ''}`}
              onClick={() => setReportType('outlet-summary')}
            >
              Outlet Summary
            </button>
            <button
              className={`btn-preset ${reportType === 'daily-sales' ? 'active' : ''}`}
              onClick={() => setReportType('daily-sales')}
            >
              Daily Sales Audit
            </button>
            <button
              className={`btn-preset ${reportType === 'product-sales' ? 'active' : ''}`}
              onClick={() => setReportType('product-sales')}
            >
              Top Product Sales
            </button>
            <button
              className={`btn-preset ${reportType === 'wastage-audit' ? 'active' : ''}`}
              onClick={() => setReportType('wastage-audit')}
            >
              Wastage & Spoilage Audit
            </button>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search rows..."
                className="custom-input"
                style={{ paddingLeft: '2.2rem', width: '180px' }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <button className="btn-primary" onClick={handleExportCSV} title="Download CSV spreadsheet">
              <Download size={16} /> Export CSV
            </button>

            <button className="btn-icon" onClick={handlePrint} title="Print report">
              <Printer size={16} />
            </button>

            <button className="btn-icon" onClick={fetchReport} title="Refresh data">
              <RefreshCw size={16} className={loading ? 'spinner' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* Report Table */}
      <div className="dashboard-card">
        <div className="card-title-bar">
          <div>
            <div className="card-title">
              <FileText size={18} style={{ color: 'var(--accent-gold)' }} />
              {reportType === 'outlet-summary' && 'Outlet Sales Summary Report'}
              {reportType === 'daily-sales' && 'Daily Sales & Invoicing Audit Report'}
              {reportType === 'product-sales' && 'Product Sales Performance Report'}
              {reportType === 'wastage-audit' && 'Wastage, Spoilage & Discard Audit Report'}
            </div>
            <div className="card-subtitle">
              Period: {startDate} to {endDate} • {filteredData.length} records found
            </div>
          </div>
        </div>

        {loading ? (
          <div className="loading-box">
            <div className="spinner" />
            <p>Querying SQL Server FR8HODB...</p>
          </div>
        ) : filteredData.length === 0 ? (
          <div className="loading-box">
            <p>No matching records found for this period</p>
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  {headers.map(h => (
                    <th key={h} className={typeof data[0][h] === 'number' ? 'num-cell' : ''}>
                      {h.replace(/([A-Z])/g, ' $1').trim()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredData.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {headers.map(h => {
                      const val = row[h];
                      const isNum = typeof val === 'number';
                      let formatted = val;

                      if (isNum) {
                        if (h.toLowerCase().includes('revenue') || h.toLowerCase().includes('tax') || h.toLowerCase().includes('amount') || h.toLowerCase().includes('ticket') || h.toLowerCase().includes('subtotal')) {
                          formatted = `₹${Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                        } else {
                          formatted = Number(val).toLocaleString();
                        }
                      }

                      return (
                        <td key={h} className={isNum ? 'num-cell' : ''}>
                          {formatted}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
