import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { colors, format } from './chartFormat';

const compactFormat = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const axisFormat = (value, unit) => unit === '%' ? format(value, unit) : compactFormat.format(value);
const axis = { axisLine: false, tickLine: false, tick: { fill: 'var(--text-secondary)', fontSize: 11 } };

const periodTick = label => label.replace(/^([A-Za-z]{3})[A-Za-z]+-(20)(\d{2})(?: \(Live\))?$/, "$1 ’$3");
const categoryTick = label => String(label).length > 19 ? `${String(label).slice(0, 18)}…` : label;

export default function ChartPlot({ model }) {
  const { rows, labels, type, unit, title, seriesColors, stackBySign, domain, syncId, xLabel } = model;
  const isLine = type === 'line' && (rows.length > 1 || xLabel);
  const signedColumn = type === 'signed-column';
  const isColumn = type === 'column' || signedColumn;
  const horizontal = isLine || isColumn;
  const Chart = isLine ? LineChart : BarChart;
  const seriesColor = index => colors[seriesColors?.[index] ?? index];
  const data = rows.map((row, rowIndex) => ({
    rowIndex,
    label: row.label,
    ...Object.fromEntries(row.values.map((value, index) => [`series${index}`, value ?? null])),
  }));
  return <ResponsiveContainer width="100%" height={horizontal ? 252 : Math.max(170, rows.length * (26 + labels.length * 9) + 40)} minWidth={0}>
    <Chart data={data} layout={horizontal ? 'horizontal' : 'vertical'} accessibilityLayer aria-label={title} syncId={syncId} syncMethod="value"
      {...(stackBySign && type === 'stacked' ? { stackOffset: 'sign' } : {})}
      margin={{ top: 10, right: 18, bottom: 4, left: 4 }}>
      <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 4" horizontal={horizontal} vertical={!horizontal} />
      {horizontal ? <>
        <XAxis {...axis} dataKey="label" minTickGap={isColumn ? 8 : 24}
          height={xLabel ? 42 : undefined}
          label={xLabel ? { value: xLabel, position: 'insideBottom', fill: 'var(--text-secondary)', fontSize: 11 } : undefined}
          tickFormatter={label => isColumn ? categoryTick(periodTick(label)) : /^\d{4}-/.test(label) ? label.slice(5) : label} />
        <YAxis {...axis} width={52} tickFormatter={value => axisFormat(value, unit)} />
      </> : <>
        <XAxis {...axis} type="number" domain={domain} tickFormatter={value => axisFormat(value, unit)} />
        <YAxis {...axis} type="category" dataKey="label" width="auto" interval={0} tickFormatter={categoryTick} />
      </>}
      {!isLine && (horizontal ? <ReferenceLine y={0} stroke="var(--text-secondary)" /> :
        <ReferenceLine x={0} stroke="var(--text-secondary)" />)}
      {labels.map((label, index) => {
        const key = `series${index}`;
        const color = seriesColor(index);
        if (isLine) return <Line key={label} dataKey={key} name={label}
          stroke={color} strokeWidth={2.5} connectNulls={false} isAnimationActive={false}
          strokeDasharray={index === 1 ? '5 3' : undefined} dot={{ r: rows.length > 65 ? 1.5 : 2.5, strokeWidth: 1 }} />;
        return <Bar key={label} dataKey={key} name={label}
          maxBarSize={20} stackId={type === 'stacked' ? 'total' : undefined} fill={color} isAnimationActive={false}>
          {(type === 'diverging' || signedColumn) && data.map((row, i) => <Cell key={i}
            fill={(unit === 'pp' ? row[key] > 0 : row[key] < 0) ? 'var(--chart-negative)' : color} />)}
        </Bar>;
      })}
      <Tooltip labelFormatter={xLabel ? label => `Day ${label}` : stackBySign ? (label, payload) => {
        const detail = rows[payload?.[0]?.payload?.rowIndex]?.detail;
        return detail ? `${label} · ${detail}` : label;
      } : undefined} formatter={(value, name, item) => {
        const channelValues = rows[item?.payload?.rowIndex]?.channelValues;
        const index = labels.indexOf(name);
        return channelValues
          ? [`${format(value, unit)} contribution · ${format(channelValues[index], unit)} channel value`, name]
          : [format(value, unit), name];
      }} isAnimationActive={false}
        cursor={isLine ? { stroke: 'var(--text-secondary)', strokeDasharray: '3 4' } : { fill: 'var(--border-subtle)', opacity: 0.35 }}
        contentStyle={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', borderColor: 'var(--border-subtle)', borderRadius: 8 }}
        itemStyle={{ color: 'var(--text-primary)' }} />
    </Chart>
  </ResponsiveContainer>;
}
