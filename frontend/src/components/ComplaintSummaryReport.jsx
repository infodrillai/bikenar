import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { ActionIcon, Alert, Group, Modal, TextInput, Tooltip } from '@mantine/core';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Maximize2,
  Minimize2,
  Download, 
  Printer, 
  RefreshCw, 
  Calendar, 

  Store
} from 'lucide-react';

export default function ComplaintSummaryReport({ locations = [] }) {
  const [selectedLocation, setSelectedLocation, outletOptions, outletValue] = useOutletFilter(locations, '15');
  const [selectedDate, setSelectedDate] = useState('2026-10-21');
  const selectedMonth = selectedDate.slice(0, 7);
  const [fullView, setFullView] = useState(false);
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [error, setError] = useState(null);

  const pendingReport = useRef(null);
  const fetchReport = async () => {
    pendingReport.current?.abort();
    const controller = new AbortController();
    pendingReport.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await reportFetch(`/api/reports/complaint-summary?locationId=${selectedLocation}&month=${selectedMonth}&singleDate=${selectedDate}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      if (!controller.signal.aborted) setReportData(json);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Failed to load complaint summary:', err);
      setError(err.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
    return () => pendingReport.current?.abort();
  }, [selectedLocation, selectedMonth, selectedDate]);

  // Export to Excel
  const handleExportExcel = () => {
    downloadReport(`/api/reports/complaint-summary/export?locationId=${selectedLocation}&month=${selectedMonth}&singleDate=${selectedDate}`);
  };

  const handlePrint = () => {
    window.print();
  };

  // Decimal Formatter (0.00)
  const formatNum = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '0.00';
    return Number(val).toFixed(2);
  };

  const zomato = reportData?.zomato;
  const swiggy = reportData?.swiggy;
  const totalSummary = reportData?.totalSummary;
  const mtdLabel = reportData?.mtdLabel || 'October-2026';
  const singleDateLabel = reportData?.singleDateLabel || '21-October-2026';
  const locName = reportData?.locationName || 'Bailey Road';

  const complaintSheet = (
    <div className={`channel-sheet complaint-sheet${fullView ? ' channel-sheet-full' : ''}`}
      onKeyDown={event => { if (event.key === 'Escape') setSelection(null); }}>
      <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Complaint audit spreadsheet">
        {[
          ['zomato', 'Zomato Complaint', zomato],
          ['swiggy', 'Swiggy Complaint', swiggy],
          ['total', 'Total Complaint Summary', totalSummary]
        ].map(([key, title, data]) => <ComplaintGrid key={key} section={key} title={title} data={data}
          mtdLabel={mtdLabel} dayLabel={singleDateLabel} selection={selection} onSelect={setSelection} formatNum={formatNum} />)}
      </div>
      <div className="channel-sheet-footer">
        <span className="channel-sheet-tab">Complaint audit</span>
        <span className="channel-sheet-status">{selection ? `${selection.section} · ${selection.type === 'column' ? `Column ${String.fromCharCode(65 + selection.index)}` : selection.label} selected · ` : ''}{locName} · {mtdLabel}</span>
        <Group gap={4}>
          <Tooltip label="Download Excel"><ActionIcon size="sm" variant="subtle" color="gray" aria-label="Download complaints Excel"
            onClick={handleExportExcel}><Download size={15} /></ActionIcon></Tooltip>
          <Tooltip label={fullView ? 'Exit full view' : 'Full view'}><ActionIcon size="sm" variant="subtle" color="gray"
            aria-label={fullView ? 'Exit complaints full view' : 'Complaints full view'} onClick={() => setFullView(value => !value)}>
            {fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </ActionIcon></Tooltip>
        </Group>
      </div>
    </div>
  );

  return (
    <div className="complaint-container">
      <div className="dashboard-card" style={{ padding: '0.85rem 1rem', boxShadow: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>Customer Complaint Audit & Summary</h2>
          <Group gap="xs">
            <OutletFilter size="xs" aria-label="Complaint outlet" value={outletValue}
              leftSection={<Store size={14} />} w={190} onChange={value => value && setSelectedLocation(value)} data={outletOptions} />
            <TextInput size="xs" type="date" aria-label="Complaint audit date" title="Month calculated from this date"
              leftSection={<Calendar size={14} />} value={selectedDate} w={150}
              onChange={e => { if (e.currentTarget.value) setSelectedDate(e.currentTarget.value); }} />

            <ActionIcon size="md" variant="default" aria-label="Print complaints" onClick={handlePrint}><Printer size={15} /></ActionIcon>
            <ActionIcon size="md" variant="default" aria-label="Refresh complaints" loading={loading} onClick={fetchReport}><RefreshCw size={15} /></ActionIcon>
          </Group>
        </div>
      </div>
      <div className="channel-summary" aria-label="Complaint summary">
        <span>Monthly <strong>{formatNum(totalSummary?.totalMtd)}</strong></span>
        <span>Daily <strong>{formatNum(totalSummary?.totalDay)}</strong></span>
        <span>Zomato <strong>{formatNum(zomato?.totalMtd)}</strong></span>
        <span>Swiggy <strong>{formatNum(swiggy?.totalMtd)}</strong></span>
        <span className="channel-summary-period">{locName} · {mtdLabel}</span>
      </div>
      {error && <Alert color="red" title="Unable to load complaint report" role="alert">{error}</Alert>}
      {loading && <span role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading complaints…</span>}
      {!fullView && <ReportCharts id="complaints" report={reportData} loading={loading} error={error} onExport={handleExportExcel}>{complaintSheet}</ReportCharts>}
      <Modal opened={fullView} onClose={() => setFullView(false)} fullScreen
        title="Customer Complaint Audit & Summary" styles={{ body: { padding: 12 }, header: { minHeight: 48 } }}>
        {complaintSheet}
      </Modal>


    </div>
  );
}

function ComplaintGrid({ section, title, data, mtdLabel, dayLabel, selection, onSelect, formatNum }) {
  const isColumn = index => selection?.section === section && selection.type === 'column' && selection.index === index;
  const selectColumn = index => onSelect(isColumn(index) ? null : { section, type: 'column', index });
  const rows = [...(data?.rows || []), { category: 'Total', mtd: data?.totalMtd || 0, day: data?.totalDay || 0, total: true }];
  return <section className="channel-sheet-section" aria-label={title}>
    <div className="channel-section-title">{title}</div>
    <table className="excel-complaint-table channel-grid">
      <colgroup><col style={{ width: 44 }} /><col style={{ width: 280 }} /><col style={{ width: 220 }} /><col style={{ width: 220 }} /></colgroup>
      <thead>
        <tr className="channel-column-letters">
          <th className="channel-row-number"><button className="channel-selector" aria-label={`Clear ${title} selection`} onClick={() => onSelect(null)}>◢</button></th>
          {[0, 1, 2].map(index => <th key={index} className={`${index === 0 ? 'channel-label' : ''} ${isColumn(index) ? 'channel-selected' : ''}`}>
            <button className="channel-selector" aria-label={`Select ${title} column ${String.fromCharCode(65 + index)}`}
              aria-pressed={isColumn(index)} onClick={() => selectColumn(index)}>{String.fromCharCode(65 + index)}</button>
          </th>)}
        </tr>
        <tr className={section === 'total' ? 'complaint-hdr-pink' : 'complaint-hdr-gray'}>
          <th className="channel-row-number">1</th>
          {['Category', mtdLabel, dayLabel].map((label, index) => <th key={index}
            className={`${index === 0 ? 'channel-label' : ''} ${isColumn(index) ? 'channel-selected' : ''}`}
            style={{ textAlign: index === 0 ? 'left' : 'right' }}>{label}</th>)}
        </tr>
      </thead>
      <tbody>{rows.map((row, index) => {
        const selected = selection?.section === section && selection.type === 'row' && selection.label === row.category;
        return <tr key={index} className={`${row.total ? 'complaint-total-row' : ''} ${selected ? 'channel-selected-row' : ''}`}>
          <th className="channel-row-number" scope="row"><button className="channel-selector"
            aria-label={`Select ${title} ${row.category} row`} aria-pressed={selected}
            onClick={() => onSelect(selected ? null : { section, type: 'row', label: row.category })}>{index + 2}</button></th>
          <td className={`complaint-cat-cell channel-label ${isColumn(0) ? 'channel-selected' : ''}`}>{row.category}</td>
          <td className={`complaint-num-cell ${isColumn(1) ? 'channel-selected' : ''}`}>{formatNum(row.mtd)}</td>
          <td className={`complaint-num-cell ${isColumn(2) ? 'channel-selected' : ''}`}>{formatNum(row.day)}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
