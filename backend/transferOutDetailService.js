const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const {sql}=require('./db');
const ExcelJS=require('exceljs');
const {convertProductQuantity}=require('./productReportMapping');
const {wastagePeriod:detailPeriod}=require('./wastageDetailService');
const normalize=value=>String(value||'').trim().replace(/\s+/g,' ').toLowerCase();
const round=value=>Math.round((value+Number.EPSILON)*1e6)/1e6;
const columns=[['month','Month',16],['date','Date',16],['group','Group',20],['subGroup','Sub Group',24],['product','Product',40],
  ['fromLocation','From Location',24],['toLocation','To Location',24],['voucherNumber','Vch Number',22],['unit','Unit',10],['quantity','Qty',14],
  ['purchaseRate','Pur Rate',14],['amount','PRate Amount',18],['productName','Product Name',40],['conversionQty','Conv Qty',14],['finalQty','Final Qty',14],['finalUnit','Final Unit',12]];
function buildTransferOutDetail(records,group='all',search=''){
  const allRows=records.map(record=>{
    const date=String(record.date).slice(0,10);const product=String(record.product||'').trim();
    const month=new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'}).replace(' ','-');
    return {rowId:String(record.rowId),productId:record.productId,date,month,group:String(record.group||'Other').trim(),subGroup:String(record.subGroup||'General').trim(),product,
      fromLocation:String(record.fromLocation||'Unknown Outlet').trim(),toLocation:String(record.toLocation||'Unknown Outlet').trim(),
      voucherNumber:[record.voucherPrefix,record.voucherYear,record.voucherSequence].filter(v=>v!=null&&String(v).trim()!=='').map(v=>String(v).trim()).join('/'),
      unit:String(record.unit||'NOS').trim(),quantity:Number(record.quantity)||0,purchaseRate:Number(record.purchaseRate)||0,amount:Number(record.amount)||0,
      ...convertProductQuantity(product,record.unit,record.quantity),remarks:String(record.lineRemarks||'').trim()||String(record.narration||'').trim()};
  });
  const availableGroups=[...new Set(allRows.map(r=>r.group))].sort();
  const rows=allRows.filter(r=>(!group||group==='all'||normalize(r.group)===normalize(group))&&(!search||[r.product,r.productName,r.productId,r.group,r.subGroup,r.fromLocation,r.toLocation,r.voucherNumber,r.remarks].some(v=>normalize(v).includes(normalize(search)))));
  const totals={amount:round(rows.reduce((sum,row)=>sum+row.amount,0)),finalQtyByUnit:{}};
  for(const row of rows)totals.finalQtyByUnit[row.finalUnit]=round((totals.finalQtyByUnit[row.finalUnit]||0)+row.finalQty);
  return {rows,availableGroups,totalEntries:rows.length,totals,mappedEntries:rows.filter(r=>r.mappingStatus==='mapped').length,unresolvedEntries:rows.filter(r=>r.mappingStatus!=='mapped').length};
}
async function getTransferOutDetail(pool,locationId,date,mode='asOf',group='all',search='',toLocationId='all',direction='out'){
  if(!['in','out'].includes(direction))throw new Error('Invalid transfer direction.');
  const period=detailPeriod(date,mode);const all=locationId==='all';const id=all?null:reportOutletIds(locationId || 15);const allDestinations=!toLocationId||toLocationId==='all';const toId=allDestinations?null:reportOutletIds(toLocationId);
  const endExclusive=new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  const req=pool.request().input('startDate',sql.Date,period.startDate).input('endDate',sql.Date,endExclusive);if(!all)bindOutlets(req, 'locationId', id);if(!allDestinations)bindOutlets(req, 'toLocationId', toId);
  const result=await req.query(`SELECT d.SrlNo rowId,d.ProductID productId,CONVERT(char(10),h.VoucherDate,23) [date],pg.ProductGroupName [group],sg.SubGroupName subGroup,
    p.ProductName product,f.LocationName fromLocation,t.LocationName toLocation,h.VchIDPrefix voucherPrefix,h.VchIDYMD voucherYear,h.VchNumber voucherSequence,
    COALESCE(du.UnitName,pu.UnitName,'NOS') unit,d.Quantity quantity,d.PurchaseCost purchaseRate,d.PCostAmount amount,d.Remarks lineRemarks,h.Narration narration
    FROM StockTransferHeader h JOIN StockTransferDetail d ON h.SerialNumber=d.SerialNumber
    LEFT JOIN LocationMaster f ON h.FromLocationID=f.LocationID LEFT JOIN LocationMaster t ON h.ToLocationID=t.LocationID
    LEFT JOIN ProductMaster p ON d.ProductID=p.ProductID LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID
    LEFT JOIN SubGroupMaster sg ON p.SubGroupID=sg.SubGroupID LEFT JOIN UnitMaster du ON d.UnitID=du.UnitID LEFT JOIN UnitMaster pu ON p.UnitID=pu.UnitID
    WHERE h.VoucherDate>=@startDate AND h.VoucherDate<@endDate ${all?'':`AND ${outletCondition(direction === 'in' ? 'h.ToLocationID' : 'h.FromLocationID', 'locationId', id)}`} ${allDestinations?'':`AND ${outletCondition(direction === 'in' ? 'h.FromLocationID' : 'h.ToLocationID', 'toLocationId', toId)}`}
    ORDER BY h.VoucherDate,h.SerialNumber,d.SrlNo`);
  const locationName = await outletName(pool, id);
  return {...period,...buildTransferOutDetail(result.recordset||[],group,search),direction,locationId:all?'all':String(id),locationName,toLocationId:allDestinations?'all':String(toId),group,search};
}
async function generateTransferOutExcel(report){
  const label=report.direction==='in'?'In':'Out';
  const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet(`Transfer ${label} Detail`,{views:[{state:'frozen',xSplit:5,ySplit:4}]});ws.columns=columns.map(([,title,width])=>({width}));
  ws.mergeCells('A1:P1');ws.getCell('A1').value=`${report.locationName} — TRANSFER ${label.toUpperCase()} DETAIL & QUANTITY CONVERSION`;
  ws.mergeCells('A2:P2');ws.getCell('A2').value=`${report.startDate} to ${report.endDate}. ${report.direction==='in'?'Receiving':'Source'} outlet: ${report.locationName}. Final Qty = Qty × Conv Qty. Costs are recorded PCostAmount.`;
  ws.mergeCells('A3:P3');ws.getCell('A3').value=`${report.totalEntries} lines | Transfer cost: ${report.totals.amount.toFixed(2)} | ${report.unresolvedEntries} unmapped/conflicting entries retain source quantities.`;
  ws.getRow(4).values=columns.map(([,title])=>title);
  for(const row of report.rows){const added=ws.addRow(columns.map(([key])=>key==='date'?new Date(`${row.date}T00:00:00Z`):row[key]));if(row.mappingStatus!=='mapped')added.getCell(13).note=`Mapping status: ${row.mappingStatus}. Original quantity and unit retained.`;}
  const footer=ws.addRow(['Total',...Array(10).fill(null),report.totals.amount]);
  ws.eachRow((row,index)=>{row.height=index<=4?26:22;row.eachCell({includeEmpty:true},(cell,column)=>{
    cell.font={name:'Calibri',size:10,bold:index<=4||index===footer.number};cell.border={right:{style:'thin',color:{argb:'FFD9D9D9'}},bottom:{style:'thin',color:{argb:'FFD9D9D9'}}};
    cell.alignment={horizontal:typeof cell.value==='number'?'right':'left',vertical:'middle'};
    if(typeof cell.value==='number')cell.numFmt='#,##0.00;[Red](#,##0.00);"-"';if(index>4&&column===2)cell.numFmt='dd-mmm-yyyy';
    if(index===4)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:column>=13?'FFE2EFDA':'FFDCE6F1'}};
    if(index===footer.number)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEFEFEF'}};
  });});ws.autoFilter={from:{row:4,column:1},to:{row:4,column:16}};return wb;
}
module.exports={buildTransferOutDetail,getTransferOutDetail,generateTransferOutExcel};
