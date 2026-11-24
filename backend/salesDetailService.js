const { reportOutletIds, outletCondition, bindOutlets, outletName } = require('./reportOutlets');
const {sql}=require('./db');
const ExcelJS=require('exceljs');
const {convertProductQuantity,getProductReportMapping}=require('./productReportMapping');
const {wastagePeriod:detailPeriod}=require('./wastageDetailService');
const normalize=value=>String(value||'').trim().replace(/\s+/g,' ').toLowerCase();
const round=value=>Math.round((value+Number.EPSILON)*1e6)/1e6;
const columns=[['dataMonth','Data Month',42],['dataKey','Data',42],['month','Month',14],['date','Date',16],['locationName','Location',22],['group','Group',20],['subGroup','Sub Group',24],['product','Product',40],['voucherNumber','Vch Number',24],['customer','Customer',30],['unit','Unit',10],['quantity','Qty',14],['saleRate','Sal Rate',14],['amount','Amount',18],['taxAmount','Tax Amt',16],['finalAmount','Final Amount',18],['saleLocation','Sale Location',20],['productName','Product Name',40],['conversionQty','Conv Qty',14],['finalQty','Final Qty',14],['finalUnit','Final Unit',12]];
const excelSerial=date=>Math.round((Date.parse(`${date}T00:00:00Z`)-Date.UTC(1899,11,30))/86400000);
function buildSalesDetailRow(record){
  const date=String(record.date).slice(0,10);const product=String(record.product||'').trim();const conversion=convertProductQuantity(product,record.unit,record.quantity);
  const saleLocation=['Ala Carte Sale','Swiggy Sale','Zomato Sale'].includes(record.saleLocation)?record.saleLocation:'Ala Carte Sale';
  const amount=Number(record.amount)||0;const taxAmount=Number(record.taxAmount)||0;
  const finalAmount=record.includeInRate===true||record.includeInRate===1?amount-taxAmount:amount;
  return {rowId:String(record.rowId),productId:record.productId,date,month:new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'}).replace(' ','-'),
    dataMonth:`${excelSerial(date.slice(0,7)+'-01')}${saleLocation}${conversion.productName}`,dataKey:`${excelSerial(date)}${saleLocation}${conversion.productName}`,
    locationName:String(record.locationName||'').trim(),group:String(record.group||'Other').trim(),subGroup:String(record.subGroup||'General').trim(),product,
    voucherNumber:[record.voucherPrefix,record.voucherYear,record.voucherSequence].filter(v=>v!=null&&String(v).trim()!=='').map(v=>String(v).trim()).join('/'),
    customer:String(record.customer||'').trim()||'[None]',unit:String(record.unit||'NOS').trim(),quantity:Number(record.quantity)||0,saleRate:Number(record.saleRate)||0,
    amount,taxAmount,finalAmount:round(finalAmount),saleLocation,...conversion};
}
function salesOptions(params){
  const period=detailPeriod(params.date,params.mode||'asOf');
  const id=params.locationId==='all'?null:reportOutletIds(params.locationId || 15);
  const channel=params.channel||'all';if(!['all','alaCarte','swiggy','zomato'].includes(channel))throw new Error('Invalid sale channel.');
  const page=Number(params.page??1),pageSize=Number(params.pageSize??50);
  if(!Number.isInteger(page)||page<1||!Number.isInteger(pageSize)||pageSize<1||pageSize>200)throw new Error('Invalid report page.');
  return {...period,id,channel,page,pageSize,group:String(params.group||'all'),search:String(params.search||'').trim()};
}
const channelCase=`CASE WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy Sale' WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato Sale' ELSE 'Ala Carte Sale' END`;
const from=`FROM SaleHeader h JOIN SaleDetail d ON h.SerialNumber=d.SerialNumber
  LEFT JOIN ProductMaster p ON d.ProductID=p.ProductID LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID
  LEFT JOIN SubGroupMaster sg ON p.SubGroupID=sg.SubGroupID LEFT JOIN LocationMaster l ON h.LocationID=l.LocationID
  LEFT JOIN CustomerMaster c ON h.CustomerID=c.CustomerID LEFT JOIN UnitMaster du ON d.UnitID=du.UnitID LEFT JOIN UnitMaster pu ON p.UnitID=pu.UnitID`;
const fields=`d.SrlNo rowId,d.ProductID productId,CONVERT(char(10),h.VoucherDate,23) [date],l.LocationName locationName,pg.ProductGroupName [group],sg.SubGroupName subGroup,
  p.ProductName product,h.VchIDPrefix voucherPrefix,h.VchIDYMD voucherYear,h.VchNumber voucherSequence,c.CustomerName customer,
  COALESCE(du.UnitName,pu.UnitName,'NOS') unit,d.Quantity quantity,d.SaleRate saleRate,d.FinalSaleAmount amount,d.TaxAmount taxAmount,d.IncludeInRate includeInRate,${channelCase} saleLocation`;
function xmlEscape(value){return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
async function prepareSalesDetail(pool,params){
  const options=salesOptions(params);const ids=[];
  if(options.search){const products=await pool.request().query('SELECT ProductID,ProductName FROM ProductMaster');for(const product of products.recordset||[]){const mapped=getProductReportMapping(product.ProductName);if(mapped&&normalize(mapped.productName).includes(normalize(options.search)))ids.push(product.ProductID);}}
  const endExclusive=new Date(Date.parse(`${options.endDate}T00:00:00Z`)+86400000).toISOString().slice(0,10);
  const basic=`h.VoucherDate>=@startDate AND h.VoucherDate<@endDate ${options.id===null?'':`AND ${outletCondition('h.LocationID', 'locationId', options.id)}`} ${options.channel==='all'?'':`AND ${channelCase}=@channel`}`;
  const where=`${basic} ${options.group==='all'?'':'AND pg.ProductGroupName=@group'} ${!options.search?'':`AND (p.ProductName LIKE @search OR c.CustomerName LIKE @search OR sg.SubGroupName LIKE @search OR pg.ProductGroupName LIKE @search OR d.ProductID LIKE @search OR CONCAT(h.VchIDPrefix,'/',h.VchIDYMD,'/',h.VchNumber) LIKE @search OR d.ProductID IN (SELECT T.item.value('.','varchar(30)') FROM (SELECT CAST(@matchingIds AS xml) AS ids) X CROSS APPLY X.ids.nodes('/ids/id') AS T(item)))`}`;
  const bind=()=>{const req=pool.request().input('startDate',sql.Date,options.startDate).input('endDate',sql.Date,endExclusive);
    if(options.id!==null)bindOutlets(req, 'locationId', options.id);
    if(options.channel!=='all')req.input('channel',sql.VarChar,{alaCarte:'Ala Carte Sale',swiggy:'Swiggy Sale',zomato:'Zomato Sale'}[options.channel]);
    if(options.group!=='all')req.input('group',sql.NVarChar,options.group);
    if(options.search)req.input('search',sql.NVarChar,`%${options.search}%`).input('matchingIds',sql.NVarChar(sql.MAX),`<ids>${ids.map(id=>`<id>${xmlEscape(id)}</id>`).join('')}</ids>`);
    return req;};
  return {options,basic,where,bind};
}
async function getSalesDetailContext(pool,params){
  const plan=await prepareSalesDetail(pool,params);const {options,bind,where,basic}=plan;
  const [summary,groups,location]=await Promise.all([
    bind().query(`SELECT COUNT_BIG(*) totalEntries,ISNULL(SUM(d.FinalSaleAmount),0) amount,ISNULL(SUM(d.TaxAmount),0) taxAmount,
      ISNULL(SUM(CASE WHEN d.IncludeInRate=1 THEN d.FinalSaleAmount-ISNULL(d.TaxAmount,0) ELSE d.FinalSaleAmount END),0) finalAmount ${from} WHERE ${where}`),
    bind().query(`SELECT DISTINCT ISNULL(pg.ProductGroupName,'Other') [group] ${from} WHERE ${basic} ORDER BY [group]`),
    outletName(pool, options.id)
  ]);
  const totals=summary.recordset[0];const totalEntries=Number(totals.totalEntries)||0;const totalPages=Math.max(1,Math.ceil(totalEntries/options.pageSize));const page=Math.min(options.page,totalPages);
  const report={...options,locationId:options.id===null?'all':String(options.id),locationName:location,
    page,totalPages,totalEntries,availableGroups:(groups.recordset||[]).map(r=>r.group),totals:{amount:round(Number(totals.amount)||0),taxAmount:round(Number(totals.taxAmount)||0),finalAmount:round(Number(totals.finalAmount)||0)}};
  return {plan,report};
}
async function fetchSalesRows(plan,offset,take){
  const result=await plan.bind().input('offset',sql.Int,offset).input('take',sql.Int,take).query(`SELECT ${fields} ${from} WHERE ${plan.where} ORDER BY h.VoucherDate,h.SerialNumber,d.SrlNo OFFSET @offset ROWS FETCH NEXT @take ROWS ONLY`);
  return (result.recordset||[]).map(buildSalesDetailRow);
}
async function getSalesDetailReport(pool, params) {
  const { plan, report } = await getSalesDetailContext(pool, params);
  const includeCharts = params.includeDailyTotals === '1';
  const [rows, daily, channels] = await Promise.all([
    fetchSalesRows(plan, (report.page - 1) * report.pageSize, report.pageSize),
    includeCharts ? plan.bind().query(`
      SELECT CONVERT(char(10), h.VoucherDate, 23) AS [date],
        SUM(CASE WHEN d.IncludeInRate=1 THEN d.FinalSaleAmount-ISNULL(d.TaxAmount,0) ELSE d.FinalSaleAmount END) AS finalAmount
      ${from} WHERE ${plan.where}
      GROUP BY CONVERT(char(10), h.VoucherDate, 23) ORDER BY [date]`) : null,
    includeCharts ? plan.bind().query(`
      SELECT ${channelCase} AS channel,
        SUM(CASE WHEN d.IncludeInRate=1 THEN d.FinalSaleAmount-ISNULL(d.TaxAmount,0) ELSE d.FinalSaleAmount END) AS finalAmount
      ${from} WHERE ${plan.where}
      GROUP BY ${channelCase}`) : null,
  ]);
  return { ...report, rows, ...(daily ? {
    dailyTotals: daily.recordset.map(row => ({ date: row.date, finalAmount: round(Number(row.finalAmount) || 0) })),
    channelTotals: channels.recordset.map(row => ({ channel: row.channel, finalAmount: round(Number(row.finalAmount) || 0) })),
  } : {}) };
}
function initializeSheet(workbook,report){
  const ws=workbook.addWorksheet('Sales Detail',{views:[{state:'frozen',xSplit:4,ySplit:4}]});ws.columns=columns.map(([,title,width])=>({width}));
  ws.mergeCells('A1:U1');ws.getCell('A1').value=`${report.locationName} — SALES DETAIL & QUANTITY CONVERSION`;
  ws.mergeCells('A2:U2');ws.getCell('A2').value=`${report.startDate} to ${report.endDate}. Amount and Tax Amt are recorded line values. Final Amount excludes included tax; tax-exclusive lines retain their base amount.`;
  ws.mergeCells('A3:U3');ws.getCell('A3').value=`${report.totalEntries} lines | Amount ${report.totals.amount.toFixed(2)} | Tax ${report.totals.taxAmount.toFixed(2)} | Final Amount ${report.totals.finalAmount.toFixed(2)}`;
  ws.getRow(4).values=columns.map(([,title])=>title);
  for(let i=1;i<=4;i++)styleRow(ws.getRow(i),true,false);
  ws.autoFilter={from:{row:4,column:1},to:{row:4,column:21}};return ws;
}
function styleRow(row,header=false,total=false){row.height=header?26:22;row.eachCell({includeEmpty:true},(cell,column)=>{
  cell.font={name:'Calibri',size:10,bold:header||total};cell.border={right:{style:'thin',color:{argb:'FFD9D9D9'}},bottom:{style:'thin',color:{argb:'FFD9D9D9'}}};cell.alignment={horizontal:typeof cell.value==='number'?'right':'left',vertical:'middle'};
  if(typeof cell.value==='number')cell.numFmt='#,##0.00;[Red](#,##0.00);"-"';if(!header&&column===4)cell.numFmt='dd-mmm-yy';
  if(header&&row.number===4)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:column>=17?'FFE2EFDA':'FFDCE6F1'}};
  if(total)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEFEFEF'}};
});}
function addLine(ws,record){const row=ws.addRow(columns.map(([key])=>key==='date'?new Date(`${record.date}T00:00:00Z`):record[key]));styleRow(row);return row;}
function addTotal(ws,report){const cells=Array(21).fill(null);cells[0]='Total';cells[13]=report.totals.amount;cells[14]=report.totals.taxAmount;cells[15]=report.totals.finalAmount;const row=ws.addRow(cells);styleRow(row,false,true);return row;}
async function generateSalesDetailExcel(report){const wb=new ExcelJS.Workbook();const ws=initializeSheet(wb,report);for(const row of report.rows)addLine(ws,row);addTotal(ws,report);return wb;}
async function streamSalesDetailExcel(pool,params,output){
  const {plan,report}=await getSalesDetailContext(pool,params);const wb=new ExcelJS.stream.xlsx.WorkbookWriter({stream:output,useStyles:true,useSharedStrings:false});const ws=initializeSheet(wb,report);
  for(let i=1;i<=4;i++)ws.getRow(i).commit();
  for(let offset=0;offset<report.totalEntries;offset+=1000){const rows=await fetchSalesRows(plan,offset,1000);for(const row of rows)addLine(ws,row).commit();if(!rows.length)break;}
  addTotal(ws,report).commit();ws.commit();await wb.commit();
}
module.exports={buildSalesDetailRow,salesOptions,getSalesDetailReport,generateSalesDetailExcel,streamSalesDetailExcel};
