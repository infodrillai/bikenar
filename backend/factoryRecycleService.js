const {sql}=require('./db');
const {wastagePeriod}=require('./wastageDetailService');
const {buildOutletWastage}=require('./outletWastageService');
async function getFactoryRecycle(pool,{date,mode='day'}={}){
 const period=wastagePeriod(date,mode);const end=new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10);
 const result=await pool.request().input('start',sql.Date,period.startDate).input('end',sql.Date,end).query(`SELECT d.SrlNo rowId,CONVERT(char(10),h.VoucherDate,23) date,f.WarehouseName fromWarehouse,t.WarehouseName toWarehouse,pg.ProductGroupName [group],p.ProductName product,COALESCE(u.UnitName,'NOS') unit,d.Quantity quantity,d.SaleRate saleRate,d.PCostAmount purchaseAmount,d.SRateAmount saleAmount FROM StockTransferHeader h JOIN StockTransferDetail d ON h.SerialNumber=d.SerialNumber LEFT JOIN WarehouseMaster f ON COALESCE(d.FromWarehouseID,h.FromWarehouseID)=f.WarehouseID LEFT JOIN WarehouseMaster t ON COALESCE(d.ToWarehouseID,h.ToWarehouseID)=t.WarehouseID LEFT JOIN ProductMaster p ON d.ProductID=p.ProductID LEFT JOIN ProductGroupMaster pg ON p.ProductGroupID=pg.ProductGroupID LEFT JOIN UnitMaster u ON d.UnitID=u.UnitID WHERE h.FromLocationID=19 AND h.ToLocationID=19 AND COALESCE(d.ToWarehouseID,h.ToWarehouseID) IN (10,11) AND h.VoucherDate>=@start AND h.VoucherDate<@end ORDER BY h.VoucherDate,h.SerialNumber,d.SrlNo`);
 const rows=result.recordset.map(r=>({...r,rowId:String(r.rowId),locationName:r.toWarehouse,quantity:Number(r.quantity)||0,saleRate:Number(r.saleRate)||0,purchaseAmount:Number(r.purchaseAmount)||0,saleAmount:Number(r.saleAmount)||0}));return buildFactoryRecycleDays(buildOutletWastage({...period,rows}));
}
function buildFactoryRecycleDays(report){
 const round=n=>Math.round(n*1e6)/1e6;
 const dates=[...new Set(report.rows.map(r=>r.date))].sort();
 const total=rows=>({quantity:round(rows.reduce((n,r)=>n+r.quantity,0)),purchaseAmount:round(rows.reduce((n,r)=>n+r.purchaseAmount,0)),saleAmount:round(rows.reduce((n,r)=>n+r.saleAmount,0))});
 return {...report,days:dates.map(date=>{const rows=report.rows.filter(r=>r.date===date);return {date,sections:['Recycle','Wastage'].map(name=>{const entries=rows.filter(r=>r.toWarehouse===name);return {name,rows:entries,...total(entries)};}),...total(rows)};})};
}
const ExcelJS=require('exceljs');
const cols=[['date','Date',16],['group','Group',22],['fromWarehouse','From Warehouse',28],['product','Product',40],['toWarehouse','To Warehouse',22],['unit','Unit',10],['quantity','Qty',14],['saleRate','Sal Rate',14],['saleAmount','SRate Amount',18],['purchaseAmount','PRate Amount',18]];
async function generateFactoryRecycleExcel(report){const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Factory Recycle & Wastage',{views:[{state:'frozen',ySplit:4}]});ws.columns=cols.map(([,name,width])=>({width}));ws.mergeCells('A1:J1');ws.getCell('A1').value='FACTORY RECYCLE & WASTAGE';ws.mergeCells('A2:J2');ws.getCell('A2').value=`${report.startDate} to ${report.endDate} · Factory warehouse movements`;ws.mergeCells('A3:J3');ws.getCell('A3').value='Qty totals combine source units, as in the supplied sheet. Amounts are recorded purchase and sale values.';ws.getRow(4).values=cols.map(([,title])=>title);
 const addTotal=(date,label,values,grand)=>{const row=ws.addRow([new Date(`${date}T00:00:00Z`),label,'','','','',values.quantity,null,values.saleAmount,values.purchaseAmount]);row.eachCell({includeEmpty:true},c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:grand?'FFFFE066':'FFA9D18E'}};c.font={bold:true};});};
 for(const [index,day] of (report.days||buildFactoryRecycleDays(report).days).entries()){
  if(index){ws.addRow([]);const h=ws.addRow(cols.map(([,title])=>title));h.eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFBFBFBF'}};c.font={bold:true};});}
  for(const section of day.sections){for(const r of section.rows)ws.addRow(cols.map(([key])=>key==='date'?new Date(`${r.date}T00:00:00Z`):r[key]));ws.addRow([]);addTotal(day.date,`TTL ${section.name.toUpperCase()}`,section,false);if(section.name==='Recycle')ws.addRow([]);}
  addTotal(day.date,'GRAND TTL',day,true);
 }
 ws.eachRow((r,i)=>r.eachCell({includeEmpty:true},(c,j)=>{c.border={bottom:{style:'thin',color:{argb:'FFD9D9D9'}},right:{style:'thin',color:{argb:'FFD9D9D9'}}};if(typeof c.value==='number')c.numFmt='#,##0.00';if(i>4&&j===1&&c.value instanceof Date)c.numFmt='dd-mmm-yy';if(i===4){c.font={bold:true};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFBFBFBF'}};}}));return wb;}

module.exports={getFactoryRecycle,generateFactoryRecycleExcel,buildFactoryRecycleDays};
