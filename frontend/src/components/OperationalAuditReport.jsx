import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { ActionIcon, Group, Modal, TextInput, Tooltip } from '@mantine/core';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Maximize2,
  Minimize2,
  Download, 
  Printer, 
  RefreshCw, 
  Store, 
  Calendar, 

} from 'lucide-react';

export default function OperationalAuditReport({ locations = [] }) {
  const [selectedLocation, setSelectedLocation, outletOptions, outletValue] = useOutletFilter(locations, '15');
  const [selectedDate, setSelectedDate] = useState('2026-10-19');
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
      const res = await reportFetch(`/api/reports/operational-audit?locationId=${selectedLocation}&month=${selectedMonth}&singleDate=${selectedDate}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const json = await res.json();
      if (!controller.signal.aborted) setReportData(json);
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Failed to load operational audit:', err);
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
    downloadReport(`/api/reports/operational-audit/export?locationId=${selectedLocation}&month=${selectedMonth}&singleDate=${selectedDate}`);
  };

  const handlePrint = () => {
    window.print();
  };

  // Indian Rupee Formatter
  const formatINR = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '0.00';
    return Number(val).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  // Percent Formatter
  const formatPct = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '0.00%';
    return `${Number(val).toFixed(2)}%`;
  };

  const mtd = reportData?.mtdPeriod?.data;
  const single = reportData?.singleDatePeriod?.data;
  const locName = reportData?.locationName || 'Bailey Road';
  const mtdLabel = reportData?.mtdPeriod?.label || 'October-2026';
  const singleLabel = reportData?.singleDatePeriod?.label || selectedDate;

  const mtdTotalSale = mtd?.sales?.totalSale || 1;
  const singleTotalSale = single?.sales?.totalSale || 1;

  // Safe percentage calculator
  const calcPct = (val, base) => {
    if (!base || base === 0) return 0;
    return (val / base) * 100;
  };

  const auditTable = mtd && single ? (
            <table className="excel-audit-table">
              <thead>
                <tr className="audit-header-row">
                  <th style={{ width: '36%', textAlign: 'left' }}>{locName}</th>
                  <th style={{ width: '20%', textAlign: 'right' }}>{mtdLabel}</th>
                  <th style={{ width: '12%', textAlign: 'right' }}>% Age</th>
                  <th style={{ width: '20%', textAlign: 'right' }}>{singleLabel}</th>
                  <th style={{ width: '12%', textAlign: 'right' }}>% Age</th>
                </tr>
              </thead>
              <tbody>
                {/* 1. SALES BREAKDOWN */}
                <tr className="audit-data-row">
                  <td className="audit-item-cell">Shop Sale</td>
                  <td className="audit-num-cell">{formatINR(mtd.sales.shop)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(mtd.sales.shop, mtdTotalSale))}</td>
                  <td className="audit-num-cell">{formatINR(single.sales.shop)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(single.sales.shop, singleTotalSale))}</td>
                </tr>
                <tr className="audit-data-row">
                  <td className="audit-item-cell">Resto Sale</td>
                  <td className="audit-num-cell">{formatINR(mtd.sales.resto)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(mtd.sales.resto, mtdTotalSale))}</td>
                  <td className="audit-num-cell">{formatINR(single.sales.resto)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(single.sales.resto, singleTotalSale))}</td>
                </tr>
                <tr className="audit-data-row">
                  <td className="audit-item-cell">Swiggy Sale</td>
                  <td className="audit-num-cell">{formatINR(mtd.sales.swiggy)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(mtd.sales.swiggy, mtdTotalSale))}</td>
                  <td className="audit-num-cell">{formatINR(single.sales.swiggy)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(single.sales.swiggy, singleTotalSale))}</td>
                </tr>
                <tr className="audit-data-row">
                  <td className="audit-item-cell">Zomato Sale</td>
                  <td className="audit-num-cell">{formatINR(mtd.sales.zomato)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(mtd.sales.zomato, mtdTotalSale))}</td>
                  <td className="audit-num-cell">{formatINR(single.sales.zomato)}</td>
                  <td className="audit-pct-cell">{formatPct(calcPct(single.sales.zomato, singleTotalSale))}</td>
                </tr>
                <tr className="audit-subtotal-row total-sale-row">
                  <td className="audit-item-cell font-bold">Total Sale</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.sales.totalSale)}</td>
                  <td className="audit-pct-cell font-bold">100.00%</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.sales.totalSale)}</td>
                  <td className="audit-pct-cell font-bold">100.00%</td>
                </tr>

                {/* 2. PURCHASE */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Purchase</td>
                </tr>
                {mtd.purchases.items.map((item, idx) => {
                  const sItem = single.purchases.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{formatINR(item.amount)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{formatINR(sItem?.amount || 0)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Sale</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.purchases.totalPurchase)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.purchases.totalPurchase, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.purchases.totalPurchase)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.purchases.totalPurchase, singleTotalSale))}</td>
                </tr>

                {/* 3. PURCHASE RETURN */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Purchase Return</td>
                </tr>
                {mtd.purchaseReturns.items.map((item, idx) => {
                  const sItem = single.purchaseReturns.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{formatINR(item.amount)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{formatINR(sItem?.amount || 0)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Sale</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.purchaseReturns.totalPurchaseReturn)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.purchaseReturns.totalPurchaseReturn, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.purchaseReturns.totalPurchaseReturn)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.purchaseReturns.totalPurchaseReturn, singleTotalSale))}</td>
                </tr>

                {/* 4. WASTAGE */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Wastage</td>
                </tr>
                {mtd.wastage.items.map((item, idx) => {
                  const sItem = single.wastage.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{formatINR(item.amount)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{formatINR(sItem?.amount || 0)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Sale</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.wastage.totalWastage)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.wastage.totalWastage, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.wastage.totalWastage)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.wastage.totalWastage, singleTotalSale))}</td>
                </tr>

                {/* 5. CANCELLATION ZOMATO */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Cancellation Zomato</td>
                </tr>
                {mtd.cancellationZomato.items.map((item, idx) => {
                  const sItem = single.cancellationZomato.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{formatINR(item.amount)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{formatINR(sItem?.amount || 0)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Return</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.cancellationZomato.totalZomatoCancel)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.cancellationZomato.totalZomatoCancel, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.cancellationZomato.totalZomatoCancel)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.cancellationZomato.totalZomatoCancel, singleTotalSale))}</td>
                </tr>

                {/* 6. CANCELLATION SWIGGY */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Cancellation Swiggy</td>
                </tr>
                {mtd.cancellationSwiggy.items.map((item, idx) => {
                  const sItem = single.cancellationSwiggy.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{formatINR(item.amount)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{formatINR(sItem?.amount || 0)}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Return</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.cancellationSwiggy.totalSwiggyCancel)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.cancellationSwiggy.totalSwiggyCancel, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.cancellationSwiggy.totalSwiggyCancel)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.cancellationSwiggy.totalSwiggyCancel, singleTotalSale))}</td>
                </tr>

                {/* 7. OTHER DATA */}
                <tr className="audit-section-header-row">
                  <td colSpan={5}>Other Data</td>
                </tr>
                {mtd.otherData.items.map((item, idx) => {
                  const sItem = single.otherData.items[idx];
                  return (
                    <tr key={idx} className="audit-data-row">
                      <td className="audit-item-cell">{item.name}</td>
                      <td className="audit-num-cell">{item.amount > 0 ? formatINR(item.amount) : ''}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(item.amount, mtdTotalSale))}</td>
                      <td className="audit-num-cell">{sItem?.amount > 0 ? formatINR(sItem.amount) : ''}</td>
                      <td className="audit-pct-cell">{formatPct(calcPct(sItem?.amount || 0, singleTotalSale))}</td>
                    </tr>
                  );
                })}
                <tr className="audit-grand-subtotal-row">
                  <td className="audit-item-cell font-bold">Total Other Data</td>
                  <td className="audit-num-cell font-bold">{formatINR(mtd.otherData.totalOtherData)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(mtd.otherData.totalOtherData, mtdTotalSale))}</td>
                  <td className="audit-num-cell font-bold">{formatINR(single.otherData.totalOtherData)}</td>
                  <td className="audit-pct-cell font-bold">{formatPct(calcPct(single.otherData.totalOtherData, singleTotalSale))}</td>
                </tr>
              </tbody>
            </table>
  ) : null;
  const auditSheet = (
    <div className={`channel-sheet audit-sheet${fullView ? ' channel-sheet-full' : ''}`}
      onKeyDown={event => { if (event.key === 'Escape') setSelection(null); }}>
      <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Operational audit spreadsheet">
        {auditTable && <AuditGrid table={auditTable} selection={selection} onSelect={setSelection} />}
      </div>
      <div className="channel-sheet-footer">
        <span className="channel-sheet-tab">Operational audit</span>
        <span className="channel-sheet-status">{selection ? `${selection.type === 'column' ? `Column ${String.fromCharCode(65 + selection.index)}` : `Row ${selection.index + 2}`} selected · ` : ''}{locName} · {mtdLabel} / {singleLabel}</span>
        <Group gap={4}>
          <Tooltip label="Download Excel"><ActionIcon size="sm" variant="subtle" color="gray" aria-label="Download audit Excel"
            onClick={handleExportExcel}><Download size={15} /></ActionIcon></Tooltip>
          <Tooltip label={fullView ? 'Exit full view' : 'Full view'}><ActionIcon size="sm" variant="subtle" color="gray"
            aria-label={fullView ? 'Exit audit full view' : 'Audit full view'} onClick={() => setFullView(value => !value)}>
            {fullView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </ActionIcon></Tooltip>
        </Group>
      </div>
    </div>
  );

  return (
    <div className="operational-audit-container channel-minimal" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* 1. Header Toolbar & Controls */}
      <div className="dashboard-card" style={{ padding: '0.85rem 1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.85rem' }}>
          {/* Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2 style={{ fontSize: '0.95rem', fontWeight: 600 }}>Store Performance & Operational Audit</h2>

              </div>

            </div>
          </div>

          {/* Filters & Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <OutletFilter size="xs" aria-label="Audit outlet" value={outletValue}
              leftSection={<Store size={14} />} w={190} onChange={value => value && setSelectedLocation(value)} data={outletOptions} />
            <TextInput size="xs" type="date" aria-label="Audit date" title="Month is calculated from this date"
              leftSection={<Calendar size={14} />}
              value={selectedDate} w={150} onChange={e => { if (e.currentTarget.value) setSelectedDate(e.currentTarget.value); }} />
            <ActionIcon size="md" variant="default" aria-label="Print audit" onClick={handlePrint}><Printer size={15} /></ActionIcon>
            <ActionIcon size="md" variant="default" aria-label="Refresh audit" loading={loading} onClick={fetchReport}><RefreshCw size={15} /></ActionIcon>
          </div>
        </div>

      </div>
      {mtd && <div className="channel-summary" aria-label="Operational audit summary">
        <span>Revenue <strong>₹{formatINR(mtd.sales.totalSale)}</strong></span>
        <span>Purchases <strong>₹{formatINR(mtd.purchases.totalPurchase)}</strong></span>
        <span>Wastage <strong>₹{formatINR(mtd.wastage.totalWastage)}</strong></span>
        <span>Cancellations <strong>₹{formatINR(mtd.cancellationZomato.totalZomatoCancel + mtd.cancellationSwiggy.totalSwiggyCancel)}</strong></span>
        <span className="channel-summary-period">{locName} · {mtdLabel}</span>
      </div>}

      {/* Loading & Error States */}
      {loading && (
        <div className="dashboard-card loading-box" style={{ padding: '3rem' }}>
          <div className="spinner" />
          <p style={{ marginTop: '1rem', fontWeight: 600 }}>Calculating operational audit & purchase ratios for {locName}...</p>
        </div>
      )}

      {error && !loading && (
        <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center', color: '#EF4444' }}>
          <p>Failed to load report: {error}</p>
          <button className="btn-preset" onClick={fetchReport} style={{ marginTop: '1rem' }}>Retry</button>
        </div>
      )}

      {!fullView && <ReportCharts id="audit" report={reportData} loading={loading} error={error} onExport={handleExportExcel}>{!loading && reportData && mtd && single && auditSheet}</ReportCharts>}
      {!loading && reportData && mtd && single && <>
        <Modal opened={fullView} onClose={() => setFullView(false)} fullScreen
          title="Store Performance & Operational Audit" styles={{ body: { padding: 12 }, header: { minHeight: 48 } }}>
          {auditSheet}
        </Modal>
      </>}

    </div>
  );
}

// Add spreadsheet navigation while preserving the audit's data and formatting.
function AuditGrid({ table, selection, onSelect }) {
  const columnSelected = index => selection?.type === 'column' && selection.index === index;
  const decorateCells = row => React.Children.toArray(row.props.children).map((cell, index) =>
    React.cloneElement(cell, {
      key: index,
      className: `${cell.props.className || ''} ${index === 0 ? 'channel-label' : ''} ${!cell.props.colSpan && columnSelected(index) ? 'channel-selected' : ''}`,
      style: { ...cell.props.style, width: undefined }
    }));
  return React.cloneElement(table, { className: 'excel-audit-table channel-grid' },
    <colgroup key="columns"><col style={{ width: 44 }} /><col style={{ width: 280 }} /><col style={{ width: 180 }} /><col style={{ width: 110 }} /><col style={{ width: 180 }} /><col style={{ width: 110 }} /></colgroup>,
    ...React.Children.toArray(table.props.children).map(section => {
      const rows = React.Children.toArray(section.props.children);
      if (section.type === 'thead') return <thead key="head">
        <tr className="channel-column-letters">
          <th className="channel-row-number"><button className="channel-selector" aria-label="Clear audit selection" onClick={() => onSelect(null)}>◢</button></th>
          {Array.from({ length: 5 }, (_, index) => <th key={index} className={`${index === 0 ? 'channel-label' : ''} ${columnSelected(index) ? 'channel-selected' : ''}`}>
            <button className="channel-selector" aria-label={`Select audit column ${String.fromCharCode(65 + index)}`}
              aria-pressed={columnSelected(index)} onClick={() => onSelect(columnSelected(index) ? null : { type: 'column', index })}>{String.fromCharCode(65 + index)}</button>
          </th>)}
        </tr>
        {rows.map((row, index) => React.cloneElement(row, { key: index }, <th className="channel-row-number">{index + 1}</th>, ...decorateCells(row)))}
      </thead>;
      return <tbody key="body">{rows.map((row, index) => {
        const selected = selection?.type === 'row' && selection.index === index;
        return React.cloneElement(row, { key: index, className: `${row.props.className || ''} ${selected ? 'channel-selected-row' : ''}` },
          <th className="channel-row-number" scope="row"><button className="channel-selector" aria-label={`Select audit row ${index + 2}`}
            aria-pressed={selected} onClick={() => onSelect(selected ? null : { type: 'row', index })}>{index + 2}</button></th>, ...decorateCells(row));
      })}</tbody>;
    })
  );
}
