import ReportCharts, { ReportViewToggle } from './ReportCharts';
import { productQuantityUnits } from './reportChartData';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import React, { useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, Pagination, SegmentedControl, Select, TextInput, Tooltip } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { Calendar, Download, Maximize2, Minimize2, Printer, RefreshCw, RotateCcw, Search, Store } from 'lucide-react';
const metricNames = ['Total', 'Ala Carte Sale', 'Swiggy Sale', 'Zomato Sale'];
const fmt = value => Math.abs(value || 0) < 0.000001 ? '—' : value < 0 ? `(${Math.abs(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const letter = index => { let name = ''; for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name; return name; };

export default function ProductSalesComparisonReport({ locations = [] }) {
  const [date, setDate] = useState('2026-10-31');
  const [location, setLocation, outletOptions, outletValue] = useOutletFilter(locations, '15');
  const [group, setGroup] = useState('Bakery');
  const [mode, setMode] = useState('full');
  const [view, setView] = useState('consolidated');
  const [search, setSearch] = useState('');
  const [searchValue] = useDebouncedValue(search, 300);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [reportView, setReportView] = useState('charts');
  const [chartUnit, setChartUnit] = useState(null);
  const [chartPeriod, setChartPeriod] = useState('current');
  const [topProducts, setTopProducts] = useState('top10');
  const [channel, setChannel] = useState('Ala Carte');
  const [fullView, setFullView] = useState(false);
  const [selection, setSelection] = useState(null);
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ date, locationId: location, group, mode, view, search: searchValue }).toString();
  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    setLoading(true); setError(null);
    reportFetch(`/api/reports/product-sales-yoy?${query}`, { signal: controller.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to load product report'); return data; })
      .then(data => { if (controller.signal.aborted) return; setReport(data); setPage(1); setSelection(null); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, refresh, date]);
  const download = () => { downloadReport(`/api/reports/product-sales-yoy/export?${query}`); };
  const groups = report?.columnGroups || [];
  const rows = report?.rows || [];
  const units = reportView === 'charts' ? productQuantityUnits(rows) : [];
  const selectedUnit = units.includes(chartUnit) ? chartUnit : units[0];
  const resetFilters = () => { setGroup('all'); setSearch(''); setMode('full'); setView('consolidated'); setChartPeriod('current'); setTopProducts('top10'); setChannel('Ala Carte'); };
  const pageSize = 50;
  const visibleRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const totalColumns = 4 + groups.length * 4;
  const select = next => setSelection(current => current?.type === next.type && current.index === next.index ? null : next);
  const selectedColumn = index => selection?.type === 'column' && selection.index === index;
  const cellClass = index => `${index < 4 ? `product-fixed product-fixed-${index}` : ''} ${selectedColumn(index) ? 'product-selected' : ''}`;
  const bodyClass = (g, metric, index) => `${cellClass(index)} ${metric === 0 ? 'product-total' : ''} ${g.key.match(/^\d{4}-/) && (g.type === 'current' ? g.key > report.currentEnd : g.key > report.previousEnd) ? 'product-excluded' : ''}`;
  const sheet = <div className={`channel-sheet product-sheet${fullView ? ' channel-sheet-full' : ''}`} onKeyDown={e => { if (e.key === 'Escape') setSelection(null); }}>
    <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Product sales quantity spreadsheet" aria-busy={loading}>
      <table className="product-grid" style={{ width: 614 + groups.length * 420, minWidth: 614 + groups.length * 420 }}>
        <colgroup><col style={{ width: 44 }} />{[100,150,260,60].map((width,i) => <col key={i} style={{ width }} />)}{Array.from({ length: groups.length * 4 }, (_, i) => <col key={`n${i}`} style={{ width: 105 }} />)}</colgroup>
        <thead><tr className="product-letters"><th className="product-row-number"><button className="channel-selector" aria-label="Clear product selection" onClick={() => setSelection(null)}>◢</button></th>
          {Array.from({ length: totalColumns }, (_,i) => <th key={i} className={cellClass(i)}><button className="channel-selector" aria-label={`Select product column ${letter(i)}`} aria-pressed={selectedColumn(i)} onClick={() => select({ type:'column', index:i })}>{letter(i)}</button></th>)}
        </tr>
        <tr className="product-periods"><th className="product-row-number">1</th>{['Group','Sub Group','Product Name','Unit'].map((name,i) => <th key={name} rowSpan={2} className={cellClass(i)}>{name}</th>)}
          {groups.map(g => <th key={g.key} colSpan={4} className={`product-${g.type}`}>{g.label}</th>)}
        </tr>
        <tr className="product-metrics"><th className="product-row-number">2</th>{groups.flatMap((g,i) => metricNames.map((metric,j) => <th key={`${g.key}-${j}`} className={`product-${g.type} ${selectedColumn(4+i*4+j) ? 'product-selected' : ''}`}>{metric}</th>))}</tr>
        </thead>
        <tbody>{visibleRows.map((row,i) => <tr key={row.productId} className={selection?.type === 'row' && selection.index === row.productId ? 'product-selected-row' : ''}>
          <th className="product-row-number" scope="row"><button className="channel-selector" aria-label={`Select ${row.productName} product row`} aria-pressed={selection?.type === 'row' && selection.index === row.productId}
            onClick={() => select({ type:'row',index:row.productId })}>{(page-1)*pageSize+i+3}</button></th>
          {[row.group,row.subGroup,row.productName,row.unit].map((value,c) => <td key={c} className={cellClass(c)} title={c===2 ? `${value}\n${row.sourceProducts.map(p => `${p.productName} × ${p.conversionQty}`).join('\n')}` : value}>{value}</td>)}
          {groups.flatMap((g,c) => (row.buckets[g.key] || [0,0,0,0]).map((value,j) => <td key={`${g.key}-${j}`} className={`${bodyClass(g,j,4+c*4+j)} ${g.type==='difference' && value<0 ? 'product-negative' : ''}`} style={{ textAlign:'right' }}>{fmt(value)}</td>))}
        </tr>)}</tbody>
      </table>
      {!visibleRows.length && <p style={{ padding:20,fontSize:12 }}>{loading ? 'Loading product quantities…' : 'No products match the selected filters.'}</p>}
    </div>
    <div className="channel-sheet-footer product-footer"><span className="channel-sheet-tab">Product quantities YoY</span>
      <span className="channel-sheet-status">{selection?.type==='column' ? `Column ${letter(selection.index)} selected · ` : selection?.type==='row' ? 'Row selected · ' : ''}{rows.length ? `${(page-1)*pageSize+1}–${Math.min(page*pageSize,rows.length)} of ${rows.length}` : '0 products'}</span>
      <Pagination size="xs" total={Math.max(1,Math.ceil(rows.length/pageSize))} value={page} onChange={setPage} siblings={0} boundaries={1} aria-label="Product report pages" />
      <Group gap={4}><Tooltip label="Download all filtered products"><ActionIcon size="sm" variant="subtle" color="gray" aria-label="Download product comparison Excel" disabled={!date || loading || Boolean(error) || search!==searchValue} onClick={download}><Download size={15} /></ActionIcon></Tooltip>
        <Tooltip label={fullView ? 'Exit full view' : 'Full view'}><ActionIcon size="sm" variant="subtle" color="gray" aria-label={fullView ? 'Exit product full view' : 'Product full view'} onClick={() => setFullView(v=>!v)}>{fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</ActionIcon></Tooltip></Group>
    </div>
  </div>;
  return <div className="channel-matrix-container channel-minimal premium-analytics-dashboard product-yoy-dashboard" style={{ display:'flex',flexDirection:'column',gap:16 }}>
    <header className="analytics-heading"><div><span className="analytics-eyebrow">BUSINESS INTELLIGENCE · PRODUCT SALES</span><h1>Product Sales Quantity YoY</h1><p>Compare product movement, sales channels and outlet performance across periods.</p></div></header>
    <Group justify="space-between" gap="sm" className="analytics-filterbar" wrap="wrap">
      <Group gap="xs"><OutletFilter size="xs" aria-label="Product comparison outlet" value={outletValue} w={180} leftSection={<Store size={14} />} onChange={v=>v&&setLocation(v)}
        data={outletOptions} />
        <TextInput type="date" size="xs" aria-label="Product comparison as-of date" value={date} w={150} leftSection={<Calendar size={14} />} onChange={e=>setDate(e.currentTarget.value)} />
        <Select size="xs" aria-label="Product comparison group" value={group} searchable allowDeselect={false} w={170} onChange={v=>v&&setGroup(v)} data={[{ value:'all',label:'All Groups' },...[...new Set([group,...(report?.availableGroups || ['Bakery','Sweet','Namkeen'])])].filter(v=>v!=='all')]} />
        <SegmentedControl size="xs" aria-label="Product variant view" value={view} onChange={setView} data={[{ value:'consolidated',label:'Consolidated' },{ value:'separate',label:'Separate' }]} />
        <SegmentedControl size="xs" aria-label="Product previous year range" value={mode} onChange={setMode} data={[{ value:'full',label:'Full previous month' },{ value:'matched',label:'Same days' }]} />
        <ReportViewToggle value={reportView} onChange={setReportView} />
        <ActionIcon variant="default" size="md" aria-label="Print product comparison" onClick={()=>window.print()}><Printer size={15} /></ActionIcon>
        <ActionIcon variant="default" size="md" aria-label="Refresh product comparison" loading={loading} disabled={!date} onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={15} /></ActionIcon>
      </Group>
    </Group>
    <Group justify="space-between" gap="sm"><TextInput size="xs" aria-label="Search product comparison" placeholder="Search product or variant…" leftSection={<Search size={14} />} value={search} onChange={e=>setSearch(e.currentTarget.value)} w={300} />
      {units.length > 1 && <Select size="xs" aria-label="Chart quantity unit" value={selectedUnit}
        onChange={setChartUnit} data={units} allowDeselect={false} w={120} />}
      {reportView === 'charts' && <>
        <Select size="xs" aria-label="Chart comparison year" value={chartPeriod} onChange={setChartPeriod} w={150} data={[{value:'current',label:report?.columnGroups?.find(item=>item.key==='current')?.label || 'Current year'},{value:'previous',label:report?.columnGroups?.find(item=>item.key==='previous')?.label || 'Previous year'}]} allowDeselect={false}/>
        <Select size="xs" aria-label="Top products display" value={topProducts} onChange={setTopProducts} w={135} data={[{value:'top10',label:'Top 10 products'},{value:'all',label:'All products'}]} allowDeselect={false}/>
        <Select size="xs" aria-label="Daily channel" value={channel} onChange={setChannel} w={130} data={['Ala Carte','Swiggy','Zomato']} allowDeselect={false}/>
      </>}
      <Tooltip label="Reset product filters"><ActionIcon variant="default" size="sm" aria-label="Reset product filters" onClick={resetFilters}><RotateCcw size={14}/></ActionIcon></Tooltip>
      <span style={{ fontSize:11,color:'var(--text-muted)' }}>{report?.totalItems || 0} products · {view==='consolidated' ? `${report?.mappedItems || 0} mapped · ${report?.unresolvedItems || 0} unmapped / conflicting` : 'Original units'}</span></Group>
    {error && <Alert color="red" role="alert" title="Unable to load product quantities">{error}</Alert>}
    {report && <p className="daily-period-note">{report.locationName} · {report.currentStart}–{report.currentEnd} vs {report.previousStart}–{report.previousEnd}. Quantities in each product’s unit. Difference = current − previous. Latest current-period sale: {report.currentDataThrough || 'none'}. Unmapped products remain separate.</p>}
    {!fullView && <ReportCharts id="product-yoy" view={reportView} showViewToggle={false} options={{ unit: selectedUnit, groupPeriod: chartPeriod, rankPeriod: chartPeriod, topProducts, channel, onGroupSelect: setGroup }} report={report} loading={loading || search !== searchValue} error={error} onExport={download}>{sheet}</ReportCharts>}
    <Modal opened={fullView} onClose={()=>setFullView(false)} fullScreen title="Product Sales Quantity YoY" styles={{ body:{ padding:12 },header:{ minHeight:48 } }}>{sheet}</Modal>
  </div>;
}
