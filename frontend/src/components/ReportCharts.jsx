import { lazy, Suspense, useState } from 'react';
import { Button, Group, SegmentedControl, Select } from '@mantine/core';
import { colors, format } from './chartFormat';
import { reportCharts } from './reportChartData';
import './report-charts.css';

const ChartPlot = lazy(() => import('./ChartPlot'));

function GrowthHeatmap({ model }) {
  const { title, labels, rows, note, unit } = model;
  const maxChange = Math.max(0, ...rows.flatMap(row => row.values.filter(Number.isFinite).map(Math.abs)));
  return <section className="report-chart" aria-label={title}>
    <header><h3>{title}</h3><span>{unit}</span></header>
    <p className="report-chart-empty">{note}</p>
    <div className="report-growth-scroll" tabIndex={0} role="region" aria-label="Growth comparisons">
      <table className="report-growth-table" aria-label="Sales growth by channel and comparison">
        <thead><tr><th scope="col">Channel</th>
          {labels.map((label, index) => <th scope="col" key={index}>{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.label} className={row.subtotal ? 'report-growth-subtotal' : undefined}>
          <th scope="row">{row.label}</th>
          {row.values.map((value, index) => {
            const strength = value && Number.isFinite(value) ? 7 + 21 * Math.abs(value) / maxChange : 0;
            const tone = value < 0 ? 'var(--chart-negative)' : 'var(--chart-current)';
            return <td key={index} style={strength ? { backgroundColor: `color-mix(in srgb, ${tone} ${strength}%, var(--bg-secondary))` } : undefined}>
              {value > 0 ? '+' : ''}{format(value, unit)}
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export function ReportChart({ model, showData = true }) {
  const { title, unit, labels, rows, note, type, seriesColors } = model;
  const points = rows.flatMap(row => row.values.flatMap((value, index) =>
    Number.isFinite(value) ? [{ value, category: row.label, series: labels[index] }] : []));
  return <section className="report-chart" aria-label={title}>
    <header><h3>{title}</h3><span>{unit}</span></header>
    {note && <p className="report-chart-empty">{note}</p>}
    {points.length === 0 ? <p className="report-chart-empty">No values are available for these filters.</p> :
      points.length === 1 ? <div><p className="report-chart-total">{format(points[0].value, unit)}</p>
        <p className="report-chart-empty">{points[0].category} · {points[0].series}</p></div> :
      <>
        {type !== 'diverging' && type !== 'signed-column' && <div className="report-chart-legend">{labels.map((label, index) => <span key={index}>
          <i style={{ background: colors[seriesColors?.[index] ?? index] }} />{label}
        </span>)}</div>}
        <Suspense fallback={<div className="report-chart-placeholder" role="status">Loading chart…</div>}>
          <ChartPlot model={model} />
        </Suspense>
      </>}
    {showData && points.length > 0 && <details className="report-chart-data"><summary>View chart data</summary>
      <table><caption>{title} ({unit})</caption><thead><tr><th scope="col">Group</th>
        {labels.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}><th scope="row">{row.label}{row.detail && <small className="report-chart-period">{row.detail}</small>}</th>
          {row.values.map((value, series) => <td key={series}>{format(value, unit)}</td>)}</tr>)}</tbody>
      </table>
    </details>}
  </section>;
}

export function ReportViewToggle({ value, onChange }) {
  return <SegmentedControl size="xs" aria-label="Report view" value={value} onChange={onChange}
    data={[{ value: 'table', label: 'Table' }, { value: 'charts', label: 'Charts' }]} />;
}

export default function ReportCharts({ id, report, options, children, loading, error, view, onView, onExport, showViewToggle = true }) {
  const [localView, setLocalView] = useState('table');
  const [chartIndex, setChartIndex] = useState('0');
  const [productId, setProductId] = useState(null);
  const active = view ?? localView;
  const models = active === 'charts' && !loading && !error ? reportCharts(id, report, { ...options, productId }) : [];
  const selectedChart = models[Number(chartIndex)] ? chartIndex : '0';
  const products = ['daily-purchase', 'monthly-purchase'].includes(id) && models.length ? report.rows : [];
  const showDashboard = ['matrix', 'daily-yoy', 'product-yoy'].includes(id);
  const summary = models[0];
  const canExport = active === 'charts' && onExport && report && !loading && !error;
  return <>
    {(showViewToggle || canExport) && <Group justify={showViewToggle ? 'space-between' : 'flex-end'} mb="sm">
      {showViewToggle && <ReportViewToggle value={active} onChange={onView ?? setLocalView} />}
      {canExport && <Button size="xs" variant="default" onClick={onExport}>Export Excel</Button>}
    </Group>}
    {active === 'table' ? children : (loading || (!report && !error)) ? <p role="status">Loading chart data…</p> :
      error ? <p>Chart data could not be loaded.</p> : !models.length ? <p>No chart data matches these filters.</p> :
      <>
        {products.length > 1 && <Select mb="sm" searchable size="sm" w={320} maw="100%" allowDeselect={false}
          aria-label="Product and unit" value={products.some(row => row.id === productId) ? productId : products[0].id}
          onChange={setProductId} data={products.map(row => ({ value: row.id,
            label: [row.product, row.unit, row.locationName].filter(Boolean).join(' · ') }))} />}
        {summary.kpis && <section className="report-quantity-summary" aria-label="Product quantity KPIs">
          <dl>{summary.kpis.map(({ label, value, detail }) => <div key={label}>
            <dt>{label}</dt><dd>{value}</dd><dd className="report-quantity-context">{detail}</dd>
          </div>)}</dl>
          {summary.kpiNote && <p>{summary.kpiNote}</p>}
        </section>}
        {showDashboard ? <div className="report-chart-grid">
          {models.map(model => <div key={model.title}
            className={`report-chart-panel${model.wide || model.type === 'heatmap' ? ' report-chart-panel-wide' : ''}`}>
            {model.type === 'heatmap' ? <GrowthHeatmap model={model} /> : <ReportChart model={model} showData={false} />}
          </div>)}
        </div> : <>
          {models.length > 1 && <Select mb="sm" size="sm" w={320} maw="100%" allowDeselect={false}
            aria-label="Chart" value={selectedChart} onChange={setChartIndex}
            data={models.map((model, index) => ({ value: String(index), label: `${model.title} · ${model.unit}` }))} />}
          <ReportChart model={models[Number(selectedChart)]} />
        </>}
      </>}
  </>;
}
