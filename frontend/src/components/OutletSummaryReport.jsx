import ReportCharts from './ReportCharts';
import OutletFilter from './OutletFilter';
import { useOutletFilter } from '../auth/outletFilters';
import { reportFetch, downloadReport } from '../auth/api';
import { useEffect, useState } from 'react';
import { ActionIcon, Alert, Group, Modal, TextInput } from '@mantine/core';
import { Download, Maximize2, Minimize2, RotateCcw } from 'lucide-react';

const columns=[['name','Outlet Location'],['dailySale','Sale'],['dailyWastage','Wastage'],['dailyPrr','PRR'],['sale','Total Sale Of Month'],['wastage','Total Wastage of Month'],['prr','Total PRR of Month'],['wastagePct','Total Wastage As Per Month %'],['prrPct','Total PRR As Per Month %'],['lossPct','Total Wast+PRR Over All Outlet %']];
const format=(value,percent=false)=>value==null?'—':Number(value).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})+(percent?'%':'');

export default function OutletSummaryReport({locations=[],initialFilters}) {
  const [locationId,setOutlets,outletOptions,outletValue]=useOutletFilter(locations,initialFilters?.locationId??'all');
  const [date,setDate]=useState(initialFilters?.date??'2026-10-18');
  const [report,setReport]=useState(null);const [error,setError]=useState('');const [full,setFull]=useState(false);const [view,setView]=useState('charts');const [selection,setSelection]=useState(null);
  const query=new URLSearchParams({locationId:locationId||'all',date}).toString();
  useEffect(()=>{const controller=new AbortController();setError('');setReport(null);reportFetch(`/api/reports/outlet-summary?${query}`,{signal:controller.signal})
    .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);return data;})
    .then(data=>{if(!controller.signal.aborted)setReport(data);}).catch(cause=>{if(cause.name!=='AbortError')setError(cause.message);});return()=>controller.abort();},[query]);
  const month=date?new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).replace(' ','/'):'';
  const selectOutlet=name=>{const option=outletOptions.find(item=>item.label===name);if(option)setOutlets(option.value);};
  const tableRows=report?[...report.rows,report.total]:[];
  const sheet=<div className="channel-sheet"><div className="channel-sheet-scroll"><table className="outlet-summary-grid"><colgroup><col style={{width:'17%'}}/>{columns.slice(1).map(([key])=><col key={key} style={{width:key.endsWith('Pct')?'11%':'9%'}}/>)}</colgroup>
    <thead><tr className="outlet-summary-date"><td>Date</td><td colSpan={3}>{date.split('-').reverse().join('/')}</td><td colSpan={6}>MONTH · {month}</td></tr><tr className="outlet-summary-spacer"><td colSpan={10}/></tr><tr>{columns.map(([key,title],index)=><th key={key} className={index>0&&index<4?'outlet-summary-daily':index>=4?'outlet-summary-monthly':''}>{title}</th>)}</tr></thead>
    <tbody>{tableRows.map((row,index)=><tr key={row.name} className={row===report.total?'outlet-summary-total':''}>{columns.map(([key],column)=><td key={key} className={`${column>=7&&row!==report.total?'outlet-summary-percent':''} ${selection?.column===column||selection?.row===index?'outlet-summary-selected':''}`} style={{textAlign:column?'right':'left'}}>
      {column?<>{format(row[key],key.endsWith('Pct'))}</>:<button onClick={()=>{setSelection({row:index});if(row.name!=='Total')selectOutlet(row.name);}}>{row.name}</button>}
    </td>)}</tr>)}</tbody></table></div><div className="channel-sheet-footer"><span className="channel-sheet-tab">Outlet performance detail</span><span>{report?.date}</span><Group ml="auto" gap={4}><ActionIcon variant="subtle" color="gray" aria-label="Download outlet summary Excel" disabled={!report} onClick={()=>downloadReport(`/api/reports/outlet-summary/export?${query}`)}><Download size={15}/></ActionIcon><ActionIcon variant="subtle" color="gray" aria-label="Toggle outlet summary full view" onClick={()=>setFull(value=>!value)}>{full?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</ActionIcon></Group></div></div>;
  const reset=()=>{setOutlets('all');setDate('2026-10-18');};
  return <div className="channel-matrix-container channel-minimal"><Group justify="space-between" mb="sm" gap="sm"><div><h2 style={{fontSize:18}}>Business Performance &amp; Purchase Intelligence</h2><small>Outlet Performance · Daily {date} · Monthly period through {month}</small></div><Group gap="xs"><OutletFilter size="xs" aria-label="Outlet location" value={outletValue} onChange={setOutlets} data={outletOptions} w={220}/><TextInput size="xs" type="date" aria-label="Outlet summary reporting date" value={date} onChange={event=>setDate(event.currentTarget.value)}/><ActionIcon variant="default" aria-label="Reset outlet performance filters" onClick={reset}><RotateCcw size={15}/></ActionIcon></Group></Group>
    <p className="daily-period-note">Monthly totals run through the selected date. PRR is preserved as labeled in the source; percentage charts use the source report columns.</p>{error&&<Alert color="red" role="alert">{error}</Alert>}
    {!full&&<ReportCharts id="outlet-summary" report={report} options={{onOutletSelect:selectOutlet}} view={view} onView={setView} error={error} onExport={()=>downloadReport(`/api/reports/outlet-summary/export?${query}`)}>{sheet}</ReportCharts>}
    <Modal opened={full} onClose={()=>setFull(false)} fullScreen title="Outlet Performance Detail">{sheet}</Modal>
  </div>;
}
