import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis,
} from 'recharts';
import { colors, format } from './chartFormat';

const compactFormat = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const axisFormat = (value, unit) => unit === '%' ? format(value, unit) : compactFormat.format(value);
const axis = { axisLine: false, tickLine: false, tick: { fill: 'var(--text-secondary)', fontSize: 11 } };

const periodTick = label => label.replace(/^([A-Za-z]{3})[A-Za-z]+-(20)(\d{2})(?: \(Live\))?$/, "$1 ’$3");
const categoryTick = label => String(label).length > 19 ? `${String(label).slice(0, 18)}…` : label;

export default function ChartPlot({ model }) {
  const { rows, labels, type, unit, title, seriesColors, stackBySign, domain, syncId, xLabel, onPointClick } = model;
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
  if (type === 'donut') {
    const slices = data.map((row, index) => ({ name: row.label, value: row.series0, index }))
      .filter(row => Number.isFinite(row.value) && row.value > 0);
    if (!slices.length) return <p className="report-chart-empty">No recorded channel quantities are available for this unit.</p>;
    const total = slices.reduce((sum, slice) => sum + slice.value, 0);
    return <ResponsiveContainer width="100%" height={252} minWidth={0}>
      <PieChart accessibilityLayer aria-label={title} onClick={model.onPointClick ? event => {
        const name = event?.name ?? event?.payload?.name ?? event?.activePayload?.[0]?.name;
        if (name) model.onPointClick(name);
      } : undefined}>
        <Pie data={slices} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="55%" outerRadius="82%"
          paddingAngle={3} stroke="var(--bg-secondary)" strokeWidth={3} isAnimationActive={Boolean(model.animate)}>
          {slices.map((slice, index) => <Cell key={slice.name} fill={colors[model.seriesColors?.[index] ?? index % colors.length]} />)}
        </Pie>
        <Tooltip formatter={(value, name) => [`${format(value, unit)} ${unit} · ${(value / total * 100).toFixed(1)}%`, name]}
          contentStyle={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', borderColor: 'var(--border-subtle)', borderRadius: 8 }}
          itemStyle={{ color: 'var(--text-primary)' }} />
      </PieChart>
    </ResponsiveContainer>;
  }
  if (type === 'treemap') {
    const tiles = data.map((row, index) => ({ name: row.label, size: Math.max(0, row.series0 || 0), fill: colors[model.seriesColors?.[index] ?? index % colors.length] }))
      .filter(row => row.size > 0);
    if (!tiles.length) return <p className="report-chart-empty">No recorded sales are available for this period.</p>;
    const total = tiles.reduce((sum, tile) => sum + tile.size, 0);
    return <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <Treemap data={tiles} dataKey="size" aspectRatio={4 / 3} stroke="var(--bg-secondary)" isAnimationActive={Boolean(model.animate)}
        onClick={model.onPointClick ? event => { const name = event?.name ?? event?.payload?.name; if (name) model.onPointClick(name); } : undefined}
        content={({ x, y, width, height, name, fill }) => width > 35 && height > 24 ? <g>
          <rect x={x} y={y} width={width} height={height} fill={fill} stroke="var(--bg-secondary)" strokeWidth={3} rx={5} />
          {width > 78 && height > 38 && <text x={x + 9} y={y + 20} fill="#fff" fontSize={12} fontWeight={600}>{name}</text>}
        </g> : null}>
        <Tooltip formatter={(value, name, item) => {
          const detail = model.rows[item?.payload?.index]?.detail;
          return [`${format(value, unit)} · ${(value / total * 100).toFixed(1)}%${detail ? ` · ${detail}` : ''}`, name];
        }}
          contentStyle={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', borderColor: 'var(--border-subtle)', borderRadius: 8 }} />
      </Treemap>
    </ResponsiveContainer>;
  }
  return <ResponsiveContainer width="100%" height={horizontal ? 252 : Math.max(170, rows.length * (26 + labels.length * 9) + 40)} minWidth={0}>
    <Chart data={data} layout={horizontal ? 'horizontal' : 'vertical'} accessibilityLayer aria-label={title} syncId={syncId} syncMethod="value"
      onClick={onPointClick ? event => { const row = event?.activePayload?.[0]?.payload; if (row) onPointClick(row.label); } : undefined}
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
        <ReferenceLine x={model.referenceLine ?? 0} stroke={model.referenceLine != null ? 'var(--chart-negative)' : 'var(--text-secondary)'}
          strokeDasharray={model.referenceLine != null ? '5 4' : undefined} label={model.referenceLine != null ? `${model.referenceLine}% target` : undefined} />)}
      {labels.map((label, index) => {
        const key = `series${index}`;
        const color = seriesColor(index);
        if (isLine) return <Line key={label} dataKey={key} name={label}
          stroke={color} strokeWidth={2.5} connectNulls={false} isAnimationActive={Boolean(model.animate)}
          strokeDasharray={index === 1 ? '5 3' : undefined} dot={{ r: rows.length > 65 ? 1.5 : 2.5, strokeWidth: 1 }} />;
        return <Bar key={label} dataKey={key} name={label}
          maxBarSize={24} stackId={type === 'stacked' ? 'total' : undefined} fill={color} isAnimationActive={Boolean(model.animate)}>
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
        const total = rows.reduce((sum, row) => sum + (Number.isFinite(row.values[index]) ? row.values[index] : 0), 0);
        const detail = rows[item?.payload?.rowIndex]?.detail;
        const output = channelValues
          ? [`${format(value, unit)} contribution · ${format(channelValues[index], unit)} channel value`, name]
          : model.showContribution ? [`${format(value, unit)} · ${total > 0 ? (value / total * 100).toFixed(1) : '0.0'}%`, name]
            : [format(value, unit), name];
        return detail ? [`${output[0]} · ${detail}`, output[1]] : output;
      }} isAnimationActive={false}
        cursor={isLine ? { stroke: 'var(--text-secondary)', strokeDasharray: '3 4' } : { fill: 'var(--border-subtle)', opacity: 0.35 }}
        contentStyle={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)', borderColor: 'var(--border-subtle)', borderRadius: 8 }}
        itemStyle={{ color: 'var(--text-primary)' }} />
    </Chart>
  </ResponsiveContainer>;
}
