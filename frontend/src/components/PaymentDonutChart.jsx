import React, { useState } from 'react';

const PALETTE = [
  '#F59E0B', // Gold - Cash
  '#10B981', // Emerald - UPI / Paytm
  '#EF4444', // Red - Zomato / Swiggy
  '#6366F1', // Indigo - Credit Card
  '#06B6D4', // Cyan - Credit Sale
  '#A855F7', // Purple - Other
];

export default function PaymentDonutChart({ data = {} }) {
  const [hovered, setHovered] = useState(null);
  const categories = data.categories || [];
  const total = categories.reduce((sum, c) => sum + (c.amount || 0), 0);

  if (total === 0 || categories.length === 0) {
    return <div className="loading-box"><p>No payment breakdown available</p></div>;
  }

  // Calculate SVG arc segments for Donut chart
  const size = 200;
  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulated = 0;
  const slices = categories.map((cat, i) => {
    const fraction = cat.amount / total;
    const strokeDasharray = `${fraction * circumference} ${circumference}`;
    const strokeDashoffset = -accumulated * circumference;
    accumulated += fraction;
    return {
      ...cat,
      fraction,
      percentage: Math.round(fraction * 1000) / 10,
      strokeDasharray,
      strokeDashoffset,
      color: PALETTE[i % PALETTE.length],
    };
  });

  const formatAmount = (amt) => {
    if (amt >= 10000000) return `₹${(amt / 10000000).toFixed(2)} Cr`;
    if (amt >= 100000) return `₹${(amt / 100000).toFixed(2)} L`;
    return `₹${Math.round(amt).toLocaleString()}`;
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.5rem', justifyContent: 'center' }}>
      {/* SVG Donut */}
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-input)"
            strokeWidth={strokeWidth}
          />
          {slices.map((slice, i) => (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth={strokeWidth}
              strokeDasharray={slice.strokeDasharray}
              strokeDashoffset={slice.strokeDashoffset}
              strokeLinecap="round"
              style={{
                transform: 'rotate(-90deg)',
                transformOrigin: '50% 50%',
                transition: 'stroke-width 0.2s, filter 0.2s',
                cursor: 'pointer',
                filter: hovered === slice.name ? 'brightness(1.2)' : 'none',
              }}
              onMouseEnter={() => setHovered(slice.name)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
        </svg>

        {/* Center label */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            {hovered || 'Total MOP'}
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
            {hovered
              ? `${slices.find(s => s.name === hovered)?.percentage || 0}%`
              : formatAmount(total)}
          </div>
        </div>
      </div>

      {/* Legend Grid */}
      <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {slices.map((slice, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.8rem',
              padding: '0.25rem 0.4rem',
              borderRadius: '6px',
              background: hovered === slice.name ? 'var(--bg-input)' : 'transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={() => setHovered(slice.name)}
            onMouseLeave={() => setHovered(null)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '50%',
                  backgroundColor: slice.color,
                  display: 'inline-block',
                }}
              />
              <span style={{ color: 'var(--text-secondary)' }}>{slice.name}</span>
            </div>
            <div style={{ fontFamily: 'var(--font-mono)' }}>
              <strong>{formatAmount(slice.amount)}</strong>
              <span style={{ marginLeft: '0.4rem', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                ({slice.percentage}%)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
