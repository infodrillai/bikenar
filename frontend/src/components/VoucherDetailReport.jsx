import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import React, { useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, Pagination, SegmentedControl, Select, TextInput, Tooltip } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { Calendar, Download, Maximize2, Minimize2, Printer, RefreshCw, RotateCcw, Search, Store } from 'lucide-react';
const wastageColumns = [
  ['dataKey','Data',170],['date','Date',115],['locationName','Location',145],['group','Group',140],['subGroup','Sub Group',175],['product','Product',260],
  ['type','Type',95],['voucherNumber','Vch Number',150],['unit','Unit',70],['quantity','Qty',95],['purchaseRate','Pur Rate',100],['purchaseAmount','PRate Amount',125],
  ['saleAmount','SRate Amount',125],['productName','Product Name',260],['conversionQty','Conv Qty',100],['finalQty','Final Qty',105],['finalUnit','Final Unit',90],['remarks','Remarks',300]
];
const numeric = new Set(['saleRate','taxAmount','finalAmount','amount','quantity','purchaseRate','purchaseAmount','saleAmount','conversionQty','finalQty']);
const fmt = value => Number(value || 0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const dateLabel = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit',timeZone:'UTC'});

// Shared presentation for voucher-level wastage, supplier-return and transfer ledgers.
export default function VoucherDetailReport({ locations = [], kind = 'wastage' }) {
  const isOpening = kind === 'opening-stock';
  const isSalesReturn = kind === 'sales-return';
  const isChallan = kind === 'sales-challan';
  const isPurchase = kind === 'purchase';
  const isReturn = kind === 'purchase-return';
  const isProduction = kind === 'production';
  const isWastage = kind === 'wastage';
  const isConsumption = kind === 'consumption' || isProduction;
  const isSales = kind === 'sales';
  const isTransferIn = kind === 'transfer-in';
  const isTransfer = kind === 'transfer-out' || isTransferIn;
  const isAmountLedger = isOpening || isSalesReturn || isChallan || isPurchase || isReturn || isTransfer || isSales;
  const endpoint = isOpening ? 'opening-stock-detail' : isProduction ? 'production-detail' : isSalesReturn ? 'sales-return-detail' : isChallan ? 'sales-challan-detail' : isPurchase ? 'purchase-detail' : isConsumption ? 'consumption-detail' : isSales ? 'sales-detail' : isTransferIn ? 'transfer-in-detail' : isTransfer ? 'transfer-out-detail' : isReturn ? 'purchase-return-detail' : 'wastage-detail';
  const shortName = isOpening ? 'Opening stock' : isProduction ? 'Production' : isSalesReturn ? 'Sales return' : isChallan ? 'Sales challan' : isPurchase ? 'Purchase' : isConsumption ? 'Consumption' : isSales ? 'Sales' : isTransferIn ? 'Transfer in' : isTransfer ? 'Transfer out' : isReturn ? 'Purchase return' : 'Wastage';
  const title = isTransfer ? `Outlet Business & Stock Movement Analytics · Stock Transfer ${isTransferIn?'In':'Out'}` : `${isOpening ? 'Opening Stock' : isProduction ? 'Production' : isSalesReturn ? 'Sales Return' : isChallan ? 'Sales Challan' : isPurchase ? 'Purchase' : isConsumption ? 'Consumption' : isSales ? 'Sales' : isReturn ? 'Purchase Return' : 'Wastage'} Detail & Quantity Conversion`;
  const columns = isOpening ? [...wastageColumns.slice(1,6),...wastageColumns.slice(7,11),['amount','PRate Amount',125],...wastageColumns.slice(13,17)] : (isChallan || isSalesReturn) ? [['month','Month',115],...wastageColumns.slice(1,6),['voucherNumber','Vch Number',150],['customer','Customer',240],...wastageColumns.slice(8,10),['saleRate',isSalesReturn?'Sal Rate':'Rate',100],['amount','Amount',125],...wastageColumns.slice(13,17),...(isSalesReturn?[]:[['remarks','Remark',300]])] : isPurchase ? [...wastageColumns.slice(0,6),['voucherNumber','Vch Number',150],['supplier','Supplier',200],...wastageColumns.slice(8,11),['amount','Amount',125],['taxAmount','Tax Amt',110],['finalAmount','Final Amount',125],...wastageColumns.slice(13,17)] : isConsumption ? wastageColumns.filter(([key])=>!['dataKey','saleAmount','remarks'].includes(key)) : isSales ? [
    ['dataMonth','Data Month',280],['dataKey','Data',280],['month','Month',100],['date','Date',115],
    ...wastageColumns.slice(2,6),['voucherNumber','Vch Number',155],['customer','Customer',190],
    ['unit','Unit',70],['quantity','Qty',95],['saleRate','Sal Rate',100],['amount','Amount',125],['taxAmount','Tax Amt',110],['finalAmount','Final Amount',125],
    ['saleLocation','Sale Location',150],...wastageColumns.slice(13,17)
  ] : isTransfer ? [
    ['month','Month',115],['date','Date',115],...wastageColumns.slice(3,6),
    ['fromLocation','From Location',160],['toLocation','To Location',180],...wastageColumns.slice(7,11),
    ['amount','PRate Amount',125],...wastageColumns.slice(13,17)
  ] : isReturn ? [
    ...wastageColumns.slice(0,6),
    ['voucherNumber','Vch Number',150],['supplier','Supplier',200],
    ...wastageColumns.slice(8,11),['amount','Amount',125],...wastageColumns.slice(13)
  ] : wastageColumns;
  const [date,setDate] = useState(isOpening ? '2026-09-30' : isProduction ? '2026-10-19' : isSales ? '2025-10-31' : isSalesReturn ? '2026-10-11' : isChallan ? '2026-10-05' : isTransfer ? '2026-10-21' : isReturn ? '2026-10-15' : '2026-10-01');
  const [mode,setMode] = useState(!isOpening && isAmountLedger ? 'asOf' : 'day');
  const [location, setLocation, outletOptions, outletValue] = useOutletFilter(locations, isReturn || isProduction || isWastage ? 'all' : '15');
  const [toLocation, setToLocation, counterpartOptions, counterpartValue] = useOutletFilter(locations, 'all', {
    allLabel: isTransferIn ? 'All sources' : 'All destinations', scopeAll: false,
  });
  const [saleChannel,setSaleChannel] = useState('all');
  const [salesPage,setSalesPage] = useState({filter:'',page:1});
  const [group,setGroup] = useState('all');
  const [search,setSearch] = useState('');
  const [searchValue] = useDebouncedValue(search,300);
  const [reportView, setReportView] = useState(isSales || isSalesReturn || isReturn || isProduction || isWastage || isTransfer ? 'charts' : 'table');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [finalUnitFilter, setFinalUnitFilter] = useState('all');
  const [productionTopN, setProductionTopN] = useState('10');
  const [wastageMetric, setWastageMetric] = useState('amount');
  const [transferMetric, setTransferMetric] = useState('amount');
  const [report,setReport] = useState(null);
  const [comparisonReport,setComparisonReport] = useState(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState(null);
  const [refresh,setRefresh] = useState(0);
  const [page,setPage] = useState(1);
  const [selection,setSelection] = useState(null);
  const [fullView,setFullView] = useState(false);
  const filterQuery = new URLSearchParams({date,mode,locationId:location,group,search:searchValue,...(isTransfer?{[isTransferIn?'fromLocationId':'toLocationId']:toLocation}:{}),...(isSales?{channel:saleChannel}:{})}).toString();
  const requestedPage = salesPage.filter === filterQuery ? salesPage.page : 1;
  const query = isSales && reportView === 'charts' ? `${filterQuery}&includeDailyTotals=1&pageSize=1` :
    isSales ? `${filterQuery}&page=${requestedPage}&pageSize=50` : filterQuery;
  useEffect(()=>{
    if(!date)return;
    const controller=new AbortController();setLoading(true);setError(null);
    reportFetch(`/api/reports/${endpoint}?${query}`,{signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||`Unable to load ${shortName.toLowerCase()}`);return data;})
      .then(data=>{ if (controller.signal.aborted) return;setReport(data);setPage(1);setSelection(null);})
      .catch(err=>{if(err.name!=='AbortError')setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[query,refresh,date,endpoint,shortName]);
  useEffect(()=>{
    if(!isTransfer||!date)return;
    const controller=new AbortController();
    const otherEndpoint=isTransferIn?'transfer-out-detail':'transfer-in-detail';
    const compareQuery=new URLSearchParams({locationId:location,date,mode,group:'all',search:'',...(isTransferIn?{toLocationId:'all'}:{fromLocationId:'all'})}).toString();
    reportFetch(`/api/reports/${otherEndpoint}?${compareQuery}`,{signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to load transfer comparison');return data;})
      .then(data=>{if(!controller.signal.aborted)setComparisonReport(data);})
      .catch(cause=>{if(cause.name!=='AbortError')setComparisonReport(null);});
    return()=>controller.abort();
  },[isTransfer,isTransferIn,location,date,mode]);
  const download=()=>{downloadReport(`/api/reports/${endpoint}/export?${filterQuery}`);};
  const sourceRows=report?.rows||[];
  const rows=isReturn?sourceRows.filter(row=>(supplierFilter==='all'||row.supplier===supplierFilter)&&(finalUnitFilter==='all'||row.finalUnit===finalUnitFilter)):
    (isProduction||isWastage||isTransfer)&&finalUnitFilter!=='all'?sourceRows.filter(row=>row.finalUnit===finalUnitFilter):sourceRows;
  const pageSize=50;
  const displayPage = isSales ? report?.page || requestedPage : page;
  const totalEntries = isSales ? report?.totalEntries || 0 : rows.length;
  const visibleRows = isSales ? rows : rows.slice((page-1)*pageSize,page*pageSize);
  const select=next=>setSelection(current=>current?.type===next.type&&current.index===next.index?null:next);
  const selectedColumn=index=>selection?.type==='column'&&selection.index===index;
  const cellClass=index=>`${index<2?`wastage-frozen wastage-frozen-${index}`:''} ${selectedColumn(index)?'wastage-selected':''}`;
  const sheet=<div className={`channel-sheet wastage-detail-sheet${fullView?' channel-sheet-full':''}`} style={{'--voucher-first-width': `${columns[0][2]}px`}}
    onKeyDown={e=>{if(e.key==='Escape')setSelection(null);}}>
    <div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label={`${shortName} detail spreadsheet`} aria-busy={loading}>
      <table className="wastage-detail-grid" style={{width:44+columns.reduce((n,c)=>n+c[2],0)}}>
        <colgroup><col style={{width:44}}/>{columns.map(([key,,width])=><col key={key} style={{width}}/>)}</colgroup>
        <thead><tr className="wastage-letters"><th className="wastage-row-number"><button className="channel-selector" aria-label={`Clear ${shortName.toLowerCase()} selection`} onClick={()=>setSelection(null)}>◢</button></th>
          {columns.map(([key],index)=><th key={key} className={cellClass(index)}><button className="channel-selector" aria-label={`Select ${shortName.toLowerCase()} column ${String.fromCharCode(65+index)}`}
            aria-pressed={selectedColumn(index)} onClick={()=>select({type:'column',index})}>{String.fromCharCode(65+index)}</button></th>)}
        </tr><tr className="wastage-fields"><th className="wastage-row-number">1</th>{columns.map(([key,label],index)=><th key={key} className={`${cellClass(index)} ${index>=(isOpening?10:isPurchase?14:isConsumption?11:isSales?16:isAmountLedger?12:13)?'wastage-converted':''}`}
          title={key==='dataKey'?'Excel date serial + product group':label}>{label}</th>)}</tr></thead>
        <tbody>{visibleRows.map((row,index)=><tr key={row.rowId} className={`${selection?.type==='row'&&selection.index===row.rowId?'wastage-selected-row':''}${isWastage&&row.mappingStatus!=='mapped'?' wastage-unresolved-row':''}`}>
          <th className="wastage-row-number" scope="row"><button className="channel-selector" aria-label={`Select ${shortName.toLowerCase()} row ${(displayPage-1)*pageSize+index+2}: ${row.product}`}
            aria-pressed={selection?.type==='row'&&selection.index===row.rowId} onClick={()=>select({type:'row',index:row.rowId})}>{(displayPage-1)*pageSize+index+2}</button></th>
          {columns.map(([key],column)=><td key={key} className={cellClass(column)} style={{textAlign:numeric.has(key)?'right':'left'}}
            title={key==='productName'?`${row.mappingStatus==='mapped'?'Mapped product':['conflict','unit-conflict'].includes(row.mappingStatus)?'Conflicting mapping; original quantity and unit retained':'Unmapped; original quantity retained'}: ${row.productName}`:String(row[key]??'')}>
            {key==='date'?dateLabel(row.date):numeric.has(key)?fmt(row[key]):row[key]}
          </td>)}
        </tr>)}</tbody>
      </table>
      {!visibleRows.length&&<p style={{padding:20,fontSize:12}}>{loading?`Loading ${shortName.toLowerCase()} entries…`:'No entries match the date and filters.'}</p>}
    </div>
    <div className="channel-sheet-footer wastage-detail-footer"><span className="channel-sheet-tab">{shortName} detail</span>
      <span className="channel-sheet-status">{selection?.type==='column'?`Column ${String.fromCharCode(65+selection.index)} selected · `:selection?.type==='row'?'Row selected · ':''}{totalEntries?`${(displayPage-1)*pageSize+1}–${Math.min(displayPage*pageSize,totalEntries)} of ${totalEntries}`:'0 entries'}</span>
      <Pagination size="xs" total={Math.max(1,Math.ceil(totalEntries/pageSize))} value={displayPage} onChange={value=>isSales?setSalesPage({filter:filterQuery,page:value}):setPage(value)} siblings={0} boundaries={1}/>
      <Group gap={4}><Tooltip label="Download all filtered entries"><ActionIcon size="sm" variant="subtle" color="gray" aria-label={`Download ${shortName.toLowerCase()} detail Excel`}
        disabled={!date||loading||Boolean(error)||search!==searchValue} onClick={download}><Download size={15}/></ActionIcon></Tooltip>
        <Tooltip label={fullView?'Exit full view':'Full view'}><ActionIcon size="sm" variant="subtle" color="gray" aria-label={fullView?`Exit ${shortName.toLowerCase()} full view`:`${shortName} full view`} onClick={()=>setFullView(v=>!v)}>{fullView?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</ActionIcon></Tooltip></Group>
    </div>
  </div>;
  return <div className="channel-matrix-container channel-minimal" style={{display:'flex',flexDirection:'column',gap:16}}>
    <div className="dashboard-card" style={{padding:'0.85rem 1rem'}}><Group justify="space-between" gap="sm">
      <div><h2 style={{fontSize:'0.95rem',fontWeight:600}}>{isWastage?'Wastage & Factory Recycle Analytics':title}</h2>{isWastage&&<small style={{color:'var(--text-secondary)'}}>Explore outlet losses, recorded remarks and entries needing quantity review.</small>}</div>
      <Group gap="xs"><OutletFilter size="xs" aria-label={isTransferIn ? "Transfer receiving outlet" : isTransfer ? "Transfer source outlet" : `${shortName} outlet`} title={isTransferIn ? "To Location" : isTransfer ? "From Location" : "Outlet"} value={outletValue} w={180} leftSection={<Store size={14}/>} onChange={v=>v&&setLocation(v)}
        data={outletOptions}/>
        {isTransfer && <OutletFilter size="xs" aria-label={isTransferIn ? "Transfer source outlets" : "Transfer destination outlets"}
          value={counterpartValue} onChange={setToLocation} data={counterpartOptions} w={190}/>}
        {isSales && <Select size="xs" aria-label="Sales channel" value={saleChannel} allowDeselect={false} w={150} onChange={v=>v&&setSaleChannel(v)}
          data={[{value:'all',label:'All channels'},{value:'alaCarte',label:'Ala Carte Sale'},{value:'swiggy',label:'Swiggy Sale'},{value:'zomato',label:'Zomato Sale'}]}/>}
        {!isOpening && <SegmentedControl size="xs" aria-label={`${shortName} date mode`} value={mode} onChange={setMode} data={[{value:'day',label:'Just date'},{value:'asOf',label:'As of date'}]}/>}
        <TextInput type="date" size="xs" aria-label={`${shortName} report date`} value={date} w={150} leftSection={<Calendar size={14}/>} onChange={e=>setDate(e.currentTarget.value)}/>
        <Select size="xs" aria-label={`${shortName} product group`} value={group} searchable allowDeselect={false} w={180} onChange={v=>v&&setGroup(v)}
          data={[{value:'all',label:'All Groups'},...[...new Set([group,...(report?.availableGroups||[])])].filter(v=>v!=='all')]}/>
        {isReturn && <Select size="xs" aria-label="Purchase return supplier filter" value={supplierFilter} searchable allowDeselect={false} w={190}
          onChange={value=>value&&setSupplierFilter(value)} data={[{value:'all',label:'All suppliers'},...Array.from(new Set(sourceRows.map(row=>row.supplier).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>}
        {isReturn && <Select size="xs" aria-label="Purchase return final unit filter" value={finalUnitFilter} allowDeselect={false} w={125}
          onChange={value=>value&&setFinalUnitFilter(value)} data={[{value:'all',label:'All units'},...Array.from(new Set(sourceRows.map(row=>row.finalUnit).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>}
        {isProduction && <><Select size="xs" aria-label="Production final unit" value={finalUnitFilter} allowDeselect={false} w={125}
          onChange={value=>value&&setFinalUnitFilter(value)} data={[{value:'all',label:'All units'},...Array.from(new Set(sourceRows.map(row=>row.finalUnit).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>
          <Select size="xs" aria-label="Top production products" value={productionTopN} allowDeselect={false} w={140}
            onChange={value=>value&&setProductionTopN(value)} data={[{value:'10',label:'Top 10 products'},{value:'20',label:'Top 20 products'},{value:'all',label:'All products'}]}/></>}
        {isWastage && <><Select size="xs" aria-label="Wastage final unit" value={finalUnitFilter} allowDeselect={false} w={120}
          onChange={value=>value&&setFinalUnitFilter(value)} data={[{value:'all',label:'All units'},...Array.from(new Set(sourceRows.map(row=>row.finalUnit).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>
          <SegmentedControl size="xs" aria-label="Wastage product ranking metric" value={wastageMetric} onChange={setWastageMetric}
            data={[{value:'amount',label:'Amount'},{value:'quantity',label:'Quantity'}]}/></>}
        {isTransfer && <><Select size="xs" aria-label="Transfer final unit" value={finalUnitFilter} allowDeselect={false} w={125}
          onChange={value=>value&&setFinalUnitFilter(value)} data={[{value:'all',label:'All units'},...Array.from(new Set(sourceRows.map(row=>row.finalUnit).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>
          <SegmentedControl size="xs" aria-label="Transfer product ranking metric" value={transferMetric} onChange={setTransferMetric}
            data={[{value:'amount',label:'Amount'},{value:'quantity',label:'Quantity'}]}/></>}
        {(isSales || isSalesReturn || isReturn || isProduction || isWastage || isTransfer) && <Tooltip label={`Clear ${shortName} filters`}><ActionIcon size="md" variant="default" aria-label={`Clear ${shortName} filters`}
          onClick={()=>{setLocation(isReturn||isProduction||isWastage?'all':'15');if(isTransfer)setToLocation('all');setDate(isSalesReturn?'2026-10-11':isReturn?'2026-10-15':isProduction?'2026-10-19':isWastage?'2026-10-01':isTransfer?'2026-10-21':'2025-10-31');setMode(isProduction||isWastage?'day':'asOf');setSaleChannel('all');setGroup('all');setSearch('');setSupplierFilter('all');setFinalUnitFilter('all');setProductionTopN('10');setWastageMetric('amount');setTransferMetric('amount');}}><RotateCcw size={15}/></ActionIcon></Tooltip>}
        <ActionIcon size="md" variant="default" aria-label={`Print ${shortName.toLowerCase()} detail`} onClick={()=>window.print()}><Printer size={15}/></ActionIcon>
        <ActionIcon size="md" variant="default" aria-label={`Refresh ${shortName.toLowerCase()} detail`} loading={loading} disabled={!date} onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={15}/></ActionIcon>
      </Group>
    </Group></div>
    <Group justify="space-between" gap="sm"><TextInput size="xs" aria-label={`Search ${shortName.toLowerCase()} entries`} placeholder={(isSales || isChallan || isSalesReturn) ? "Search product, customer or voucher…" : isTransferIn ? "Search product, voucher or source…" : isTransfer ? "Search product, voucher or destination…" : (isReturn || isPurchase) ? "Search product, voucher or supplier…" : "Search product, voucher or remarks…"} value={search} w={310} leftSection={<Search size={14}/>} onChange={e=>setSearch(e.currentTarget.value)}/>
      {reportView !== 'charts' && <div className="channel-summary"><span><strong>{report?.totalEntries||0}</strong> entries</span><span>{(isSales || isChallan || isSalesReturn || isPurchase) ? "Amount" : isTransfer ? "Transfer cost" : isReturn ? "Return amount" : "Cost"} <strong>₹{fmt(isAmountLedger ? report?.totals.amount : report?.totals.purchaseAmount)}</strong></span>{(isSales || isPurchase) && <><span>Tax <strong>₹{fmt(report?.totals.taxAmount)}</strong></span><span>Final <strong>₹{fmt(report?.totals.finalAmount)}</strong></span></>}{!isAmountLedger && !isConsumption && !isOpening && <span>Sale value <strong>₹{fmt(report?.totals.saleAmount)}</strong></span>}</div>}
    </Group>
    {error&&<Alert color="red" role="alert" title={`Unable to load ${shortName.toLowerCase()} detail`}>{error}</Alert>}
    {report&&<p className="daily-period-note">{report.locationName} · {isOpening && 'Physical count used as opening balance · '}{report.startDate}–{report.endDate} · Final Qty = Qty × Conv Qty · {isPurchase ? 'Final Amount = Amount − Tax Amt. Unmapped/conflicting products retain original quantities.' : isSales ? 'Unmapped/conflicting products retain original quantities. Final Amount excludes tax when included in the recorded Amount.' : `${report.unresolvedEntries} unmapped / conflicting entries retain original quantities.`} {!isOpening && !isSalesReturn && !isPurchase && !isTransfer && !isSales && !isConsumption && "Remarks are recorded line remarks or voucher narration."}</p>}

    {!fullView && <ReportCharts id={isSales ? 'sales-detail' : isPurchase ? 'purchase-detail' : kind === 'wastage' ? 'wastage-detail' : isConsumption ? `${kind}-detail` : kind} view={reportView} onView={setReportView}
      options={isSales ? { onChannelSelect: label => setSaleChannel(({ 'Ala Carte Sale':'alaCarte', 'Swiggy Sale':'swiggy', 'Zomato Sale':'zomato' })[label] || 'all') } : isSalesReturn ? { onGroupSelect: label => setGroup(current => current === label ? 'all' : label) } : isReturn ? { onGroupSelect: label => setGroup(current => current === label ? 'all' : label), onSupplierSelect: label => setSupplierFilter(current => current === label ? 'all' : label) } : isProduction ? { unit:finalUnitFilter,topN:productionTopN,onGroupSelect:label=>setGroup(current=>current===label?'all':label),onOutletSelect:label=>{const selected=outletOptions.find(option=>option.label===label)?.value;if(selected)setLocation(current=>current===selected?'all':selected);},onVoucherSelect:label=>setSearch(current=>current===label?'':label) } : isWastage ? { unit:finalUnitFilter,metric:wastageMetric,onGroupSelect:label=>setGroup(current=>current===label?'all':label),onOutletSelect:label=>{const selected=outletOptions.find(option=>option.label===label)?.value;if(selected)setLocation(current=>current===selected?'all':selected);},onProductSelect:label=>setSearch(current=>current===label?'':label),onVoucherSelect:label=>setSearch(current=>current===label?'':label) } : isTransfer ? {unit:finalUnitFilter,metric:transferMetric,direction:isTransferIn?'in':'out',comparisonReport,onGroupSelect:label=>setGroup(current=>current===label?'all':label),onLocationSelect:label=>{const selected=counterpartOptions.find(option=>option.label===label)?.value;if(selected)setToLocation(current=>current===selected?'all':selected);},onProductSelect:label=>setSearch(current=>current===label?'':label),onVoucherSelect:label=>setSearch(current=>current===label?'':label)} : undefined}
      report={isSales && reportView === 'charts' && !report?.dailyTotals ? null : (isReturn || isProduction || isWastage || isTransfer) && report ? {...report,rows} : report} loading={loading} error={error} onExport={download}>{sheet}</ReportCharts>}
    <Modal opened={fullView} onClose={()=>setFullView(false)} fullScreen title={title} styles={{body:{padding:12},header:{minHeight:48}}}>{sheet}</Modal>
  </div>;
}
