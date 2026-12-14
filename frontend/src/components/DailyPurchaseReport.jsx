import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, MultiSelect, Pagination, Select, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { Download, Maximize2, Minimize2, RotateCcw } from 'lucide-react';

const fixed=[['group','Group',140],['subGroup','Sub Group',170],['product','Product',260],['unit','Unit',70]];
const fmt=value=>value==null?'':Number(value).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const dayLabel=date=>new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit',timeZone:'UTC'}).replaceAll(' ','-');
const monthEnd=value=>{const [year,month]=value.split('-').map(Number);return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);};
const letter=index=>{let result='';for(let n=index+1;n>0;n=Math.floor((n-1)/26))result=String.fromCharCode(65+(n-1)%26)+result;return result;};

export default function DailyPurchaseReport({locations=[],monthly=false}) {
  const title=monthly?'Monthly Purchase Rate':'Business Performance & Purchase Intelligence · Day-to-Day Purchase';
  const endpoint=monthly?'monthly-purchase':'daily-purchase';
  const identity=monthly?[['locationName','Location',150],['group','Group',90],['subGroup','Sub Group',120],['product','Product',190],['unit','Unit',50]]:fixed;
  const [start,setStart]=useState('2025-10-01');const [end,setEnd]=useState('2026-03-31');
  const [location,setLocation,outletOptions,outletValue]=useOutletFilter(locations,monthly?'19':'15');
  const [metric,setMetric]=useState('rate');const [group,setGroup]=useState('all');const [subGroup,setSubGroup]=useState('all');const [unit,setUnit]=useState('all');
  const [search,setSearch]=useState('');const [searchValue]=useDebouncedValue(search,300);const [report,setReport]=useState(null);const [error,setError]=useState('');
  const [page,setPage]=useState(1);const [full,setFull]=useState(false);const [selection,setSelection]=useState(null);const [view,setView]=useState('charts');
  const [trendProductId,setTrendProductId]=useState('');const [selectedProductIds,setSelectedProductIds]=useState([]);
  const query=new URLSearchParams({startDate:start,endDate:end,locationId:location,metric,group,search:searchValue}).toString();
  useEffect(()=>{const controller=new AbortController();setError('');setReport(null);reportFetch(`/api/reports/${endpoint}?${query}`,{signal:controller.signal})
    .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);return data;})
    .then(data=>{if(!controller.signal.aborted){setReport(data);setPage(1);setSelection(null);}})
    .catch(cause=>{if(cause.name!=='AbortError')setError(cause.message);});return()=>controller.abort();},[query,endpoint]);
  const sourceRows=report?.rows||[];
  const rows=sourceRows.filter(row=>(subGroup==='all'||row.subGroup===subGroup)&&(unit==='all'||row.unit===unit));
  const visibleReport=report?{...report,rows,totalProducts:rows.length}:null;
  const productOptions=rows.map(row=>({value:row.id,label:`${row.product} · ${row.unit}`}));
  const activeTrendId=rows.some(row=>row.id===trendProductId)?trendProductId:rows[0]?.id||'';
  const activeProductIds=selectedProductIds.filter(id=>rows.some(row=>row.id===id));
  const columns=[...identity,...(report?.dates||[]).map(date=>[date,monthly?new Date(`${date}-01T00:00:00Z`).toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'}).replace(' ','-'):dayLabel(date),monthly?80:110]),['grandTotal','Grand Total',monthly?100:125]];
  const positions=identity.map((_,index)=>44+identity.slice(0,index).reduce((total,column)=>total+column[2],0));
  const cls=index=>`${index<identity.length?'daily-purchase-frozen':''} ${selection?.column===index?'wastage-selected':''}`;
  const sheet=<div className="channel-sheet"><div className="channel-sheet-scroll" tabIndex={0} role="region" aria-label="Day to day purchase spreadsheet"><table className="wastage-detail-grid daily-purchase-grid" style={{width:44+columns.reduce((total,column)=>total+column[2],0)}}>
    <colgroup><col style={{width:44}}/>{columns.map(([key,,width])=><col key={key} style={{width}}/>)}</colgroup><thead>
      <tr className="wastage-letters"><th className="wastage-row-number"><button className="channel-selector" onClick={()=>setSelection(null)} aria-label="Clear daily purchase selection">◢</button></th>{columns.map(([key],index)=><th key={key} className={cls(index)} style={index<identity.length?{left:positions[index]}:{}}><button className="channel-selector" aria-label={`Select daily purchase column ${letter(index)}`} onClick={()=>setSelection({column:index})}>{letter(index)}</button></th>)}</tr>
      <tr className="wastage-fields"><th className="wastage-row-number">1</th>{columns.map(([key,label],index)=><th key={key} className={`${cls(index)} ${key==='grandTotal'?'daily-purchase-grand':''}`} style={index<identity.length?{left:positions[index]}:{}}>{label}</th>)}</tr></thead>
    <tbody>{rows.slice((page-1)*50,page*50).map((row,index)=><tr key={row.id} className={selection?.row===row.id?'wastage-selected-row':''}><th className="wastage-row-number"><button className="channel-selector" onClick={()=>setSelection({row:row.id})}>{(page-1)*50+index+2}</button></th>{columns.map(([key],column)=><td key={key} className={`${cls(column)} ${key==='grandTotal'?'daily-purchase-grand':''}`} style={{...(column<identity.length?{left:positions[column]}:{}),textAlign:column<identity.length?'left':'right'}}>{column<identity.length?row[key]:fmt(key==='grandTotal'?row.grandTotal:row.buckets[key])}</td>)}</tr>)}</tbody>
  </table>{!report&&!error&&<p style={{padding:16,fontSize:12}}>Loading purchases…</p>}{report&&!rows.length&&<p style={{padding:16,fontSize:12}}>No purchases match these filters.</p>}</div>
    <div className="channel-sheet-footer"><span className="channel-sheet-tab">{title}</span><span>{rows.length} products · {report?.dates.length||0} {monthly?'months':'days'}</span><Pagination ml="auto" size="xs" total={Math.max(1,Math.ceil(rows.length/50))} value={page} onChange={setPage}/><Group gap={4}><ActionIcon variant="subtle" color="gray" aria-label="Download daily purchase Excel" disabled={!report} onClick={()=>downloadReport(`/api/reports/${endpoint}/export?${query}`)}><Download size={15}/></ActionIcon><ActionIcon variant="subtle" color="gray" aria-label="Toggle daily purchase full view" onClick={()=>setFull(value=>!value)}>{full?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</ActionIcon></Group></div></div>;
  const selectProduct=label=>{const row=rows.find(item=>label===`${item.product} · ${item.unit}`||label.endsWith(` · ${item.product} · ${item.unit}`));if(row){setTrendProductId(row.id);setSelectedProductIds(current=>current.includes(row.id)?current:[...current,row.id]);}};
  const reset=()=>{setStart('2025-10-01');setEnd('2026-03-31');setLocation(monthly?'19':'15');setMetric('rate');setGroup('all');setSubGroup('all');setUnit('all');setSearch('');setSelectedProductIds([]);setTrendProductId('');};
  const options={unit,group,subGroup,selectedProductId:monthly?undefined:activeTrendId,selectedProductIds:activeProductIds,onProductSelect:selectProduct,
    onGroupSelect:setGroup,onSubGroupSelect:setSubGroup};
  return <div className={`channel-matrix-container channel-minimal premium-analytics-dashboard ${monthly?'monthly-purchase-dashboard':'daily-purchase-dashboard'}`}>
    <header className="analytics-heading"><div><span className="analytics-eyebrow">BUSINESS INTELLIGENCE · PROCUREMENT</span><h1>{monthly?'Monthly Purchase Rate':'Day-to-Day Purchase'}</h1><p>{monthly?'Track product pricing trends and compare recorded rates across groups and months.':'Explore product-level purchase rates, quantities and recorded spend over time.'}</p></div></header>
    <Group justify="space-between" mb="sm" gap="sm" wrap="wrap" className="analytics-filterbar"><Group gap="xs" wrap="wrap"><OutletFilter size="xs" aria-label="Daily purchase outlet" value={outletValue} onChange={value=>value&&setLocation(value)} data={outletOptions}/><TextInput type={monthly?'month':'date'} size="xs" aria-label={monthly?'Purchase start month':'Purchase start date'} value={monthly?start.slice(0,7):start} onChange={event=>{const value=event.currentTarget.value;if(value)setStart(monthly?`${value}-01`:value);}}/><TextInput type={monthly?'month':'date'} size="xs" aria-label={monthly?'Purchase end month':'Purchase end date'} value={monthly?end.slice(0,7):end} onChange={event=>{const value=event.currentTarget.value;if(value)setEnd(monthly?monthEnd(value):value);}}/>{!monthly&&<Select size="xs" aria-label="Purchase metric" value={metric} onChange={value=>value&&setMetric(value)} allowDeselect={false} data={[{value:'rate',label:'Purchase rate (maximum)'},{value:'quantity',label:'Purchase quantity'},{value:'amount',label:'Purchase amount'}]}/>}</Group></Group>
    <Group justify="space-between" mb="sm" gap="xs" wrap="wrap"><Group gap="xs" wrap="wrap"><TextInput size="xs" aria-label="Search daily purchase products" placeholder="Search products…" value={search} onChange={event=>setSearch(event.currentTarget.value)}/><Select size="xs" aria-label="Daily purchase group" searchable value={group} onChange={value=>value&&setGroup(value)} allowDeselect={false} data={[{value:'all',label:'All groups'},...(report?.availableGroups||[]).filter(value=>value!=='all').map(value=>({value,label:value}))]}/>
      <Select size="xs" aria-label="Purchase subgroup" searchable value={subGroup} onChange={value=>value&&setSubGroup(value)} allowDeselect={false} data={[{value:'all',label:'All subgroups'},...Array.from(new Set(sourceRows.map(row=>row.subGroup).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>
      <Select size="xs" aria-label="Purchase unit" searchable value={unit} onChange={value=>value&&setUnit(value)} allowDeselect={false} data={[{value:'all',label:'All units · separate charts'},...Array.from(new Set(sourceRows.map(row=>row.unit).filter(Boolean))).sort().map(value=>({value,label:value}))]}/>
      <ActionIcon variant="default" aria-label="Reset purchase filters" onClick={reset}><RotateCcw size={15}/></ActionIcon></Group>
      {!monthly&&metric==='rate'&&<Group gap="xs" wrap="wrap"><Select size="xs" aria-label="Product daily rate trend" searchable value={activeTrendId||null} onChange={value=>value&&setTrendProductId(value)} data={productOptions} w={230}/><MultiSelect size="xs" aria-label="Products for rate movement comparison" searchable clearable value={activeProductIds} onChange={setSelectedProductIds} data={productOptions} w={320} placeholder="Compare products with same unit"/></Group>}</Group>
    <p className="daily-period-note">{report?.aggregation||'Maximum recorded PurchaseCost per product, unit and day. Grand Total is the maximum rate in the selected period, not a sum.'} Missing dates remain blank; product units are kept separate.</p>
    {error&&<Alert color="red" role="alert">{error}</Alert>}{!full&&<ReportCharts id={endpoint} report={visibleReport} options={options} view={view} onView={setView} error={error} onExport={()=>downloadReport(`/api/reports/${endpoint}/export?${query}`)}>{sheet}</ReportCharts>}
    <Modal opened={full} onClose={()=>setFull(false)} fullScreen title={title}>{sheet}</Modal>
  </div>;
}
