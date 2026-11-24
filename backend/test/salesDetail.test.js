const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PassThrough}=require('node:stream');
const {buildSalesDetailRow,salesOptions,getSalesDetailReport,generateSalesDetailExcel,streamSalesDetailExcel}=require('../salesDetailService');
const record=(overrides={})=>({rowId:1,productId:'p1',date:'2025-10-26',locationName:'Bailey Road',group:'Sweet',subGroup:'Khoya',product:'Special Lal Peda Kg',voucherPrefix:'Rkp',voucherYear:'25',voucherSequence:93921,
  customer:'Test customer',unit:'Kgs',quantity:0.01,saleRate:740,amount:7.4,taxAmount:0.352,includeInRate:true,saleLocation:'Ala Carte Sale',...overrides});
test('matches the sample helper keys, voucher, quantity and tax-inclusive final amount',()=>{
  const r=buildSalesDetailRow(record());assert.equal(r.dataMonth,'45931Ala Carte SaleSpecial Lal Peda Kg');assert.equal(r.dataKey,'45956Ala Carte SaleSpecial Lal Peda Kg');
  assert.equal(r.voucherNumber,'Rkp/25/93921');assert.equal(r.saleRate,740);assert.equal(r.finalAmount,7.048);assert.equal(r.quantity,0.01);
});
test('tax-exclusive lines keep their base amount, mapped quantities do not alter money',()=>{
  assert.equal(buildSalesDetailRow(record({includeInRate:false})).finalAmount,7.4);
  assert.equal(buildSalesDetailRow(record({includeInRate:null})).finalAmount,7.4);
  const r=buildSalesDetailRow(record({product:'Honey Bliss 250G',unit:'Pac',quantity:4,amount:1000,taxAmount:50}));
  assert.equal(r.productName,'Honey Bliss Kg');assert.equal(r.finalQty,1);assert.equal(r.finalUnit,'KG');assert.equal(r.amount,1000);assert.equal(r.finalAmount,950);
  assert.equal(buildSalesDetailRow(record({customer:'  '})).customer,'[None]');
});
test('date, channel, outlet, page and page-size inputs are validated',()=>{
  assert.equal(salesOptions({date:'2025-10-31'}).startDate,'2025-10-01');
  assert.equal(salesOptions({date:'2025-10-26',mode:'day'}).startDate,'2025-10-26');
  for(const invalid of [{date:'2025-02-30'},{date:'2025-10-31',channel:'bad'},{date:'2025-10-31',page:0},{date:'2025-10-31',pageSize:201},{date:'2025-10-31',locationId:'bad'}])assert.throws(()=>salesOptions(invalid),/Invalid/);
});
test('Excel places all 21 source, tax, channel and conversion fields correctly',async()=>{
  const row=buildSalesDetailRow(record());const report={rows:[row],locationName:'Bailey Road',startDate:'2025-10-01',endDate:'2025-10-31',totalEntries:1,totals:{amount:7.4,taxAmount:0.352,finalAmount:7.048}};
  const wb=await generateSalesDetailExcel(report);const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const ws=copy.worksheets[0];
  assert.equal(ws.columnCount,21);assert.equal(ws.getCell('I5').value,'Rkp/25/93921');assert.equal(ws.getCell('J5').value,'Test customer');assert.equal(ws.getCell('N5').value,7.4);assert.equal(ws.getCell('O5').value,0.352);assert.equal(ws.getCell('P5').value,7.048);assert.equal(ws.getCell('Q5').value,'Ala Carte Sale');assert.equal(ws.getCell('U5').value,'KG');
});
function fixturePool(records){return {request(){const inputs={};return {input(name,type,value){inputs[name]=value;return this;},async query(query){
  if(query.includes('COUNT_BIG'))return {recordset:[{totalEntries:records.length,amount:records.length*7.4,taxAmount:records.length*0.352,finalAmount:records.length*7.048}]};
  if(query.includes('SELECT DISTINCT'))return {recordset:[{group:'Sweet'}]};
  if(query.includes('SELECT LocationName'))return {recordset:[{LocationName:'Bailey Road'}]};
  if(query.includes('GROUP BY CONVERT(char(10), h.VoucherDate, 23)')) {
    assert.match(query,/h.LocationID IN \(@locationId0, @locationId1\)/);
    assert.deepEqual([inputs.locationId0,inputs.locationId1],[15,17]);
    return {recordset:[{date:'2025-10-31',finalAmount:records.length*7.048}]};
  }
  if(query.includes('AS channel,') && query.includes('GROUP BY CASE')) {
    assert.match(query,/h.LocationID IN \(@locationId0, @locationId1\)/);
    return {recordset:[{channel:'Ala Carte Sale',finalAmount:records.length*7.048}]};
  }
  if(query.includes('d.SrlNo rowId'))return {recordset:records.slice(inputs.offset,inputs.offset+inputs.take)};
  throw new Error('Unexpected query');
}};}};}
test('server pagination is bounded and streaming export includes every filtered row across batches',async()=>{
  const records=Array.from({length:1203},(_,i)=>record({rowId:i+1}));const pool=fixturePool(records);const params={date:'2025-10-31',page:2,pageSize:50};
  const report=await getSalesDetailReport(pool,params);assert.equal(report.rows.length,50);assert.equal(report.rows[0].rowId,'51');assert.equal(report.totalPages,25);
  const stream=new PassThrough();const chunks=[];stream.on('data',chunk=>chunks.push(chunk));await streamSalesDetailExcel(pool,params,stream);
  const ExcelJS=require('exceljs');const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.concat(chunks));const ws=wb.worksheets[0];assert.equal(ws.rowCount,1208);assert.equal(ws.getCell('H1207').value,'Special Lal Peda Kg');assert.equal(ws.getCell('N1208').value,1203*7.4);
});

test('optional sales chart totals cover the entire filtered set regardless of page size',async()=>{
  const records=Array.from({length:100},(_,i)=>record({rowId:i+1}));
  const params={date:'2025-10-31',locationId:'15,17',pageSize:1};
  const table=await getSalesDetailReport(fixturePool(records),params);
  assert.equal(table.dailyTotals,undefined);
  const chart=await getSalesDetailReport(fixturePool(records),{...params,includeDailyTotals:'1'});
  assert.equal(chart.rows.length,1);
  assert.deepEqual(chart.channelTotals,[{channel:'Ala Carte Sale',finalAmount:chart.totals.finalAmount}]);
  assert.deepEqual(chart.dailyTotals,[{date:'2025-10-31',finalAmount:chart.totals.finalAmount}]);
});
