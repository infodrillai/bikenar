import React, { useState } from 'react';

export default function HourlyRushChart({ data = [] }) {
  const [hoverHour, setHoverHour] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="loading-box">
        <p>No hourly data available</p>
      </div>
    );
  }

  // Filter only active hours (e.g. 6 AM to 11 PM) or all 24
  const displayHours = data.filter(d => d.hour >= 6 && d.hour <= 23);
  const maxBills = Math.max(...displayHours.map(d => d.billCount), 1);

  return (
    <div style={{ position: 'relative' }}>
      <div className="hourly-bar-chart">
        {displayHours.map((d) => {
          const heightPct = Math.max((d.billCount / maxBills) * 100, 3);
          const isPeak = d.billCount === maxBills;

          return (
            <div
              key={d.hour}
              className={`hourly-bar-col ${isPeak ? 'peak' : ''}`}
              onMouseEnter={() => setHoverHour(d)}
              onMouseLeave={() => setHoverHour(null)}
            >
              <div
                className="hourly-bar-fill"
                style={{ height: `${heightPct}%` }}
              />
              <span className="hourly-label">
                {d.hour % 2 === 0 ? d.label.replace(' ', '') : ''}
              </span>
            </div>
          );
        })}
      </div>

      {/* Hover Tooltip */}
      {hoverHour && (
        <div
          className="chart-tooltip"
          style={{
            top: '-15px',
            left: '50%',
            transform: 'translateX(-50%)',
          }}
        >
          <strong>{hoverHour.label} Rush</strong>: {hoverHour.billCount.toLocaleString()} Bills | ₹{hoverHour.totalRevenue.toLocaleString()} (ATV: ₹{hoverHour.avgTicketSize})
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.85rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        <span>🌅 Morning (7 AM - 10 AM)</span>
        <span>🍽️ Lunch Rush (1 PM - 3 PM)</span>
        <span>🔥 Peak Evening (6 PM - 9 PM)</span>
      </div>
    </div>
  );
}
