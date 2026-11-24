import { useEffect, useState } from 'react';
import { Alert, Button, Group, SegmentedControl, Skeleton, TextInput } from '@mantine/core';
import { reportFetch } from '../auth/api';
import { useOutletFilter } from '../auth/outletFilters';
import OutletFilter from './OutletFilter';
import { ReportChart } from './ReportCharts';
import { reportCharts } from './reportChartData';

const sources = [
  { id: 'daily-yoy', endpoint: 'daily-sales-yoy', title: 'Sales and bills', amount: true },
  { id: 'outlet-summary', endpoint: 'outlet-summary', title: 'Outlet losses' },
  { id: 'food-cost', endpoint: 'food-cost', title: 'Food cost' },
];
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

async function fetchReport(path, signal) {
  const response = await reportFetch(path, { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load data.');
  return data;
}

function summaryMetrics(id, report) {
  if (id === 'daily-yoy') return [
    ['Month-to-date sales', `₹${number.format(report.totals.current.sales.total)}`],
    ['Month-to-date bills', number.format(report.totals.current.bills.total)],
  ];
  if (id === 'outlet-summary') return [
    ['Month-to-date wastage', `₹${number.format(report.total.wastage)}`],
    ['Returns to factory', `₹${number.format(report.total.prr)}`],
  ];
  const actual = report.summary.find(row => row.key === 'actual')?.percent;
  return [
    ['Actual cost', actual == null ? 'Unavailable' : `${number.format(actual)}%`],
    ['Target cost', `${number.format(report.targets.grand)}%`],
  ];
}

function OperationsSection({ source, date, locationId, onOpen }) {
  const query = new URLSearchParams({ date, locationId, ...(source.amount ? { mode: 'matched' } : {}) }).toString();
  const [result, setResult] = useState(null);
  const [salesMetric, setSalesMetric] = useState('0');
  const [retry, setRetry] = useState(0);
  const key = `${query}:${retry}`;
  useEffect(() => {
    if (!date || !locationId) return;
    const controller = new AbortController();
    fetchReport(`/api/reports/${source.endpoint}?${query}`, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error: error.message }); });
    return () => controller.abort();
  }, [date, key, locationId, query, source.endpoint]);

  const current = result?.key === key ? result : null;
  const model = current?.data && reportCharts(source.id, current.data)[source.id === 'daily-yoy' ? Number(salesMetric) : 0];
  return <article className="operations-section">
    <Group justify="space-between">
      <h2>{source.title}</h2>
      <Button size="compact-xs" variant="subtle" disabled={!date || !locationId}
        onClick={() => onOpen(source.id, { date, locationId })}>Open report</Button>
    </Group>
    {!current && (locationId ? <Skeleton height={110} aria-label="Loading report summary" /> : <p>No outlets are available.</p>)}
    {current?.error && <Alert color="red">{current.error}
      <Button size="compact-xs" variant="subtle" onClick={() => setRetry(count => count + 1)}>Retry</Button>
    </Alert>}
    {current?.data && <>
      <dl className="operations-totals">{summaryMetrics(source.id, current.data).map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {source.id === 'food-cost' && (!current.data.openingAvailable || !current.data.closingAvailable) &&
        <p className="report-chart-empty">Actual cost requires opening and closing stock counts for every selected outlet.</p>}
      {source.id === 'daily-yoy' && <SegmentedControl size="xs" aria-label="Sales chart metric"
        value={salesMetric} onChange={setSalesMetric}
        data={[{ value: '0', label: 'Sales' }, { value: '1', label: 'Bills' }]} />}
      {model && <ReportChart model={model} />}
    </>}
  </article>;
}

export default function OperationsOverview({ reports, locations, initial, onOpen }) {
  const [latest, setLatest] = useState(null);
  const [manualDate, setManualDate] = useState(initial?.date ?? null);
  const [locationId, setLocation, options, display] = useOutletFilter(locations, initial?.outletValue ?? 'all');
  useEffect(() => {
    const controller = new AbortController();
    fetchReport('/api/date-limits', controller.signal)
      .then(data => { if (!controller.signal.aborted) setLatest(data.maxDate?.slice(0, 10) || today()); })
      .catch(() => { if (!controller.signal.aborted) setLatest(today()); });
    return () => controller.abort();
  }, []);

  const date = manualDate ?? latest;
  const sections = sources.filter(source => reports.some(report => report.id === source.id));
  return <section className="operations-overview" aria-labelledby="operations-heading">
    <Group justify="space-between" mb="md">
      <h1 id="operations-heading">Operations overview</h1>
      <Group gap="xs">
        <OutletFilter size="xs" aria-label="Overview outlets" data={options} value={display} onChange={setLocation} />
        <TextInput size="xs" aria-label="Overview as-of date" type="date" value={date ?? ''}
          onChange={event => setManualDate(event.currentTarget.value)} />
      </Group>
    </Group>
    {date ? <div className="operations-panels">{sections.map(source => {
      const selected = source.id === 'food-cost' && locationId === 'all'
        ? options.filter(option => option.value !== 'all').map(option => option.value).join(',') : locationId;
      return <OperationsSection key={source.id} source={source} date={date} locationId={selected}
        onOpen={(id, filters) => onOpen(id, filters, { date, outletValue: display })} />;
    })}</div> : <p role="status">{manualDate === '' ? 'Choose an as-of date.' : 'Finding the latest sales date…'}</p>}
  </section>;
}
