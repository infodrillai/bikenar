import ReportCharts from './ReportCharts';
import { reportFetch, downloadReport } from '../auth/api';
import { Fragment, useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, Select, SegmentedControl, TextInput } from '@mantine/core';
import { Download, Maximize2, Minimize2, RotateCcw, Search } from 'lucide-react';

const columns = [['date','Date',120],['group','Group',160],['fromWarehouse','From Warehouse',200],['product','Product',260],['toWarehouse','To Warehouse',170],['unit','Unit',65],['quantity','Qty',85],['saleRate','Sal Rate',90],['saleAmount','SRate Amount',125],['purchaseAmount','PRate Amount',125]];
const dateLabel = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'2-digit',timeZone:'UTC'}).replaceAll(' ','-');
const fmt = value => Number(value || 0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const totals = rows => rows.reduce((sum,row)=>({quantityByUnit:{...sum.quantityByUnit,[row.unit]:(sum.quantityByUnit[row.unit]||0)+row.quantity},saleAmount:sum.saleAmount+row.saleAmount,purchaseAmount:sum.purchaseAmount+row.purchaseAmount}),{quantityByUnit:{},saleAmount:0,purchaseAmount:0});

export default function FactoryRecycleReport() {
  const [date,setDate]=useState('2025-12-05');
  const [mode,setMode]=useState('day');
  const [report,setReport]=useState(null);
  const [error,setError]=useState('');
  const [full,setFull]=useState(false);
  const [selected,setSelected]=useState(null);
  const [view,setView]=useState('charts');
  const [group,setGroup]=useState('all');
  const [destination,setDestination]=useState('all');
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState('amount');
  const query=new URLSearchParams({date,mode}).toString();

  useEffect(()=>{
    const controller=new AbortController();
    reportFetch(`/api/reports/factory-recycle?${query}`,{signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);return data;})
      .then(data=>{if(!controller.signal.aborted){setError('');setReport(data);}})
      .catch(cause=>{if(cause.name!=='AbortError')setError(cause.message);});
    return()=>controller.abort();
  },[query]);

  const sourceRows=report?.rows||[];
  const groups=[...new Set(sourceRows.map(row=>row.group).filter(Boolean))].sort();
  const visibleRows=sourceRows.filter(row=>
    (group==='all'||row.group===group) &&
    (destination==='all'||row.toWarehouse===destination) &&
    (!search||[row.product,row.group,row.fromWarehouse,row.toWarehouse,row.unit]
      .some(value=>String(value||'').toLowerCase().includes(search.toLowerCase()))));
  const days=[...new Set(visibleRows.map(row=>row.date))].sort().map(dayDate=>{
    const dayRows=visibleRows.filter(row=>row.date===dayDate);
    const sections=['Recycle','Wastage'].filter(name=>destination==='all'||name===destination).map(name=>{
      const rows=dayRows.filter(row=>row.toWarehouse===name);return {name,rows,...totals(rows)};
    });
    return {date:dayDate,sections,...totals(dayRows)};
  });
  const viewReport=report?{...report,rows:visibleRows,days,totalEntries:visibleRows.length}:null;
  const headings=<tr className="factory-recycle-headings"><th/>{columns.map(([key,label])=><th key={key}>{label}</th>)}</tr>;
  const totalRow=(day,label,values,grand=false)=><tr className="factory-recycle-total" style={{background:grand?'#ffe066':'#a9d18e',color:'#111',fontWeight:700}}><th/><td>{dateLabel(day)}</td><td colSpan={5}>{label}</td><td style={{textAlign:'right'}}>{Object.entries(values.quantityByUnit).map(([unit,quantity])=>`${fmt(quantity)} ${unit}`).join(' · ')}</td><td/><td style={{textAlign:'right'}}>{fmt(values.saleAmount)}</td><td style={{textAlign:'right'}}>{fmt(values.purchaseAmount)}</td></tr>;
  const sheet=<div className="channel-sheet"><div className="channel-sheet-scroll"><table className="wastage-detail-grid factory-recycle-grid" style={{width:1540}}>
    <colgroup><col style={{width:44}}/>{columns.map(([key,,width])=><col key={key} style={{width}}/>)}</colgroup>
    <thead><tr className="wastage-letters"><th>•</th>{columns.map(([key],index)=><th key={key}><button className="channel-selector" onClick={()=>setSelected({column:index})}>{String.fromCharCode(65+index)}</button></th>)}</tr>{headings}</thead>
    <tbody>{days.map((day,dayIndex)=><Fragment key={day.date}>{dayIndex>0&&<><tr className="factory-recycle-spacer"><td colSpan={11}/></tr>{headings}</>}{day.sections.map(section=><Fragment key={section.name}>{section.rows.map((row,index)=><tr key={row.rowId} className={selected?.row===row.rowId?'wastage-selected-row':''}><th><button className="channel-selector" onClick={()=>setSelected({row:row.rowId})}>{index+2}</button></th>{columns.map(([key],column)=><td key={key} className={selected?.column===column?'wastage-selected':''} style={{textAlign:['quantity','saleRate','purchaseAmount','saleAmount'].includes(key)?'right':'left'}}>{key==='date'?dateLabel(row.date):['quantity','saleRate','purchaseAmount','saleAmount'].includes(key)?fmt(row[key]):row[key]}</td>)}</tr>)}{totalRow(day.date,`TTL ${section.name.toUpperCase()}`,section)}{section.name==='Recycle'&&destination==='all'&&<tr className="factory-recycle-spacer"><td colSpan={11}/></tr>}</Fragment>)}{totalRow(day.date,'GRAND TTL',day,true)}</Fragment>)}</tbody>
  </table></div><div className="channel-sheet-footer"><span className="channel-sheet-tab">Factory movement detail</span><span>{visibleRows.length} entries</span><Group gap={4} ml="auto"><ActionIcon variant="subtle" color="gray" aria-label="Download factory recycle Excel" disabled={!report} onClick={()=>downloadReport(`/api/reports/factory-recycle/export?${query}`)}><Download size={15}/></ActionIcon><ActionIcon variant="subtle" color="gray" aria-label="Toggle factory recycle full view" onClick={()=>setFull(value=>!value)}>{full?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</ActionIcon></Group></div></div>;
  const reset=()=>{setGroup('all');setDestination('all');setSearch('');setSort('amount');setDate('2025-12-05');setMode('day');};
  const options={group:'all',destination:'all',sort,onGroupSelect:label=>setGroup(current=>current===label?'all':label),onDestinationSelect:label=>setDestination(current=>current===label?'all':label),onProductSelect:label=>setSearch(current=>current===label?'':label)};
  return <div className="channel-matrix-container channel-minimal">
    <header><h2 style={{fontSize:18,fontWeight:650}}>Wastage &amp; Factory Recycle Analytics</h2><p className="daily-period-note">Understand factory movements, recorded product values and destination patterns.</p></header>
    <Group justify="space-between" mb="sm" gap="xs" wrap="wrap"><Group gap="xs" wrap="wrap">
      <SegmentedControl size="xs" aria-label="Factory movement period" value={mode} onChange={setMode} data={[{value:'day',label:'Just date'},{value:'asOf',label:'As of date'}]}/>
      <TextInput aria-label="Factory movement date" size="xs" type="date" value={date} onChange={event=>setDate(event.currentTarget.value)}/>
      <Select size="xs" aria-label="Factory movement group" searchable value={group} onChange={value=>value&&setGroup(value)} data={[{value:'all',label:'All groups'},...groups.map(value=>({value,label:value}))]}/>
      <Select size="xs" aria-label="Factory movement destination" value={destination} onChange={value=>value&&setDestination(value)} data={[{value:'all',label:'All destinations'},{value:'Recycle',label:'Recycle'},{value:'Wastage',label:'Wastage'}]}/>
      <SegmentedControl size="xs" aria-label="Wastage product sort" value={sort} onChange={setSort} data={[{value:'amount',label:'Amount'},{value:'quantity',label:'Quantity'}]}/>
      <ActionIcon variant="default" aria-label="Reset factory movement filters" onClick={reset}><RotateCcw size={15}/></ActionIcon>
    </Group><TextInput size="xs" aria-label="Search factory movement rows" placeholder="Search product, group or warehouse…" value={search} leftSection={<Search size={14}/>} onChange={event=>setSearch(event.currentTarget.value)}/></Group>
    {error&&<Alert color="red" role="alert">{error}</Alert>}
    {!full&&<ReportCharts id="factory-recycle" report={viewReport} options={options} view={view} onView={setView} error={error} onExport={()=>downloadReport(`/api/reports/factory-recycle/export?${query}`)}>{sheet}</ReportCharts>}
    <Modal opened={full} onClose={()=>setFull(false)} fullScreen title="Factory movement detail">{sheet}</Modal>
  </div>;
}
