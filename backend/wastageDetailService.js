const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const { sql } = require('./db');
const ExcelJS = require('exceljs');
const { convertProductQuantity } = require('./productReportMapping');
const normalize = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const round = value => Math.round((value + Number.EPSILON)*1e6)/1e6;
const columns = [
  ['dataKey','Data',24],['date','Date',16],['locationName','Location',22],['group','Group',20],['subGroup','Sub Group',24],['product','Product',40],
  ['type','Type',14],['voucherNumber','Vch Number',22],['unit','Unit',10],['quantity','Qty',14],['purchaseRate','Pur Rate',14],
  ['purchaseAmount','PRate Amount',18],['saleAmount','SRate Amount',18],['productName','Product Name',40],['conversionQty','Conv Qty',14],
  ['finalQty','Final Qty',14],['finalUnit','Final Unit',12],['remarks','Remarks',44]
];
function wastagePeriod(date, mode = 'day') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0,10)!==date) throw new Error('Invalid report date.');
  if (!['day','asOf'].includes(mode)) throw new Error('Invalid date mode.');
  return { startDate:mode==='asOf'?`${date.slice(0,7)}-01`:date, endDate:date, dateMode:mode };
}
function buildWastageDetail(records, group = 'all', search = '', entryType = 'Wastage') {
  const sourceRows = records.map(record => {
    const product=String(record.product || '').trim();
    const date=String(record.date).slice(0,10);
    const groupName=String(record.group || 'Other').trim().replace(/_1$/,'');
    const quantity=Number(record.quantity)||0;
    // Excel date serial + source group, matching the helper key in the supplied format.
    const serial=Math.round((Date.parse(`${date}T00:00:00Z`)-Date.UTC(1899,11,30))/86400000);
    return {
      rowId:String(record.rowId),productId:record.productId,date,dataKey:`${serial}${groupName}`,
      locationName:String(record.locationName || '').trim(),group:groupName,subGroup:String(record.subGroup || 'General').trim(),product,
      type:entryType,voucherNumber:[record.voucherPrefix,record.voucherYear,record.voucherSequence].filter(value=>value!=null&&String(value).trim()!=='').map(value=>String(value).trim()).join('/'),
      unit:String(record.unit || 'NOS').trim(),quantity,saleRate:Number(record.saleRate)||0,purchaseRate:Number(record.purchaseRate)||0,purchaseAmount:Number(record.purchaseAmount)||0,saleAmount:Number(record.saleAmount)||0,
      ...convertProductQuantity(product, record.unit, quantity),
      remarks:String(record.lineRemarks || '').trim() || String(record.narration || '').trim()
    };
  });
  const availableGroups=[...new Set(sourceRows.map(row=>row.group))].sort();
  const rows=sourceRows.filter(row=>(!group||group==='all'||normalize(row.group)===normalize(group)) &&
    (!search||[row.product,row.productName,row.productId,row.group,row.subGroup,row.voucherNumber,row.remarks,row.locationName].some(value=>normalize(value).includes(normalize(search)))));
  const totals={purchaseAmount:0,saleAmount:0,finalQtyByUnit:{}};
  for (const row of rows) {
    totals.purchaseAmount+=row.purchaseAmount;totals.saleAmount+=row.saleAmount;
    totals.finalQtyByUnit[row.finalUnit]=(totals.finalQtyByUnit[row.finalUnit]||0)+row.finalQty;
  }
  totals.purchaseAmount=round(totals.purchaseAmount);totals.saleAmount=round(totals.saleAmount);
  for (const unit of Object.keys(totals.finalQtyByUnit)) totals.finalQtyByUnit[unit]=round(totals.finalQtyByUnit[unit]);
  return { rows,totalEntries:rows.length,availableGroups,totals,mappedEntries:rows.filter(r=>r.mappingStatus==='mapped').length,
    unresolvedEntries:rows.filter(r=>r.mappingStatus!=='mapped').length };
}
async function getWastageDetailReport(pool, locationId, date, mode = 'day', group = 'all', search = '', journalType = 238) {
  if (![73,235,238].includes(journalType)) throw new Error('Invalid stock journal type.');
  const entryType = journalType === 73 ? 'Production' : journalType === 235 ? 'Consumption' : 'Wastage';
  const period=wastagePeriod(date,mode);
  const all=locationId==='all';const id=all?null:reportOutletIds(locationId || 15);
  const endExclusive=new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  const request=pool.request().input('journalType',sql.SmallInt,journalType).input('startDate',sql.Date,period.startDate).input('endDate',sql.Date,endExclusive);
  if(!all)bindOutlets(request, 'locationId', id);
  const result=await request.query(`SELECT d.SrlNo rowId,d.ProductID productId,CONVERT(char(10),h.VoucherDate,23) [date],l.LocationName locationName,
    pg.ProductGroupName [group],sg.SubGroupName subGroup,p.ProductName product,h.VchIDPrefix voucherPrefix,h.VchIDYMD voucherYear,h.VchNumber voucherSequence,
    COALESCE(du.UnitName,pu.UnitName,'NOS') unit,d.Quantity quantity,d.SellingRate saleRate,d.PurchaseCost purchaseRate,d.PRateValue purchaseAmount,d.SRateValue saleAmount,
    d.Remarks lineRemarks,h.Narration narration
    FROM StockJournalDetail d JOIN StockJournalHeader h ON d.SerialNumber=h.SerialNumber
    LEFT JOIN LocationMaster l ON h.LocationID=l.LocationID LEFT JOIN ProductMaster p ON d.ProductID=p.ProductID
    LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID LEFT JOIN SubGroupMaster sg ON p.SubGroupID=sg.SubGroupID
    LEFT JOIN UnitMaster du ON d.UnitID=du.UnitID LEFT JOIN UnitMaster pu ON p.UnitID=pu.UnitID
    WHERE d.JournalType=@journalType AND h.VoucherDate>=@startDate AND h.VoucherDate<@endDate ${all?'':`AND ${outletCondition('h.LocationID', 'locationId', id)}`}
    ORDER BY h.VoucherDate,h.SerialNumber,d.SrlNo`);
  const locationName = await outletName(pool, id);
  return {...period,...buildWastageDetail(result.recordset||[],group,search,entryType),entryType,locationId:all?'all':String(id),locationName,group,search};
}
async function generateWastageDetailExcel(report) {
  const isProduction = report.entryType === 'Production';
  const isConsumption = report.entryType === 'Consumption' || isProduction;
  const fields = isConsumption ? columns.filter(([key])=>!['dataKey','saleAmount','remarks'].includes(key)) : columns;
  const title = isProduction ? 'Production' : isConsumption ? 'Consumption' : 'Wastage';
  const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet(`${title} Detail`,{views:[{state:'frozen',xSplit:isConsumption?5:6,ySplit:4}]});
  ws.columns=fields.map(([,label,width])=>({width}));
  ws.mergeCells(1,1,1,fields.length);ws.getCell('A1').value=`${report.locationName} — ${title.toUpperCase()} DETAIL & QUANTITY CONVERSION`;
  ws.mergeCells(2,1,2,fields.length);ws.getCell('A2').value=`${report.startDate} to ${report.endDate}. Final Qty = Qty × Conv Qty. Unmapped/conflicting products retain original quantities. Amounts remain as recorded.`;
  ws.mergeCells(3,1,3,fields.length);ws.getCell('A3').value=`${report.totalEntries} entries | Cost: ${report.totals.purchaseAmount.toFixed(2)}${isConsumption?'':` | Sale value: ${report.totals.saleAmount.toFixed(2)}`} | ${report.unresolvedEntries} unmapped/conflicting entries`;
  ws.getRow(4).values=fields.map(([,label])=>label);
  const productNameColumn=fields.findIndex(([key])=>key==='productName')+1;
  const dateColumn=fields.findIndex(([key])=>key==='date')+1;
  for(const row of report.rows) {
    const added=ws.addRow(fields.map(([key])=>key==='date'?new Date(`${row.date}T00:00:00Z`):row[key]));
    if(row.mappingStatus!=='mapped') added.getCell(productNameColumn).note=`Mapping status: ${row.mappingStatus}. Original quantity and unit retained.`;
  }
  const footerValues=fields.map(([key],index)=>index===0?'Total':key==='purchaseAmount'?report.totals.purchaseAmount:key==='saleAmount'?report.totals.saleAmount:null);
  const footer=ws.addRow(footerValues);
  ws.eachRow((row,index)=>{
    row.height=index<=4?26:22;
    row.eachCell({includeEmpty:true},(cell,column)=>{
      cell.font={name:'Calibri',size:10,bold:index<=4||index===footer.number};
      cell.border={right:{style:'thin',color:{argb:'FFD9D9D9'}},bottom:{style:'thin',color:{argb:'FFD9D9D9'}}};
      cell.alignment={horizontal:typeof cell.value==='number'?'right':'left',vertical:'middle'};
      if(typeof cell.value==='number')cell.numFmt='#,##0.00;[Red](#,##0.00);"-"';
      if(index>4&&column===dateColumn)cell.numFmt='dd-mmm-yy';
      if(index===4)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:column>=productNameColumn?'FFE2EFDA':'FFDCE6F1'}};
      if(index===footer.number)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEFEFEF'}};
    });
  });
  ws.autoFilter={from:{row:4,column:1},to:{row:4,column:fields.length}};
  return wb;
}

module.exports={getWastageDetailReport,generateWastageDetailExcel,buildWastageDetail,wastagePeriod,columns};
