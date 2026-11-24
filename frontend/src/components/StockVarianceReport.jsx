import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { ActionIcon, Alert, Button, Group, Modal, Select, Tooltip, SegmentedControl, TextInput } from '@mantine/core';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Maximize2,
  Minimize2,
  Download, 
  Printer, 
  RefreshCw, 
  Calendar, 
  Store, 

  Search, 



 
  Filter,
} from 'lucide-react';

export default function StockVarianceReport({ locations = [] }) {
  const [selectedLocation, setSelectedLocation, outletOptions, outletValue] = useOutletFilter(locations, '15', { allLabel: null });
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [dateMode, setDateMode] = useState('asOf');
  const startDate = dateMode === 'day' ? selectedDate : selectedDate ? `${selectedDate.slice(0, 7)}-01` : '';
  const endDate = selectedDate;
  const validDates = Boolean(selectedDate);
  const [selectedGroup, setSelectedGroup] = useState('Bakery'); // Default to Bakery as in screenshot
  const [reportView, setReportView] = useState('consolidated');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'discrepancy' | 'shortage' | 'surplus'
  const [fullView, setFullView] = useState(false);
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [error, setError] = useState(null);

  const pendingReport = useRef(null);
  const fetchReport = async () => {
    if (!validDates) return;
    pendingReport.current?.abort();
    const controller = new AbortController();
    pendingReport.current = controller;
    setLoading(true);
    setError(null);
    try {
      const url = `/api/reports/stock-variance?locationId=${selectedLocation}&startDate=${startDate}&endDate=${endDate}&group=${selectedGroup}&search=${encodeURIComponent(searchQuery)}&view=${reportView}&dateMode=${dateMode}`;
      const res = await reportFetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      if (!controller.signal.aborted) setReportData(json);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Failed to load stock variance report:', err);
      setError(err.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
    return () => pendingReport.current?.abort();
  }, [selectedLocation, selectedDate, dateMode, selectedGroup, reportView]);

  // Export to Excel
  const handleExportExcel = () => {
    if (!validDates) return;
    const url = `/api/reports/stock-variance/export?locationId=${selectedLocation}&startDate=${startDate}&endDate=${endDate}&group=${selectedGroup}&search=${encodeURIComponent(searchQuery)}&view=${reportView}&dateMode=${dateMode}`;
    downloadReport(url);
  };

  const handlePrint = () => {
    window.print();
  };

  // Helper to format quantity numbers: 0 -> '-', positive -> 'X.XX', negative -> '(X.XX)'
  const fmtQty = (val) => {
    if (val === null || val === undefined || isNaN(val) || Math.abs(Number(val)) < 0.001) {
      return '-';
    }
    const num = Number(val);
    if (num < 0) {
      return `(${Math.abs(num).toFixed(2)})`;
    }
    return num.toFixed(2);
  };

  const rows = reportData?.rows || [];
  const colMonth = reportData?.colMonthLabel || (selectedDate ? `${dateMode === 'day' ? 'On' : 'As of'} ${new Date(`${selectedDate}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : 'Select a date');
  const locName = reportData?.locationName || 'Bailey Road';

  // Client-side filtering by status if user selects
  const filteredRows = rows.filter(r => {
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const match = r.productName.toLowerCase().includes(q) || 
                    r.subGroup.toLowerCase().includes(q) || 
                    r.group.toLowerCase().includes(q) ||
                    r.sourceProducts?.some(p => p.productName.toLowerCase().includes(q) || String(p.productId).toLowerCase().includes(q));
      if (!match) return false;
    }

    if (statusFilter === 'discrepancy') return Math.abs(r.varianceQty) > 0.001;
    if (statusFilter === 'shortage') return r.varianceQty < -0.001;
    if (statusFilter === 'surplus') return r.varianceQty > 0.001;
    return true;
  });

  const sheetContent = (
      <div className={`variance-sheet${fullView ? ' variance-sheet-full' : ''}`} data-selected-column={selection?.type === 'column' ? selection.index : undefined}
        onKeyDown={event => { if (event.key === 'Escape') setSelection(null); }}>
      <div className="variance-table-wrapper" tabIndex={0} role="region" aria-label="Stock variance spreadsheet">
        <table className="variance-table">
          <colgroup>
            {[44, 100, 130, 240, 65, ...Array(19).fill(120)].map((width, i) => <col key={i} style={{ width }} />)}
          </colgroup>
          <thead>
            <tr className="variance-column-letters">
              <th className="variance-row-number">
                <button className="variance-selector" aria-label="Clear selection" title="Clear selection (Escape)"
                  onClick={() => setSelection(null)}>◢</button>
              </th>
              {Array.from({ length: 23 }, (_, i) => (
                <th key={i} className={i < 3 ? `variance-sticky-${i + 1}` : ''} scope="col">
                  <button className="variance-selector" aria-label={`Select column ${String.fromCharCode(65 + i)}`}
                    aria-pressed={selection?.type === 'column' && selection.index === i}
                    onClick={() => setSelection(current => current?.type === 'column' && current.index === i ? null : { type: 'column', index: i })}>
                    {String.fromCharCode(65 + i)}
                  </button>
                </th>
              ))}
            </tr>
            {/* Row 1: Month labels above sales columns */}
            <tr>
              <th className="variance-row-number" scope="row">1</th>
              <th colSpan="9" className="variance-hdr-std" style={{ borderRight: '1px solid #D9D9D9' }}></th>
              <th colSpan="4" className="variance-hdr-sales" style={{ textAlign: 'center', fontWeight: 800 }}>
                {colMonth}
              </th>
              <th colSpan="10" className="variance-hdr-std"></th>
            </tr>

            {/* Row 2: All 23 column headers */}
            <tr>
              <th className="variance-row-number" scope="row">2</th>
              {/* Grouping */}
              <th className="variance-hdr-std variance-sticky-1" style={{ textAlign: 'left', minWidth: '100px' }}>Group</th>
              <th className="variance-hdr-std variance-sticky-2" style={{ textAlign: 'left', minWidth: '130px' }}>Sub Group</th>
              <th className="variance-hdr-std variance-sticky-3" style={{ textAlign: 'left', minWidth: '220px' }}>Product Name</th>
              <th className="variance-hdr-std" style={{ textAlign: 'center', width: '65px' }}>Unit</th>

              {/* Inflow */}
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px' }}>Opening Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px' }}>Purchase Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '110px' }}>Transfer In Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '105px' }}>Production Qty</th>
              <th className="variance-hdr-totalqty" style={{ textAlign: 'right', minWidth: '95px' }}>Total Qty</th>

              {/* Sales */}
              <th className="variance-hdr-sales" style={{ textAlign: 'right', minWidth: '110px' }}>Ala Carte Sale</th>
              <th className="variance-hdr-sales" style={{ textAlign: 'right', minWidth: '105px' }}>Swiggy Sale</th>
              <th className="variance-hdr-sales" style={{ textAlign: 'right', minWidth: '105px' }}>Zomato Sale</th>
              <th className="variance-hdr-totalsale" style={{ textAlign: 'right', minWidth: '100px' }}>Total Sale</th>

              {/* Outflows */}
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px' }}>Sale Challan</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '115px' }}>Transfer Out Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '90px' }}>Return Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px' }}>Wastage Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '85px' }}>Staff Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '120px' }}>Consumption Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '150px', fontWeight: 800 }}>Total Consumption Qty</th>

              {/* Balances & Variance */}
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px', fontWeight: 700 }}>Closing Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '95px', fontWeight: 700 }}>Physical Qty</th>
              <th className="variance-hdr-std" style={{ textAlign: 'right', minWidth: '105px', fontWeight: 800 }}>Variance Qty</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length > 0 ? (
              filteredRows.map((r, idx) => (
                <tr key={r.productId || idx} className={selection?.type === 'row' && selection.id === r.productId ? 'variance-selected-row' : ''}>
                  <th className="variance-row-number" scope="row">
                    <button className="variance-selector" aria-label={`Select row ${idx + 3}: ${r.productName}`}
                      aria-pressed={selection?.type === 'row' && selection.id === r.productId}
                      onClick={() => setSelection(current => current?.type === 'row' && current.id === r.productId ? null : { type: 'row', id: r.productId })}>
                      {idx + 3}
                    </button>
                  </th>
                  <td className="variance-cell-text variance-sticky-1" style={{ fontWeight: 600 }}>{r.group}</td>
                  <td className="variance-cell-text variance-sticky-2">{r.subGroup}</td>
                  <td className="variance-cell-text variance-sticky-3" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    {r.productName}
                  </td>
                  <td style={{ textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{r.unit}</td>

                  {/* Inflow */}
                  <td className="variance-cell-num">{fmtQty(r.openingQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.purchaseQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.transferInQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.productionQty)}</td>
                  <td className="variance-cell-num variance-cell-totalqty">{fmtQty(r.totalQty)}</td>

                  {/* Sales */}
                  <td className="variance-cell-num">{fmtQty(r.alaCarteSale)}</td>
                  <td className="variance-cell-num">{fmtQty(r.swiggySale)}</td>
                  <td className="variance-cell-num">{fmtQty(r.zomatoSale)}</td>
                  <td className="variance-cell-num variance-cell-totalsale">{fmtQty(r.totalSale)}</td>

                  {/* Outflow */}
                  <td className="variance-cell-num">{fmtQty(r.saleChallan)}</td>
                  <td className="variance-cell-num">{fmtQty(r.transferOutQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.returnQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.wastageQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.staffQty)}</td>
                  <td className="variance-cell-num">{fmtQty(r.consumptionQty)}</td>
                  <td className="variance-cell-num variance-cell-outflow">{fmtQty(r.totalConsumptionQty)}</td>

                  {/* Closing Qty */}
                  <td className="variance-cell-num" style={{ fontWeight: 700 }}>
                    {fmtQty(r.closingQty)}
                  </td>

                  {/* Physical Qty */}
                  <td className="variance-cell-num">
                    {fmtQty(r.physicalQty)}
                  </td>

                  {/* Variance Qty: Red badge for negative shortage, Green for positive surplus */}
                  <td style={{ textAlign: 'right' }}>
                    {r.varianceQty < -0.001 ? (
                      <span className="variance-badge-red">
                        {fmtQty(r.varianceQty)}
                      </span>
                    ) : r.varianceQty > 0.001 ? (
                      <span className="variance-badge-green">
                        {fmtQty(r.varianceQty)}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>-</span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="24" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  {loading ? 'Computing stock variance from POS transactions...' : 'No items match the selected group or search filter.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="variance-sheet-footer">
        <span className="variance-sheet-tab">Stock variance</span>
        <span>{selection?.type === 'column' ? `Column ${String.fromCharCode(65 + selection.index)} selected · ` :
          selection?.type === 'row' && filteredRows.some(row => row.productId === selection.id) ? `Row ${filteredRows.findIndex(row => row.productId === selection.id) + 3} selected · ` : ''}{filteredRows.length} rows · {reportView === 'consolidated' ? 'Consolidated' : 'Separate'} · {colMonth}</span>
        <Group gap={4}>
          <Tooltip label="Download Excel">
            <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Download Excel"
              disabled={!validDates} onClick={handleExportExcel}><Download size={15} /></ActionIcon>
          </Tooltip>
          <Tooltip label={fullView ? 'Exit full view' : 'Full view'}>
            <ActionIcon size="sm" variant="subtle" color="gray" aria-label={fullView ? 'Exit full view' : 'Full view'}
              onClick={() => setFullView(value => !value)}>
              {fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>
      </div>
  );

  return (
    <div className="variance-container variance-minimal">
      {/* 1. Header Toolbar */}
      <div className="dashboard-card" style={{ padding: '0.85rem 1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.85rem' }}>
          
          {/* Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Store Stock Audit & Inventory Variance Report
                </h2>

              </div>

            </div>
          </div>

          {/* Action & Filter Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            
            <OutletFilter size="xs" aria-label="Location" value={outletValue}
              onChange={value => value && setSelectedLocation(value)}
              leftSection={<Store size={14} />} w={185}
              data={outletOptions} />
            <SegmentedControl size="xs" aria-label="Date reporting mode" value={dateMode} onChange={setDateMode}
              data={[{ value: 'asOf', label: 'As of date' }, { value: 'day', label: 'Just date' }]} />
            <TextInput size="xs" type="date" aria-label="Report date" value={selectedDate}
              leftSection={<Calendar size={14} />} w={150}
              onChange={e => setSelectedDate(e.currentTarget.value)} />
            <Select size="xs" aria-label="Product group" value={selectedGroup}
              onChange={value => value && setSelectedGroup(value)}
              searchable allowDeselect={false} nothingFoundMessage="No groups found"
              leftSection={<Filter size={14} />} w={155}
              data={['Bakery', 'Sweet', 'Namkeen', 'Restaurant', 'Raw Material', { value: 'all', label: 'All Product Groups' }]} />
            <SegmentedControl size="xs" aria-label="Product reporting view" value={reportView} onChange={setReportView}
              data={[{ value: 'separate', label: 'Separate' }, { value: 'consolidated', label: 'Consolidated' }]} />
            <Button size="xs" variant="default" onClick={handleExportExcel} disabled={!validDates} leftSection={<Download size={14} />}>
              Export Excel
            </Button>
            <ActionIcon variant="default" size="md" onClick={handlePrint} aria-label="Print report">
              <Printer size={16} />
            </ActionIcon>
            <ActionIcon variant="default" size="md" onClick={fetchReport} loading={loading}
              disabled={!validDates} aria-label="Refresh live data">
              <RefreshCw size={16} />
            </ActionIcon>

          </div>
        </div>

        {/* Search Bar & Quick Status Pills */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem', marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
          
          <TextInput size="xs" aria-label="Search products" placeholder="Search products or variants…"
            value={searchQuery} onChange={e => setSearchQuery(e.currentTarget.value)}
            leftSection={<Search size={15} />} style={{ flex: '1 1 280px', maxWidth: 420 }}
            rightSection={searchQuery ? <ActionIcon variant="subtle" size="sm" aria-label="Clear search"
              onClick={() => setSearchQuery('')}>×</ActionIcon> : null} />
          <Group gap="xs">
            {[
              ['all', `All items (${rows.length})`, 'cyan'],
              ['discrepancy', `Discrepancies (${(reportData?.shortageCount || 0) + (reportData?.surplusCount || 0)})`, 'cyan'],
              ['shortage', `Shortage (${reportData?.shortageCount || 0})`, 'red'],
              ['surplus', `Surplus (${reportData?.surplusCount || 0})`, 'teal']
            ].map(([value, label, color]) => (
              <Button key={value} size="xs" color={color} variant={statusFilter === value ? 'light' : 'subtle'}
                aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>{label}</Button>
            ))}
          </Group>

        </div>
      </div>

      {error && <Alert color="red" title="Unable to load stock report" role="alert">{error}</Alert>}

      <div className="variance-summary" aria-label="Report summary">
        <span><strong>{reportData?.totalItems || 0}</strong> items</span>
        <span><strong>{reportData?.shortageCount || 0}</strong> shortages</span>
        <span><strong>{reportData?.surplusCount || 0}</strong> surplus</span>
        <span>Outflow <strong>{Math.round(reportData?.totalOutflow || 0).toLocaleString()}</strong></span>
        <span>Sales <strong>{Math.round(reportData?.totalSalesAll || 0).toLocaleString()}</strong></span>
        <span className="variance-summary-period">{locName} · {colMonth}</span>
      </div>

      {!fullView && <ReportCharts id="variance" report={reportData && { ...reportData, rows: filteredRows }} loading={loading} error={error} onExport={handleExportExcel}>{sheetContent}</ReportCharts>}
      <Modal opened={fullView} onClose={() => setFullView(false)} fullScreen
        title="Store Stock Audit & Inventory Variance Report"
        styles={{ body: { padding: 12 }, header: { minHeight: 48 } }}>
        {sheetContent}
      </Modal>

    </div>
  );
}
