import React from 'react';

export default function OutletComparisonChart({ data = [], onSelectOutlet }) {
  if (!data || data.length === 0) {
    return <div className="loading-box"><p>No outlet data available</p></div>;
  }

  // Filter out zero-revenue entries or root if not needed, sorted by totalRevenue
  const outlets = [...data].sort((a, b) => b.totalRevenue - a.totalRevenue);
  const maxRev = Math.max(...outlets.map(o => o.totalRevenue), 1);

  const formatRevenue = (rev) => {
    if (rev >= 10000000) return `₹${(rev / 10000000).toFixed(2)} Cr`;
    if (rev >= 100000) return `₹${(rev / 100000).toFixed(2)} L`;
    return `₹${Math.round(rev).toLocaleString()}`;
  };

  return (
    <div className="outlet-rank-list">
      {outlets.map((outlet, idx) => {
        const widthPct = Math.max((outlet.totalRevenue / maxRev) * 100, 2);

        return (
          <div
            key={outlet.LocationID}
            className="outlet-rank-item"
            style={{ cursor: onSelectOutlet ? 'pointer' : 'default' }}
            onClick={() => onSelectOutlet && onSelectOutlet(outlet.LocationID)}
            title="Click to filter by this outlet"
          >
            <div className="outlet-rank-header">
              <span className="outlet-name">
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>#{idx + 1}</span>
                {outlet.LocationName}
                <span className="outlet-tag">{outlet.LocationCode}</span>
              </span>
              <span className="outlet-metrics">
                <strong>{formatRevenue(outlet.totalRevenue)}</strong>
                <span style={{ margin: '0 0.35rem', color: 'var(--text-muted)' }}>•</span>
                <span>{outlet.billCount.toLocaleString()} bills</span>
                <span style={{ margin: '0 0.35rem', color: 'var(--text-muted)' }}>•</span>
                <span style={{ color: 'var(--accent-emerald)', fontWeight: 600 }}>{outlet.revenueShare}%</span>
              </span>
            </div>
            <div className="outlet-progress-bg">
              <div
                className="outlet-progress-fill"
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
