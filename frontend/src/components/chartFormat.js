export const colors = [
  'var(--chart-current)', 'var(--chart-previous)', '#978245', '#8b6bb3',
  '#3574b9', '#7755a4', '#d9822b', '#dc524d', '#d3941f', '#c64c45', '#16838a', '#b95231',
  '#2563eb', '#0891b2', '#06b6d4', '#38bdf8', '#0f766e', '#14b8a6',
  '#7c3aed', '#a855f7', '#c026d3', '#db2777', '#e11d48', '#f43f5e',
];
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const format = (value, unit) => !Number.isFinite(value) ? '—' :
  unit === 'pp' ? `${numberFormat.format(value)} pp` : unit === '%' ? `${numberFormat.format(value)}%` : unit === 'INR' ? `₹${numberFormat.format(value)}` : unit?.startsWith('INR / ') ? `₹${numberFormat.format(value)} / ${unit.slice(6)}` : numberFormat.format(value);
