const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildWastageDetail, wastagePeriod, generateWastageDetailExcel } = require('../wastageDetailService');
const record = (overrides={}) => ({ rowId:1,productId:'p1',date:'2026-10-01',locationName:'Bailey Road',group:'Raw Material',subGroup:'Fruits & Vegetable',product:'Shimla Mirch',
  voucherPrefix:'Rkp',voucherYear:'26',voucherSequence:4793,unit:'Kgs',quantity:0.4,purchaseRate:52,purchaseAmount:20.8,saleAmount:20.8,lineRemarks:'Kitchen cutting wastage.',narration:'Voucher reason',...overrides });

test('date filters support one day and month-to-date with validation',()=>{
  assert.deepEqual(wastagePeriod('2026-10-21'),{startDate:'2026-10-21',endDate:'2026-10-21',dateMode:'day'});
  assert.equal(wastagePeriod('2026-10-21','asOf').startDate,'2026-10-01');
  assert.throws(()=>wastagePeriod('2026-02-30'),/Invalid/);
  assert.throws(()=>wastagePeriod('2026-10-21','bad'),/Invalid/);
});
test('matches source fields, Excel helper key, voucher number and remark precedence',()=>{
  const r=buildWastageDetail([record()]);const row=r.rows[0];
  assert.equal(row.dataKey,'46296Raw Material');
  assert.equal(row.voucherNumber,'Rkp/26/4793');
  assert.equal(row.unit,'Kgs');assert.equal(row.finalUnit,'KG');assert.equal(row.mappingStatus,'unit-conflict');
  assert.equal(row.purchaseRate,52);assert.equal(row.purchaseAmount,20.8);
  assert.equal(row.remarks,'Kitchen cutting wastage.');
  assert.equal(buildWastageDetail([record({lineRemarks:'   '})]).rows[0].remarks,'Voucher reason');
});
test('converts variant quantities without changing amounts or merging voucher lines',()=>{
  const rows=[record({rowId:2,product:'Honey Bliss 250G',group:'Bakery',unit:'Pac',quantity:4,purchaseRate:70,purchaseAmount:280,saleAmount:600}),
    record({rowId:3,product:'Honey Bliss 250G',group:'Bakery',unit:'Pac',quantity:2,purchaseAmount:140,saleAmount:300}),
    record({rowId:4,product:'Unknown Pack',unit:'Pcs',quantity:3})];
  const r=buildWastageDetail(rows);
  assert.equal(r.totalEntries,3);
  assert.equal(r.rows[0].productName,'Honey Bliss Kg');assert.equal(r.rows[0].conversionQty,0.25);assert.equal(r.rows[0].finalQty,1);
  assert.equal(r.rows[0].purchaseAmount,280);assert.equal(r.rows[0].purchaseRate,70);
  assert.equal(r.rows[1].finalQty,0.5);
  assert.equal(r.rows[2].mappingStatus,'unmapped');assert.equal(r.rows[2].conversionQty,1);assert.equal(r.rows[2].finalQty,3);
  assert.equal(r.totals.finalQtyByUnit.KG,1.5);assert.equal(r.totals.finalQtyByUnit.NOS,3);
  assert.equal(buildWastageDetail(rows,'Bakery','Honey Bliss Kg').totalEntries,2);
  assert.equal(buildWastageDetail(rows,'all','Rkp/26/4793').totalEntries,3);
});
test('Excel keeps source and converted fields, date types, and amount totals in their correct columns',async()=>{
  const report={...wastagePeriod('2026-10-01'),...buildWastageDetail([record()]),locationName:'Bailey Road'};
  const wb=await generateWastageDetailExcel(report);const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const ws=copy.worksheets[0];
  assert.equal(ws.columnCount,18);assert.equal(ws.getCell('A5').value,'46296Raw Material');assert.ok(ws.getCell('B5').value instanceof Date);
  assert.equal(ws.getCell('H5').value,'Rkp/26/4793');assert.equal(ws.getCell('L5').value,20.8);assert.equal(ws.getCell('Q5').value,'KG');
  assert.equal(ws.getCell('R5').value,'Kitchen cutting wastage.');assert.match(ws.getCell('N5').note,/unit-conflict/);assert.equal(ws.getCell('L6').value,20.8);assert.equal(ws.getCell('M6').value,20.8);
});
