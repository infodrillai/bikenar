const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { sql } = require('./db');
const ExcelJS = require('exceljs');
const { convertProductQuantity } = require('./productReportMapping');
const { wastagePeriod: detailPeriod } = require('./wastageDetailService');
const normalize = value => String(value || '').trim().replace(/\s+/g,' ').toLowerCase();
const round = value => Math.round((value+Number.EPSILON)*1e6)/1e6;
const columns = [
  ['dataKey','Data',24],['date','Date',16],['locationName','Location',22],['group','Group',20],['subGroup','Sub Group',24],['product','Product',40],
  ['voucherNumber','Vch Number',22],['supplier','Supplier',30],['unit','Unit',10],['quantity','Qty',14],['purchaseRate','Pur Rate',14],['amount','Amount',18],
  ['taxAmount','Tax Amt',16],['finalAmount','Final Amount',18],['productName','Product Name',40],['conversionQty','Conv Qty',14],['finalQty','Final Qty',14],['finalUnit','Final Unit',12]
];
function buildPurchaseDetail(records,group='all',search='') {
  const allRows=records.filter(r=>!r.headerDeleted&&!r.detailDeleted).map(record=>{
    const date=String(record.date).slice(0,10);const product=String(record.product||'').trim();
    const groupName=String(record.group||'Other').trim();
    const serial=Math.round((Date.parse(`${date}T00:00:00Z`)-Date.UTC(1899,11,30))/86400000);
    return {rowId:String(record.rowId),productId:record.productId,dataKey:`${serial}${groupName}`,date,locationName:String(record.locationName||'').trim(),group:groupName,
      subGroup:String(record.subGroup||'General').trim(),product,
      voucherNumber:[record.voucherPrefix,record.voucherYear,record.voucherSequence].filter(v=>v!=null&&String(v).trim()!=='').map(v=>String(v).trim()).join('/'),
      supplier:String(record.supplier||'Unknown Supplier').trim(),unit:String(record.unit||'NOS').trim(),quantity:Number(record.quantity)||0,
      purchaseRate:Number(record.purchaseRate)||0,amount:Number(record.amount)||0,taxAmount:Number(record.taxAmount)||0,finalAmount:round((Number(record.amount)||0)-(Number(record.taxAmount)||0)),...convertProductQuantity(product,record.unit,record.quantity),
      remarks:String(record.lineRemarks||'').trim()||String(record.narration||'').trim()};
  });
  const availableGroups=[...new Set(allRows.map(r=>r.group))].sort();
  const rows=allRows.filter(r=>(!group||group==='all'||normalize(r.group)===normalize(group))&&(!search||[r.product,r.productName,r.productId,r.group,r.subGroup,r.voucherNumber,r.supplier,r.remarks,r.locationName].some(v=>normalize(v).includes(normalize(search)))));
  const totals={amount:round(rows.reduce((n,r)=>n+r.amount,0)),taxAmount:round(rows.reduce((n,r)=>n+r.taxAmount,0)),finalAmount:round(rows.reduce((n,r)=>n+r.finalAmount,0)),finalQtyByUnit:{}};
  for(const row of rows)totals.finalQtyByUnit[row.finalUnit]=round((totals.finalQtyByUnit[row.finalUnit]||0)+row.finalQty);
  return {rows,availableGroups,totalEntries:rows.length,totals,mappedEntries:rows.filter(r=>r.mappingStatus==='mapped').length,unresolvedEntries:rows.filter(r=>r.mappingStatus!=='mapped').length};
}
async function getPurchaseDetail(pool,locationId,date,mode='asOf',group='all',search='') {
  const period=detailPeriod(date,mode);const all=locationId==='all';const id=all?null:reportOutletIds(locationId || 15);
  const endExclusive=new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  const req=pool.request().input('startDate',sql.Date,period.startDate).input('endDate',sql.Date,endExclusive);if(!all)bindOutlets(req, 'locationId', id);
  const result=await req.query(`SELECT d.SrlNo rowId,d.ProductID productId,CONVERT(char(10),h.VoucherDate,23) [date],l.LocationName locationName,
    pg.ProductGroupName [group],sg.SubGroupName subGroup,p.ProductName product,h.VchIDPrefix voucherPrefix,h.VchIDYMD voucherYear,h.VchNumber voucherSequence,
    a.AccountName supplier,COALESCE(du.UnitName,pu.UnitName,'NOS') unit,d.Quantity quantity,d.PurchaseCost purchaseRate,d.ItemValue amount,ISNULL(d.TaxAmount,0) taxAmount,
    d.Remarks lineRemarks,h.Narration narration,h.IsDeleted headerDeleted,d.IsDeleted detailDeleted
    FROM PurchaseHeader h JOIN PurchaseDetail d ON h.SerialNumber=d.SerialNumber
    LEFT JOIN LocationMaster l ON h.LocationID=l.LocationID LEFT JOIN AccountMaster a ON h.AccountID=a.AccountID
    LEFT JOIN ProductMaster p ON d.ProductID=p.ProductID LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID
    LEFT JOIN SubGroupMaster sg ON p.SubGroupID=sg.SubGroupID LEFT JOIN UnitMaster du ON d.UnitID=du.UnitID LEFT JOIN UnitMaster pu ON p.UnitID=pu.UnitID
    WHERE h.VoucherDate>=@startDate AND h.VoucherDate<@endDate AND ISNULL(h.IsDeleted,0)=0 AND ISNULL(d.IsDeleted,0)=0 ${all?'':`AND ${outletCondition('h.LocationID', 'locationId', id)}`}
    ORDER BY h.VoucherDate,h.SerialNumber,d.SrlNo`);
  const locationName = await outletName(pool, id);
  return {...period,...buildPurchaseDetail(result.recordset||[],group,search),locationId:all?'all':String(id),locationName,group,search};
}
async function generatePurchaseExcel(report) {
  const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Purchase Detail',{views:[{state:'frozen',xSplit:6,ySplit:4}]});ws.columns=columns.map(([,title,width])=>({width}));
  ws.mergeCells('A1:R1');ws.getCell('A1').value=`${report.locationName} — PURCHASE DETAIL & QUANTITY CONVERSION`;
  ws.mergeCells('A2:R2');ws.getCell('A2').value=`${report.startDate} to ${report.endDate}. Final Qty = Qty × Conv Qty. Amount is recorded ItemValue; Final Amount = Amount − Tax Amt; deleted purchases excluded.`;
  ws.mergeCells('A3:R3');ws.getCell('A3').value=`${report.totalEntries} entries | Purchase amount: ${report.totals.amount.toFixed(2)} | ${report.unresolvedEntries} unmapped/conflicting entries retain original quantities.`;
  ws.getRow(4).values=columns.map(([,title])=>title);
  for(const row of report.rows){const added=ws.addRow(columns.map(([key])=>key==='date'?new Date(`${row.date}T00:00:00Z`):row[key]));if(row.mappingStatus!=='mapped')added.getCell(15).note=`Mapping status: ${row.mappingStatus}. Original quantity and unit retained.`;}
  const footer=ws.addRow(['Total',...Array(10).fill(null),report.totals.amount,report.totals.taxAmount,report.totals.finalAmount]);
  ws.eachRow((row,index)=>{row.height=index<=4?26:22;row.eachCell({includeEmpty:true},(cell,column)=>{
    cell.font={name:'Calibri',size:10,bold:index<=4||index===footer.number};cell.border={right:{style:'thin',color:{argb:'FFD9D9D9'}},bottom:{style:'thin',color:{argb:'FFD9D9D9'}}};
    cell.alignment={horizontal:typeof cell.value==='number'?'right':'left',vertical:'middle'};
    if(typeof cell.value==='number')cell.numFmt='#,##0.00;[Red](#,##0.00);"-"';if(index>4&&column===2)cell.numFmt='dd-mmm-yyyy';
    if(index===4)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:column>=15?'FFE2EFDA':'FFDCE6F1'}};
    if(index===footer.number)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEFEFEF'}};
  });});
  ws.autoFilter={from:{row:4,column:1},to:{row:4,column:18}};return wb;
}
module.exports={buildPurchaseDetail,getPurchaseDetail,generatePurchaseExcel};
