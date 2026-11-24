const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildWastageDetail,generateWastageDetailExcel,getWastageDetailReport}=require('../wastageDetailService');
const record=(overrides={})=>({rowId:1,productId:'p',date:'2026-10-01',locationName:'Bailey Road',group:'Namkeen',subGroup:'Mixture',product:'Bhujia Pouch 18G 5/-',voucherPrefix:'Rkp',voucherYear:'26',voucherSequence:4786,unit:'Nos',quantity:60,purchaseRate:5,purchaseAmount:300,saleAmount:300,...overrides});
test('consumption keeps each voucher line, type and precise source cost',()=>{
  const r=buildWastageDetail([record(),record({rowId:2,product:'Arrarot',quantity:0.038,purchaseRate:37,purchaseAmount:1.406,unit:'Kgs'})],'all','','Consumption');
  assert.equal(r.totalEntries,2);assert.equal(r.rows[0].type,'Consumption');assert.equal(r.rows[0].voucherNumber,'Rkp/26/4786');assert.equal(r.rows[0].finalQty,60);
  assert.equal(r.rows[1].quantity,0.038);assert.equal(r.rows[1].purchaseAmount,1.406);assert.equal(r.totals.purchaseAmount,301.406);
});
test('conversion applies to consumption quantities without scaling purchase amounts',()=>{
  const r=buildWastageDetail([record({product:'Honey Bliss 250G',unit:'Pac',quantity:4,purchaseAmount:280})],'all','','Consumption');
  assert.equal(r.rows[0].productName,'Honey Bliss Kg');assert.equal(r.rows[0].conversionQty,0.25);assert.equal(r.rows[0].finalQty,1);assert.equal(r.rows[0].purchaseAmount,280);
});
test('consumption Excel matches the requested 15-column layout and total cost',async()=>{
  const r={...buildWastageDetail([record()],'all','','Consumption'),entryType:'Consumption',locationName:'Bailey Road',startDate:'2026-10-01',endDate:'2026-10-01'};
  const wb=await generateWastageDetailExcel(r);const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const ws=copy.worksheets[0];
  assert.equal(ws.columnCount,15);assert.match(ws.getCell('A1').value,/CONSUMPTION/);assert.equal(ws.getCell('F5').value,'Consumption');assert.equal(ws.getCell('G5').value,'Rkp/26/4786');assert.equal(ws.getCell('K5').value,300);assert.equal(ws.getCell('N5').value,60);assert.equal(ws.getCell('K6').value,300);
});
test('invalid stock journal types cannot be requested',async()=>{await assert.rejects(()=>getWastageDetailReport({},15,'2026-10-01','day','all','',999),/Invalid/);});
