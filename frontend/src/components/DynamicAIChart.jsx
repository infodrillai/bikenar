import React, { useState } from 'react';
import { BarChart3, LineChart, PieChart, Table as TableIcon } from 'lucide-react';

const PALETTE = [
  '#F59E0B', // Amber Gold
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#06B6D4', // Cyan
  '#EF4444', // Rose Red
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#14B8A6', // Teal
  '#F97316', // Orange
];

export default function DynamicAIChart({ data = [], initialConfig = null }) {
  if (!data || data.length === 0) return null;

  const first = data[0];
  const keys = Object.keys(first);

  // Auto-detect numeric and label keys
  const numKeys = keys.filter(k => typeof first[k] === 'number');
  const labelKeys = keys.filter(k => typeof first[k] === 'string' || typeof first[k] === 'number');

  const defaultValKey = numKeys.find(k => /revenue|amount|cost|loss|sales|total|qty|count|ticket/i.test(k)) || numKeys[0];
  const defaultLabelKey = labelKeys.find(k => /name|outlet|product|item|mop|date|hour|reason|category/i.test(k)) || labelKeys[0];

  const [activeType, setActiveType] = useState(initialConfig?.type || (data.length <= 6 ? 'bar' : 'bar'));
  const [valKey, setValKey] = useState(initialConfig?.valueKey || defaultValKey);
  const [labelKey, setLabelKey] = useState(initialConfig?.labelKey || defaultLabelKey);
  const [hoveredItem, setHoveredItem] = useState(null);

  if (!valKey || !labelKey) return null;

  const values = data.map(d => Number(d[valKey]) || 0);
  const maxVal = Math.max(...values, 1);
  const totalVal = values.reduce((s, v) => s + v, 0);

  const formatNumber = (num) => {
    if (typeof num !== 'number') return num;
    const isCurrency = /revenue|amount|cost|loss|sales|price|ticket|subtotal/i.test(valKey);
    const prefix = isCurrency ? '₹' : '';
    if (num >= 10000000) return `${prefix}${(num / 10000000).toFixed(2)} Cr`;
    if (num >= 100000) return `${prefix}${(num / 100000).toFixed(2)} L`;
    return `${prefix}${Math.round(num).toLocaleString()}`;
  };

  // Render Horizontal / Ranked Bar Chart
  const renderBarChart = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', padding: '0.5rem 0' }}>
      {data.slice(0, 12).map((item, idx) => {
        const val = Number(item[valKey]) || 0;
        const widthPct = Math.max((val / maxVal) * 100, 2);
        const sharePct = totalVal > 0 ? Math.round((val / totalVal) * 1000) / 10 : 0;
        const color = PALETTE[idx % PALETTE.length];

        return (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>#{idx + 1}</span>
                {String(item[labelKey] ?? 'N/A')}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                <strong style={{ color }}>{formatNumber(val)}</strong>
                <span style={{ marginLeft: '0.4rem', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                  ({sharePct}%)
                </span>
              </span>
            </div>
            <div style={{ width: '100%', height: '8px', background: 'var(--bg-card-solid)', borderRadius: '9999px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${widthPct}%`,
                  borderRadius: '9999px',
                  background: `linear-gradient(90deg, ${color}, #F59E0B)`,
                  transition: 'width 0.4s ease-out'
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );

  // Render Line / Area Trend Chart
  const renderLineChart = () => {
    const height = 180;
    const width = 580;
    const paddingX = 35;
    const paddingY = 20;

    const points = data.slice(0, 30).map((d, i, arr) => {
      const x = paddingX + (i / Math.max(arr.length - 1, 1)) * (width - paddingX * 2);
      const val = Number(d[valKey]) || 0;
      const y = height - paddingY - (val / maxVal) * (height - paddingY * 2);
      return { x, y, data: d, val };
    });

    const pathD = points.reduce((acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`), '');
    const areaD = pathD ? `${pathD} L ${points[points.length - 1].x} ${height - paddingY} L ${points[0].x} ${height - paddingY} Z` : '';

    return (
      <div style={{ position: 'relative', width: '100%', overflowX: 'auto', padding: '0.5rem 0' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
          <defs>
            <linearGradient id="aiTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366F1" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 0.5, 1].map((pct, i) => {
            const y = paddingY + pct * (height - paddingY * 2);
            const val = maxVal - pct * maxVal;
            return (
              <g key={i}>
                <line x1={paddingX} y1={y} x2={width - paddingX} y2={y} stroke="rgba(255, 255, 255, 0.08)" strokeDasharray="3 3" />
                <text x={paddingX - 6} y={y + 3} fill="var(--text-muted)" fontSize="8" fontFamily="var(--font-mono)" textAnchor="end">
                  {formatNumber(val)}
                </text>
              </g>
            );
          })}

          <path d={areaD} fill="url(#aiTrendGrad)" />
          <path d={pathD} fill="none" stroke="#6366F1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

          {points.map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={hoveredItem === i ? 5 : 3}
              fill="#F59E0B"
              stroke="#090D16"
              strokeWidth="2"
              style={{ cursor: 'pointer', transition: 'r 0.15s ease' }}
              onMouseEnter={() => setHoveredItem(i)}
              onMouseLeave={() => setHoveredItem(null)}
            />
          ))}
        </svg>

        {hoveredItem !== null && points[hoveredItem] && (
          <div
            className="chart-tooltip"
            style={{
              left: `${(points[hoveredItem].x / width) * 100}%`,
              top: '5px',
              transform: 'translateX(-50%)'
            }}
          >
            <strong>{String(points[hoveredItem].data[labelKey])}</strong>: {formatNumber(points[hoveredItem].val)}
          </div>
        )}
      </div>
    );
  };

  // Render Donut Chart
  const renderDonutChart = () => {
    const size = 160;
    const strokeWidth = 24;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;

    let accumulated = 0;
    const topSlices = data.slice(0, 6);
    const slices = topSlices.map((item, i) => {
      const val = Number(item[valKey]) || 0;
      const fraction = totalVal > 0 ? val / totalVal : 0;
      const strokeDasharray = `${fraction * circumference} ${circumference}`;
      const strokeDashoffset = -accumulated * circumference;
      accumulated += fraction;

      return {
        label: String(item[labelKey] ?? 'N/A'),
        val,
        percentage: Math.round(fraction * 1000) / 10,
        strokeDasharray,
        strokeDashoffset,
        color: PALETTE[i % PALETTE.length],
      };
    });

    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '1.25rem', padding: '0.5rem 0' }}>
        <div style={{ position: 'relative', width: size, height: size }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--bg-card-solid)" strokeWidth={strokeWidth} />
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
                style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
              />
            ))}
          </svg>
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', pointerEvents: 'none' }}>
            <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Total</div>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{formatNumber(totalVal)}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flex: 1, minWidth: '160px' }}>
          {slices.map((slice, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: slice.color, display: 'inline-block' }} />
                <span style={{ color: 'var(--text-secondary)' }}>{slice.label}</span>
              </div>
              <span style={{ fontFamily: 'var(--font-mono)' }}>
                <strong>{formatNumber(slice.val)}</strong> ({slice.percentage}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{
      marginTop: '0.85rem',
      padding: '0.85rem 1rem',
      background: 'var(--bg-card-solid)',
      borderRadius: '10px',
      border: '1px solid var(--border-subtle)'
    }}>
      {/* Chart Header & Type Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-gold)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <BarChart3 size={14} /> AI Visual Dashboard
        </span>

        <div style={{ display: 'flex', gap: '0.3rem' }}>
          <button
            className={`btn-preset ${activeType === 'bar' ? 'active' : ''}`}
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            onClick={() => setActiveType('bar')}
            title="Bar Chart View"
          >
            <BarChart3 size={12} /> Bar
          </button>
          <button
            className={`btn-preset ${activeType === 'line' ? 'active' : ''}`}
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            onClick={() => setActiveType('line')}
            title="Trend Line View"
          >
            <LineChart size={12} /> Trend
          </button>
          <button
            className={`btn-preset ${activeType === 'donut' ? 'active' : ''}`}
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            onClick={() => setActiveType('donut')}
            title="Donut Distribution View"
          >
            <PieChart size={12} /> Donut
          </button>
        </div>
      </div>

      {/* Mini-Dashboard Stat Pills */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
        gap: '0.5rem',
        marginBottom: '0.85rem',
        padding: '0.5rem',
        background: 'var(--bg-card)',
        borderRadius: '8px',
        border: '1px solid var(--border-subtle)'
      }}>
        <div style={{ padding: '0.25rem 0.5rem' }}>
          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total {valKey}</div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-gold)', fontFamily: 'var(--font-mono)' }}>{formatNumber(totalVal)}</div>
        </div>
        <div style={{ padding: '0.25rem 0.5rem' }}>
          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Average</div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent-emerald)', fontFamily: 'var(--font-mono)' }}>{formatNumber(totalVal / Math.max(data.length, 1))}</div>
        </div>
        <div style={{ padding: '0.25rem 0.5rem' }}>
          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Top Performer</div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {data[0] ? String(data[0][labelKey] ?? 'N/A') : '-'}
          </div>
        </div>
        <div style={{ padding: '0.25rem 0.5rem' }}>
          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Dataset</div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{data.length} records</div>
        </div>
      </div>

      {/* Chart Body */}
      {activeType === 'bar' && renderBarChart()}
      {activeType === 'line' && renderLineChart()}
      {activeType === 'donut' && renderDonutChart()}
    </div>
  );
}
