import ReportCharts, { ReportViewToggle } from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { ActionIcon, Group, Modal, Select, SegmentedControl, Tooltip } from '@mantine/core';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Maximize2,
  Minimize2,
  Download, 
  Printer, 
  RefreshCw, 

  Store,

  Plus,
  Trash2,

  CheckCircle2
} from 'lucide-react';

export default function ChannelMatrixReport({ locations = [] }) {
  const [selectedLocation, setSelectedLocation, outletOptions, outletValue] = useOutletFilter(locations, '15');
  const [reportView, setReportView] = useState('table');
  const [fullView, setFullView] = useState(false);
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [error, setError] = useState(null);

  // Preset Mode: 'template' | 'last4' | 'yoy' | 'custom'
  const [presetMode, setPresetMode] = useState('template');
  const [showCustomDrawer, setShowCustomDrawer] = useState(false);

  // Channel View Filter: 'all' | 'offline' | 'online'
  const [channelFilter, setChannelFilter] = useState('all');

  // Dynamic Custom Periods State
  const [customPeriods, setCustomPeriods] = useState([
    { key: 'p1', label: 'September-2025', start: '2025-09-01', end: '2025-09-30' },
    { key: 'p2', label: 'September-2026', start: '2026-09-01', end: '2026-09-30' },
    { key: 'p3', label: 'October-2025', start: '2025-10-01', end: '2025-10-31' },
    { key: 'p4', label: 'October-2026', start: '2026-10-01', end: '2026-10-19' },
  ]);

  // Predefined Presets
  const presets = {
    template: [
      { key: 'sep25', label: 'September-2025', start: '2025-09-01', end: '2025-09-30' },
      { key: 'sep26', label: 'September-2026', start: '2026-09-01', end: '2026-09-30' },
      { key: 'oct25', label: 'October-2025', start: '2025-10-01', end: '2025-10-31' },
      { key: 'oct26', label: 'October-2026', start: '2026-10-01', end: '2026-10-19' },
    ],
    last4: [
      { key: 'jul26', label: 'July-2026', start: '2026-07-01', end: '2026-07-31' },
      { key: 'aug26', label: 'August-2026', start: '2026-08-01', end: '2026-08-31' },
      { key: 'sep26', label: 'September-2026', start: '2026-09-01', end: '2026-09-30' },
      { key: 'oct26', label: 'October-2026', start: '2026-10-01', end: '2026-10-19' },
    ],
    yoy: [
      { key: 'apr25', label: 'H1 FY26 (Apr-Sep 25)', start: '2025-04-01', end: '2025-09-30' },
      { key: 'apr26', label: 'H1 FY27 (Apr-Sep 26)', start: '2026-04-01', end: '2026-09-30' },
      { key: 'oct25', label: 'October-2025', start: '2025-10-01', end: '2025-10-31' },
      { key: 'oct26', label: 'October-2026 (Live)', start: '2026-10-01', end: '2026-10-19' },
    ]
  };

  // Fetch report data dynamically
  const pendingReport = useRef(null);
  const fetchReport = async (periodsToUse = null) => {
    pendingReport.current?.abort();
    const controller = new AbortController();
    pendingReport.current = controller;
    setLoading(true);
    setError(null);
    try {
      let activePeriods = periodsToUse;
      if (!activePeriods) {
        if (presetMode === 'custom') {
          activePeriods = customPeriods;
        } else if (presets[presetMode]) {
          activePeriods = presets[presetMode];
        }
      }

      const isDefault = presetMode === 'template' && !activePeriods;

      let res;
      if (isDefault) {
        const locParam = selectedLocation ? `?locationId=${selectedLocation}` : '';
        res = await reportFetch(`/api/reports/channel-matrix${locParam}`, { signal: controller.signal });
      } else {
        res = await reportFetch('/api/reports/channel-matrix', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            locationId: selectedLocation,
            periods: activePeriods
          })
        });
      }

      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      if (!controller.signal.aborted) setReportData(json);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Failed to load channel matrix:', err);
      setError(err.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
    return () => pendingReport.current?.abort();
  }, [selectedLocation, presetMode]);

  // Handle preset change
  const handleSelectPreset = (mode) => {
    setPresetMode(mode);
    if (mode === 'custom') {
      setShowCustomDrawer(true);
    } else {
      setShowCustomDrawer(false);
      fetchReport(presets[mode]);
    }
  };

  // Custom Periods management
  const handleAddPeriod = () => {
    if (customPeriods.length >= 6) return;
    const newIdx = customPeriods.length + 1;
    setCustomPeriods([
      ...customPeriods,
      {
        key: `p${newIdx}`,
        label: `Period ${newIdx}`,
        start: '2026-01-01',
        end: '2026-01-31'
      }
    ]);
  };

  const handleRemovePeriod = (idx) => {
    if (customPeriods.length <= 2) return;
    const updated = customPeriods.filter((_, i) => i !== idx);
    setCustomPeriods(updated);
  };

  const handleUpdatePeriod = (idx, field, val) => {
    const updated = [...customPeriods];
    updated[idx] = { ...updated[idx], [field]: val };
    setCustomPeriods(updated);
  };

  const handleApplyCustomPeriods = () => {
    setPresetMode('custom');
    fetchReport(customPeriods);
  };

  // Export to Excel dynamically
  const handleExportExcel = async () => {
    try {
      let activePeriods = null;
      if (presetMode === 'custom') {
        activePeriods = customPeriods;
      } else if (presetMode !== 'template') {
        activePeriods = presets[presetMode];
      }

      const res = await reportFetch('/api/reports/channel-matrix/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationId: selectedLocation,
          periods: activePeriods
        })
      });

      if (res.status === 401 || res.status === 403) return;
      if (!res.ok) throw new Error('Excel generation failed');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Channel_Matrix_${reportData?.locationName || 'Outlet'}_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export error:', err);
      // Fallback to GET
      const locParam = selectedLocation ? `?locationId=${selectedLocation}` : '';
      downloadReport(`/api/reports/channel-matrix/export${locParam}`);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Indian Rupee Formatter
  const formatINR = (val) => {
    if (val === null || val === undefined) return '0.00';
    return Number(val).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  // Count Formatter
  const formatCount = (val) => {
    if (val === null || val === undefined) return '0.00';
    return Number(val).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  // Percent Formatter
  const formatPct = (val) => {
    if (val === null || val === undefined) return '0.00%';
    return `${Number(val).toFixed(2)}%`;
  };

  const periods = reportData?.periods || [];
  const growthComp = reportData?.growthComparisons || [];
  const locationName = reportData?.locationName || 'Bailey Road';

  // Summary stats
  const latestPeriod = periods[periods.length - 1] || periods[0];
  const latestSales = latestPeriod?.data?.sales;

  const sections = [
    { title: 'Sale', metricKey: 'sales', formatter: formatINR },
    { title: 'Discount', metricKey: 'discounts', formatter: formatINR },
    { title: 'Disc % Age', metricKey: 'discountPcts', formatter: formatPct },
    { title: 'No Bill', metricKey: 'bills', formatter: formatCount },
    { title: 'APC', metricKey: 'apc', formatter: formatCount },
    ...(growthComp.length ? [{ title: 'Growth % Age', metricKey: 'growth', formatter: formatPct }] : [])
  ];
  const matrixSheet = (
    <div className={`channel-sheet${fullView ? ' channel-sheet-full' : ''}`}
      onKeyDown={event => { if (event.key === 'Escape') setSelection(null); }}>
      <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Channel matrix spreadsheet">
        {sections.map(section => <MatrixSection key={section.metricKey} {...section}
          periods={section.metricKey === 'growth' ? growthComp : periods} locationName={locationName}
          channelFilter={channelFilter} selection={selection} onSelect={setSelection} />)}
      </div>
      <div className="channel-sheet-footer">
        <span className="channel-sheet-tab">Channel matrix</span>
        <span className="channel-sheet-status">{selection ? `${selection.section} · ${selection.type === 'column' ? `Column ${String.fromCharCode(65 + selection.index)}` : selection.label} selected · ` : ''}{locationName} · {periods.length} periods</span>
        <Group gap={4}>
          <Tooltip label="Download Excel"><ActionIcon size="sm" variant="subtle" color="gray"
            aria-label="Download matrix Excel" onClick={handleExportExcel}><Download size={15} /></ActionIcon></Tooltip>
          <Tooltip label={fullView ? 'Exit full view' : 'Full view'}><ActionIcon size="sm" variant="subtle" color="gray"
            aria-label={fullView ? 'Exit matrix full view' : 'Matrix full view'} onClick={() => setFullView(value => !value)}>
            {fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </ActionIcon></Tooltip>
        </Group>
      </div>
    </div>
  );

  return (
    <div className="channel-matrix-container channel-minimal" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* 1. Header Toolbar & Controls */}
      <div className="dashboard-card" style={{ padding: '0.85rem 1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.85rem' }}>
          {/* Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>Channel Performance & Growth Matrix</h2>

              </div>

            </div>
          </div>

          {/* Actions & Location Picker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <OutletFilter size="xs" aria-label="Matrix location" value={outletValue}
              leftSection={<Store size={14} />} w={200}
              onChange={value => value && setSelectedLocation(value)} data={outletOptions} />

          <Select size="xs" aria-label="Comparison period" value={presetMode} allowDeselect={false} w={205}
            onChange={value => value && handleSelectPreset(value)} data={[
              { value: 'template', label: 'Sep / Oct YoY' },
              { value: 'last4', label: 'Last 4 Months' },
              { value: 'yoy', label: 'H1 YoY Audit' },
              { value: 'custom', label: `Custom periods (${customPeriods.length})` }
            ]} />
          <SegmentedControl size="xs" aria-label="Channel filter" value={channelFilter} onChange={setChannelFilter}
            data={[{ value: 'all', label: 'All' }, { value: 'offline', label: 'Offline' }, { value: 'online', label: 'Online' }]} />

            <ReportViewToggle value={reportView} onChange={setReportView} />

            <ActionIcon size="md" variant="default" onClick={handlePrint} aria-label="Print report"><Printer size={15} /></ActionIcon>
            <ActionIcon size="md" variant="default" onClick={() => fetchReport()} loading={loading} aria-label="Refresh data"><RefreshCw size={15} /></ActionIcon>
          </div>
        </div>

        {/* 3. Collapsible Dynamic Custom Period Builder Drawer */}
        {showCustomDrawer && (
          <div style={{
            marginTop: '1rem',
            padding: '1.25rem',
            background: 'var(--bg-input)',
            borderRadius: '12px',
            border: '1px solid var(--border-focus)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Custom Periods & Date Range Configuration</h4>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Add up to 6 custom columns with any date ranges. The report and growth percentages will recalculate dynamically.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button 
                  className="btn-preset" 
                  onClick={handleAddPeriod}
                  disabled={customPeriods.length >= 6}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Plus size={14} /> Add Column ({customPeriods.length}/6)
                </button>
                <button 
                  className="btn-primary" 
                  onClick={handleApplyCustomPeriods}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <CheckCircle2 size={14} /> Apply & Recalculate
                </button>
              </div>
            </div>

            {/* Grid of period configurators */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '0.75rem'
            }}>
              {customPeriods.map((p, idx) => (
                <div key={idx} style={{
                  padding: '0.85rem',
                  background: 'var(--bg-card-solid)',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                      Column {idx + 1}
                    </span>
                    {customPeriods.length > 2 && (
                      <button 
                        onClick={() => handleRemovePeriod(idx)}
                        style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer', padding: 0 }}
                        title="Remove column"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>

                  <div>
                    <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                      Column Title / Label:
                    </label>
                    <input
                      type="text"
                      className="custom-input"
                      value={p.label}
                      onChange={(e) => handleUpdatePeriod(idx, 'label', e.target.value)}
                      style={{ width: '100%', fontSize: '0.82rem', padding: '0.35rem 0.6rem' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                    <div>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                        Start Date:
                      </label>
                      <input
                        type="date"
                        className="custom-input"
                        value={p.start}
                        onChange={(e) => handleUpdatePeriod(idx, 'start', e.target.value)}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.4rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                        End Date:
                      </label>
                      <input
                        type="date"
                        className="custom-input"
                        value={p.end}
                        onChange={(e) => handleUpdatePeriod(idx, 'end', e.target.value)}
                        style={{ width: '100%', fontSize: '0.78rem', padding: '0.35rem 0.4rem' }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
      {latestSales && <div className="channel-summary" aria-label="Channel summary">
        <span>Offline <strong>₹{formatINR(latestSales.ttlOffline)}</strong></span>
        <span>Online <strong>₹{formatINR(latestSales.ttlOnline)}</strong></span>
        <span>Total <strong>₹{formatINR(latestSales.grandTotal)}</strong></span>
        {growthComp[0] && <span>Growth <strong>{formatPct(growthComp[0].growth.grandTotal)}</strong></span>}
        <span className="channel-summary-period">{locationName} · {latestPeriod.label}</span>
      </div>}

      {/* Loading & Error States */}
      {loading && (
        <div className="dashboard-card loading-box" style={{ padding: '3rem' }}>
          <div className="spinner" />
          <p style={{ marginTop: '1rem', fontWeight: 600 }}>Calculating dynamic channel matrix across {periods.length || 4} periods for {locationName}...</p>
        </div>
      )}

      {error && !loading && (
        <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center', color: '#EF4444' }}>
          <p>Failed to load report: {error}</p>
          <button className="btn-preset" onClick={() => fetchReport()} style={{ marginTop: '1rem' }}>Retry</button>
        </div>
      )}

      {!fullView && <ReportCharts id="matrix" view={reportView} showViewToggle={false} report={reportData} options={{ channel: channelFilter }} loading={loading} error={error} onExport={handleExportExcel}>{!loading && reportData && periods.length > 0 && matrixSheet}</ReportCharts>}
      {!loading && reportData && periods.length > 0 && <>
        <Modal opened={fullView} onClose={() => setFullView(false)} fullScreen
          title="Channel Performance & Growth Matrix" styles={{ body: { padding: 12 }, header: { minHeight: 48 } }}>
          {matrixSheet}
        </Modal>
      </>}

    </div>
  );
}

// Helper to filter rows based on channel filter selection
function getFilteredRows(title, metricKey, channelFilter) {
  const isGrowth = metricKey === 'growth';
  const isPct = metricKey === 'discountPcts';

  const allRows = [
    { label: isGrowth ? 'Shop Growth % Age' : `Shop ${title}`, key: 'shop', type: 'offline' },
    { label: isGrowth ? 'Resto Growth % Age' : `Resto ${title}`, key: 'resto', type: 'offline' },
    { label: isGrowth ? 'Ttl OfflineGrowth % Age' : `Ttl Offline ${title}`, key: 'ttlOffline', highlight: 'offline', type: 'offline' },
    { label: isGrowth ? 'Swiggy Growth % Age' : `Swiggy ${title}`, key: 'swiggy', type: 'online' },
    { label: isGrowth ? 'Zomato Growth % Age' : `Zomato ${title}`, key: 'zomato', type: 'online' },
    { label: isGrowth ? 'Ttl Online Growth % Age' : `Ttl Online ${title}`, key: 'ttlOnline', highlight: 'online', type: 'online' },
    { label: isGrowth ? 'Grand Total Growth % Age' : `Grand Total ${isPct ? 'Dic % Age' : title}`, key: 'grandTotal', highlight: 'grand', type: 'total' },
  ];

  if (channelFilter === 'offline') {
    return allRows.filter(r => r.type === 'offline' || r.type === 'total');
  }
  if (channelFilter === 'online') {
    return allRows.filter(r => r.type === 'online' || r.type === 'total');
  }
  return allRows;
}

// Each section preserves its period labels, totals, and channel filtering.
function MatrixSection({ title, metricKey, periods, locationName, channelFilter, formatter, selection, onSelect }) {
  const rows = getFilteredRows(title, metricKey, channelFilter);
  const columnSelected = index => selection?.section === metricKey && selection.type === 'column' && selection.index === index;
  const selectColumn = index => onSelect(current => current?.section === metricKey && current.type === 'column' && current.index === index ? null : { section: metricKey, type: 'column', index });
  return (
    <section className="channel-sheet-section" aria-label={`${title} matrix`}>
      <div className="channel-section-title">{title}</div>
      <table className="excel-styled-table channel-grid" style={{ minWidth: 304 + periods.length * 180 }}>
        <colgroup><col style={{ width: 44 }} /><col style={{ width: 260 }} />{periods.map((p, i) => <col key={i} style={{ width: 180 }} />)}</colgroup>
        <thead>
          <tr className="channel-column-letters">
            <th className="channel-row-number"><button className="channel-selector" aria-label={`Clear ${title} selection`} onClick={() => onSelect(null)}>◢</button></th>
            {Array.from({ length: periods.length + 1 }, (_, i) => <th key={i} className={`${i === 0 ? 'channel-label' : ''} ${columnSelected(i) ? 'channel-selected' : ''}`}>
              <button className="channel-selector" aria-label={`Select ${title} column ${String.fromCharCode(65 + i)}`}
                aria-pressed={columnSelected(i)} onClick={() => selectColumn(i)}>{String.fromCharCode(65 + i)}</button>
            </th>)}
          </tr>
          <tr className="header-month-row">
            <th className="channel-row-number">1</th><th className={`channel-label ${columnSelected(0) ? 'channel-selected' : ''}`}>Period</th>
            {periods.map((p, i) => <th key={i} className={columnSelected(i + 1) ? 'channel-selected' : ''}>{p.label}</th>)}
          </tr>
          <tr className="header-location-row">
            <th className="channel-row-number">2</th><th className={`channel-label ${columnSelected(0) ? 'channel-selected' : ''}`}>Location</th>
            {periods.map((p, i) => <th key={i} className={columnSelected(i + 1) ? 'channel-selected' : ''}>{metricKey === 'growth' ? 'Growth % Age' : locationName}</th>)}
          </tr>
        </thead>
        <tbody>{rows.map((row, i) => {
          const selected = selection?.section === metricKey && selection.type === 'row' && selection.key === row.key;
          return <tr key={row.key} className={`${row.highlight ? `highlight-${row.highlight}` : ''} ${selected ? 'channel-selected-row' : ''}`}>
            <th className="channel-row-number" scope="row"><button className="channel-selector"
              aria-label={`Select ${row.label} row`} aria-pressed={selected}
              onClick={() => onSelect(selected ? null : { section: metricKey, type: 'row', key: row.key, label: row.label })}>{i + 3}</button></th>
            <td className={`row-label-cell channel-label ${columnSelected(0) ? 'channel-selected' : ''}`}>{row.label}</td>
            {periods.map((p, c) => {
              const value = (metricKey === 'growth' ? p.growth?.[row.key] : p.data?.[metricKey]?.[row.key]) || 0;
              return <td key={c} className={`data-cell ${metricKey === 'growth' ? value < 0 ? 'growth-negative' : 'growth-positive' : ''} ${columnSelected(c + 1) ? 'channel-selected' : ''}`} style={{ textAlign: 'right' }}>{formatter(value)}</td>;
            })}
          </tr>;
        })}</tbody>
      </table>
    </section>
  );
}
