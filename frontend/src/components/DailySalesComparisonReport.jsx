import ReportCharts, { ReportViewToggle } from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import React, { useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, SegmentedControl, TextInput, Tooltip } from '@mantine/core';
import { Calendar, Download, Maximize2, Minimize2, Printer, RefreshCw, Store } from 'lucide-react';

const channels = ['shop', 'resto', 'swiggy', 'zomato', 'total'];
const labels = ['Shop', 'Resto', 'Swiggy', 'Zomato', 'Total'];
const values = data => [...channels.map(c => data.sales[c]), ...channels.map(c => data.bills[c])];
const fmt = value => value == null ? '—' : Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateText = date => date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
const weekday = date => date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : '—';
const letter = index => index < 26 ? String.fromCharCode(65 + index) : `A${String.fromCharCode(65 + index - 26)}`;
const headers = ['Date', 'Day', ...labels.map(c => `${c} Sale`), ...labels.map(c => `${c} Bills`)];
const allHeaders = [...headers, ...headers, 'Day', ...labels.map(c => `${c} Sale Δ`), ...labels.map(c => `${c} Bills Δ`)];

export default function DailySalesComparisonReport({ locations = [], initialFilters }) {
  const [date, setDate] = useState(initialFilters?.date ?? '2026-10-21');
  const [location, setLocation, outletOptions, outletValue] = useOutletFilter(locations, initialFilters?.locationId ?? '15');
  const [mode, setMode] = useState(initialFilters ? 'matched' : 'full');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [reportView, setReportView] = useState('table');
  const [fullView, setFullView] = useState(false);
  const [selection, setSelection] = useState(null);
  const query = new URLSearchParams({ date, locationId: location, mode }).toString();
  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reportFetch(`/api/reports/daily-sales-yoy?${query}`, { signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to load report'); return data; })
      .then(data => { if (controller.signal.aborted) return; setReport(data); setSelection(null); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, refresh, date]);
  const download = () => { downloadReport(`/api/reports/daily-sales-yoy/export?${query}`); };
  const select = next => setSelection(current => current?.type === next.type && current?.index === next.index ? null : next);
  const tableRows = report ? report.rows.map(row => ({
    key: `day-${row.day}`, label: `Day ${row.day}`, currentExcluded: !row.includedCurrent, previousExcluded: !row.includedPrevious,
    cells: [dateText(row.currentDate), weekday(row.currentDate), ...values(row.current), dateText(row.previousDate), weekday(row.previousDate), ...values(row.previous), row.day, ...values(row.difference)]
  })) : [];
  if (report) {
    for (const [key, label, data] of [['total', 'Total', report.totals], ['average', 'Average per day', report.averageDaily]]) tableRows.push({ key, label, summary: true,
      cells: [label, '', ...values(data.current), label, '', ...values(data.previous), label, ...values(data.difference)] });
    const apc = period => [...channels.map(c => report.averageBillValue[period][c]), ...Array(5).fill(null)];
    tableRows.push({ key: 'apc', label: 'Average bill value', summary: true, cells: ['Average bill value', '', ...apc('current'), 'Average bill value', '', ...apc('previous'), 'Average bill value Δ', ...apc('difference')] });
  }
  const cellClass = (column, row) => [column < 2 ? 'daily-frozen' : '', column === 0 ? 'daily-date' : column === 1 ? 'daily-weekday' : '',
    [6, 11, 18, 23, 29, 34].includes(column) ? 'daily-total' : '',
    selection?.type === 'column' && selection.index === column ? 'daily-selected' : '',
    row && (column < 12 && row.currentExcluded || column >= 12 && column < 24 && row.previousExcluded) ? 'daily-excluded' : ''].join(' ');
  const sheet = <div className={`channel-sheet daily-sheet${fullView ? ' channel-sheet-full' : ''}`}
    onKeyDown={event => { if (event.key === 'Escape') setSelection(null); }}>
    <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Daily sales comparison spreadsheet" aria-busy={loading}>
      <table className="daily-grid">
        <colgroup><col style={{ width: 44 }} />{allHeaders.map((_, i) => <col key={i} style={{ width: [0, 12].includes(i) ? 150 : [1, 13].includes(i) ? 64 : i === 24 ? 150 : 130 }} />)}</colgroup>
        <thead>
          <tr className="daily-letters"><th className="daily-row-number"><button className="channel-selector" aria-label="Clear daily selection" onClick={() => setSelection(null)}>◢</button></th>
            {allHeaders.map((_, i) => <th key={i} className={cellClass(i)}><button className="channel-selector" aria-label={`Select daily column ${letter(i)}`}
              aria-pressed={selection?.type === 'column' && selection.index === i} onClick={() => select({ type: 'column', index: i })}>{letter(i)}</button></th>)}
          </tr>
          <tr className="daily-periods"><th className="daily-row-number">1</th>
            <th colSpan={12} className="daily-current">{report?.currentLabel || date.slice(0, 7)} · {report?.day || '—'} days</th>
            <th colSpan={12} className="daily-previous">{report?.previousLabel || 'Previous year'} · {report?.previousDays || '—'} days</th>
            <th colSpan={11} className="daily-difference">Difference · current − previous</th>
          </tr>
          <tr className="daily-fields"><th className="daily-row-number">2</th>{allHeaders.map((name, i) => <th key={i}
            className={`${i < 12 ? 'daily-current' : i < 24 ? 'daily-previous' : 'daily-difference'} ${cellClass(i)}`}>{name}</th>)}</tr>
        </thead>
        <tbody>{tableRows.map((row, i) => <tr key={row.key} className={`${row.summary ? 'daily-summary-row' : ''} ${selection?.type === 'row' && selection.index === row.key ? 'daily-selected-row' : ''}`}>
          <th className="daily-row-number" scope="row"><button className="channel-selector" aria-label={`Select daily ${row.label} row`}
            aria-pressed={selection?.type === 'row' && selection.index === row.key} onClick={() => select({ type: 'row', index: row.key })}>{i + 3}</button></th>
          {row.cells.map((value, c) => <td key={c} className={`${cellClass(c, row)} ${c >= 25 && typeof value === 'number' ? value < 0 ? 'daily-negative' : value > 0 ? 'daily-positive' : '' : ''}`}
            style={{ textAlign: typeof value === 'number' ? 'right' : 'left' }}>{typeof value === 'number' ? c === 24 && !row.summary ? value : fmt(value) : value ?? '—'}</td>)}
        </tr>)}</tbody>
      </table>
      {!report && <p style={{ padding: 20, fontSize: 12 }}>{loading ? 'Loading daily sales…' : 'Select an outlet and date.'}</p>}
    </div>
    <div className="channel-sheet-footer"><span className="channel-sheet-tab">Daily sales YoY</span>
      <span className="channel-sheet-status">{selection?.type === 'column' ? `Column ${letter(selection.index)} selected · ` : selection?.type === 'row' ? `${tableRows.find(r => r.key === selection.index)?.label || ''} selected · ` : ''}{report?.locationName} · {report?.rows.length || 0} days</span>
      <Group gap={4}><Tooltip label="Download Excel"><ActionIcon size="sm" variant="subtle" color="gray" aria-label="Download daily comparison Excel" disabled={!date || loading || Boolean(error)} onClick={download}><Download size={15} /></ActionIcon></Tooltip>
        <Tooltip label={fullView ? 'Exit full view' : 'Full view'}><ActionIcon size="sm" variant="subtle" color="gray" aria-label={fullView ? 'Exit daily full view' : 'Daily full view'} onClick={() => setFullView(value => !value)}>{fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</ActionIcon></Tooltip></Group>
    </div>
  </div>;
  return <div className="channel-matrix-container channel-minimal" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
    <div className="dashboard-card" style={{ padding: '0.85rem 1rem' }}><Group justify="space-between" gap="sm">
      <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>Daily Sales & Bills YoY</h2>
      <Group gap="xs"><OutletFilter size="xs" aria-label="Daily comparison outlet" value={outletValue} w={190} leftSection={<Store size={14} />}
        onChange={value => value && setLocation(value)} data={outletOptions} />
        <TextInput type="date" size="xs" aria-label="Daily comparison as-of date" w={150} value={date} onChange={event => setDate(event.currentTarget.value)} leftSection={<Calendar size={14} />} />
        <SegmentedControl size="xs" aria-label="Previous year comparison range" value={mode} onChange={setMode} data={[{ value: 'full', label: 'Full previous month' }, { value: 'matched', label: 'Same days' }]} />
        <ReportViewToggle value={reportView} onChange={setReportView} />
        <ActionIcon variant="default" size="md" aria-label="Print daily comparison" onClick={() => window.print()}><Printer size={15} /></ActionIcon>
        <ActionIcon variant="default" size="md" aria-label="Refresh daily comparison" loading={loading} disabled={!date} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={15} /></ActionIcon>
      </Group>
    </Group></div>
    {error && <Alert color="red" role="alert" title="Unable to load comparison">{error}</Alert>}
    {report && <><div className="channel-summary"><span>Current <strong>₹{fmt(report.totals.current.sales.total)}</strong></span><span>Previous <strong>₹{fmt(report.totals.previous.sales.total)}</strong></span>
      <span>Difference <strong>₹{fmt(report.totals.difference.sales.total)}</strong></span><span>Bills <strong>{fmt(report.totals.current.bills.total)}</strong></span>
      <span className="channel-summary-period">{report.locationName}</span></div>
      <p className="daily-period-note">{dateText(report.currentStart)}–{dateText(report.currentEnd)} compared with {dateText(report.previousStart)}–{dateText(report.previousEnd)}. Latest recorded sale: {report.currentDataThrough ? dateText(report.currentDataThrough) : 'none'}. {reportView === 'charts' ? 'Charts leave gaps on days outside the selected ranges or without records.' : 'Days after each cutoff show zero.'} Average per day uses {report.day} / {report.previousDays} calendar days; average bill value = sales ÷ bills.</p></>}
    {!fullView && <ReportCharts id="daily-yoy" view={reportView} showViewToggle={false} report={report} loading={loading} error={error} onExport={download}>{sheet}</ReportCharts>}
    <Modal opened={fullView} onClose={() => setFullView(false)} fullScreen title="Daily Sales & Bills YoY" styles={{ body: { padding: 12 }, header: { minHeight: 48 } }}>{sheet}</Modal>
  </div>;
}
