import React, { useState } from 'react';

export default function SalesTrendChart({ data = [] }) {
  const [metric, setMetric] = useState('totalRevenue'); // 'totalRevenue' | 'billCount' | 'avgTicketSize'
  const [hoverIndex, setHoverIndex] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="loading-box">
        <p>No sales trend data available for this range</p>
      </div>
    );
  }

  const values = data.map(d => Number(d[metric]) || 0);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);

  const height = 220;
  const width = 650;
  const paddingX = 40;
  const paddingY = 25;

  const points = data.map((d, i) => {
    const x = paddingX + (i / Math.max(data.length - 1, 1)) * (width - paddingX * 2);
    const y = height - paddingY - ((Number(d[metric]) - minVal) / (maxVal - minVal || 1)) * (height - paddingY * 2);
    return { x, y, data: d };
  });

  const pathD = points.reduce((acc, p, i) => {
    return i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
  }, '');

  const areaD = pathD
    ? `${pathD} L ${points[points.length - 1].x} ${height - paddingY} L ${points[0].x} ${height - paddingY} Z`
    : '';

  const formatVal = (val) => {
    if (metric === 'totalRevenue') {
      if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} Cr`;
      if (val >= 100000) return `₹${(val / 100000).toFixed(2)} L`;
      return `₹${Math.round(val).toLocaleString()}`;
    }
    if (metric === 'avgTicketSize') return `₹${Math.round(val)}`;
    return Math.round(val).toLocaleString();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem', gap: '0.4rem' }}>
        <button
          className={`btn-preset ${metric === 'totalRevenue' ? 'active' : ''}`}
          onClick={() => setMetric('totalRevenue')}
        >
          Revenue
        </button>
        <button
          className={`btn-preset ${metric === 'billCount' ? 'active' : ''}`}
          onClick={() => setMetric('billCount')}
        >
          Bills
        </button>
        <button
          className={`btn-preset ${metric === 'avgTicketSize' ? 'active' : ''}`}
          onClick={() => setMetric('avgTicketSize')}
        >
          Avg Bill
        </button>
      </div>

      <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        >
          <defs>
            <linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
            const y = paddingY + pct * (height - paddingY * 2);
            const val = maxVal - pct * (maxVal - minVal);
            return (
              <g key={i}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={width - paddingX}
                  y2={y}
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeDasharray="4 4"
                />
                <text
                  x={paddingX - 8}
                  y={y + 4}
                  fill="var(--text-muted)"
                  fontSize="9"
                  fontFamily="var(--font-mono)"
                  textAnchor="end"
                >
                  {formatVal(val)}
                </text>
              </g>
            );
          })}

          {/* Area Fill */}
          <path d={areaD} fill="url(#trendGradient)" />

          {/* Line Stroke */}
          <path
            d={pathD}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Points */}
          {points.map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={hoverIndex === i ? 6 : 3.5}
              fill="#F59E0B"
              stroke="#090D16"
              strokeWidth="2"
              style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
              onMouseEnter={() => setHoverIndex(i)}
              onMouseLeave={() => setHoverIndex(null)}
            />
          ))}

          {/* X Axis Labels */}
          {points.filter((_, i) => i === 0 || i === Math.floor(points.length / 2) || i === points.length - 1).map((p, i) => (
            <text
              key={i}
              x={p.x}
              y={height - 6}
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="var(--font-mono)"
              textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
            >
              {p.data.saleDate}
            </text>
          ))}
        </svg>

        {/* Hover Tooltip */}
        {hoverIndex !== null && points[hoverIndex] && (
          <div
            className="chart-tooltip"
            style={{
              left: `${(points[hoverIndex].x / width) * 100}%`,
              top: `${(points[hoverIndex].y / height) * 100 - 15}%`,
              transform: 'translate(-50%, -100%)',
            }}
          >
            <div><strong>{points[hoverIndex].data.saleDate}</strong></div>
            <div>Revenue: ₹{Number(points[hoverIndex].data.totalRevenue).toLocaleString()}</div>
            <div>Invoices: {Number(points[hoverIndex].data.billCount).toLocaleString()}</div>
            <div>Avg Ticket: ₹{Math.round(Number(points[hoverIndex].data.avgTicketSize))}</div>
          </div>
        )}
      </div>
    </div>
  );
}
