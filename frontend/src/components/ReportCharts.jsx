import { lazy, Suspense, useRef, useState } from 'react';
import { ActionIcon, Button, Group, SegmentedControl, Select } from '@mantine/core';
import { colors, format } from './chartFormat';
import { reportCharts } from './reportChartData';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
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
  const [expanded, setExpanded] = useState(false);
  const chartRef = useRef(null);
  const { title = 'Chart', unit = '', labels = [], rows = [], note, type, seriesColors } = model ?? {};
  if (type === 'insights') return <section className="report-chart report-insights" aria-label={title}>
    <header><h3>{title}</h3><span>Based on reported values</span></header>
    {(model.insights ?? []).length ? <ul className="report-insight-list">{model.insights.map((insight, index) => <li className={`report-insight-${insight.tone}`} key={`${insight.label}-${index}`}>
      <strong>{insight.label}: {insight.title}</strong><span>{insight.detail}</span>
    </li>)}</ul> : <p className="report-chart-empty">No notable changes for the selected filters.</p>}
  </section>;
  if (type === 'validation') return <section className="report-chart report-validation" aria-label={title}>
    <header><h3>{title}</h3><span>{note}</span></header>
    <ul>{(model.checks ?? []).map(check => <li key={check.label} className={check.ok ? 'is-valid' : 'is-invalid'}>
      <strong>{check.label}</strong><span>{format(check.actual, unit)} / {format(check.total, unit)}</span><b>{check.ok ? 'Matches' : 'Review'}</b>
    </li>)}</ul>
  </section>;
  const chartRows = Array.isArray(rows) ? rows : [];
  const chartLabels = Array.isArray(labels) ? labels : [];
  const points = chartRows.flatMap(row => (Array.isArray(row?.values) ? row.values : []).flatMap((value, index) =>
    Number.isFinite(value) ? [{ value, category: row.label, series: chartLabels[index] }] : []));
  const downloadPng = async () => {
    const svg = chartRef.current?.querySelector('.recharts-responsive-container svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    const box = svg.getBoundingClientRect();
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(Math.max(1, Math.round(box.width * 2))));
    clone.setAttribute('height', String(Math.max(1, Math.round(box.height * 2))));
    clone.querySelectorAll('[fill^="var("], [stroke^="var("]').forEach(node => {
      for (const attr of ['fill','stroke']) {
        const value = node.getAttribute(attr);
        if (value?.startsWith('var(')) node.setAttribute(attr, getComputedStyle(svg).getPropertyValue(value.slice(4,-1).trim()).trim() || '#4263eb');
      }
    });
    const source = new Blob([new XMLSerializer().serializeToString(clone)], {type:'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(source);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Number(clone.getAttribute('width')); canvas.height = Number(clone.getAttribute('height'));
      const context = canvas.getContext('2d');
      context.fillStyle = getComputedStyle(chartRef.current).backgroundColor || '#fff';
      context.fillRect(0,0,canvas.width,canvas.height); context.drawImage(image,0,0,canvas.width,canvas.height);
      URL.revokeObjectURL(url);
      const link = document.createElement('a'); link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}.png`;
      link.href = canvas.toDataURL('image/png'); link.click();
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  };
  return <section ref={chartRef} className={`report-chart${expanded ? ' report-chart-expanded' : ''}`} aria-label={title}>
    <header><h3>{title}</h3><span>{unit}</span><ActionIcon size="sm" variant="subtle" aria-label={`Download ${title} as PNG`} title="Download PNG" onClick={downloadPng}><Download size={15}/></ActionIcon><ActionIcon size="sm" variant="subtle" aria-label={expanded ? `Collapse ${title}` : `Expand ${title}`} onClick={() => setExpanded(value => !value)}>{expanded ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}</ActionIcon></header>
    {note && <p className="report-chart-empty">{note}</p>}
    {points.length === 0 ? <p className="report-chart-empty">No values are available for these filters.</p> :
      <>
        {type !== 'diverging' && type !== 'signed-column' && <div className="report-chart-legend">{(['donut', 'treemap'].includes(type) ? chartRows.map(row => row.label) : chartLabels).map((label, index) => <span key={`${label}-${index}`}>
          <i style={{ background: colors[seriesColors?.[index] ?? index] }} />{label}
        </span>)}</div>}
        <Suspense fallback={<div className="report-chart-placeholder" role="status">Loading chart…</div>}>
          <ChartPlot model={{ ...model, labels: chartLabels, rows: chartRows }} />
        </Suspense>
      </>}
    {showData && points.length > 0 && <details className="report-chart-data"><summary>View chart data</summary>
      <table><caption>{title} ({unit})</caption><thead><tr><th scope="col">Group</th>
        {chartLabels.map((label, index) => <th scope="col" key={`${label}-${index}`}>{label}</th>)}</tr></thead>
        <tbody>{chartRows.map((row, index) => <tr key={`${row?.label || 'row'}-${index}`}><th scope="row">{row?.label}{row?.detail && <small className="report-chart-period">{row.detail}</small>}</th>
          {(Array.isArray(row?.values) ? row.values : []).map((value, series) => <td key={series}>{format(value, unit)}</td>)}</tr>)}</tbody>
      </table>
    </details>}
  </section>;
}

export function ReportViewToggle({ value, onChange }) {
  return <SegmentedControl size="xs" aria-label="Report view" value={value} onChange={onChange}
    data={[{ value: 'table', label: 'Table' }, { value: 'charts', label: 'Charts' }]} />;
}

export default function ReportCharts({ id, report, options, children, loading, error, view, onView, onExport, showViewToggle = true }) {
  const chartFirst = ['sales-summary-yoy','daily-yoy','product-yoy','variance','purchase-detail','opening-stock','consumption-detail','outlet-wastage','factory-summary','food-cost','sales-challan','factory-returns'].includes(id);
  const [localView, setLocalView] = useState(chartFirst ? 'charts' : 'table');
  const [chartIndex, setChartIndex] = useState('0');
  const [productId, setProductId] = useState(null);
  const active = view ?? localView;
  const models = active === 'charts' && !loading && !error ? reportCharts(id, report, { ...options, productId,
    selectedProductId: options?.selectedProductId ?? productId }) : [];
  const selectedChart = models[Number(chartIndex)] ? chartIndex : '0';
  const products = (id === 'monthly-purchase' || id === 'daily-purchase' && report?.metric !== 'rate') && models.length ? report.rows : [];
  const showDashboard = ['matrix', 'daily-yoy', 'product-yoy', 'audit', 'sales-detail', 'sales-return', 'purchase-return', 'production-detail', 'wastage-detail', 'factory-recycle', 'outlet-summary', 'outlet-channel-yoy', 'daily-purchase', 'monthly-purchase', 'transfer-in', 'transfer-out', 'variance', 'purchase-detail', 'opening-stock', 'consumption-detail', 'outlet-wastage', 'factory-summary', 'food-cost', 'sales-challan', 'factory-returns'].includes(id);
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
        {showDashboard ? <div className="report-chart-grid">
          {models.map((model, index) => <div key={`${model.title || 'chart'}-${index}`}
            className={`report-chart-panel${model.wide || model.type === 'heatmap' || model.type === 'insights' || model.type === 'validation' ? ' report-chart-panel-wide' : ''}`}>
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
