export const colors = ['var(--chart-current)', 'var(--chart-previous)', '#978245', '#8b6bb3'];
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const format = (value, unit) => !Number.isFinite(value) ? '—' :
  unit === 'pp' ? `${numberFormat.format(value)} pp` : unit === '%' ? `${numberFormat.format(value)}%` : unit === 'INR' ? `₹${numberFormat.format(value)}` : numberFormat.format(value);
