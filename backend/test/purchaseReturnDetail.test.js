const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildPurchaseReturnDetail,generatePurchaseReturnExcel}=require('../purchaseReturnDetailService');
const source=(overrides={})=>({rowId:1,productId:'p1',date:'2026-10-12',locationName:'Bailey Road',group:'Sweet',subGroup:'Ghee',product:'Soan Papdi Pack 500 Gm',
  voucherPrefix:'Rkp',voucherYear:'26',voucherSequence:223,supplier:'Retail Store Balupar',unit:'Pac',quantity:33,purchaseRate:210,amount:6930,
  lineRemarks:'Rate issue',narration:'Return to factory',headerDeleted:false,detailDeleted:false,...overrides});
test('converts return variants while preserving supplier, source amounts and voucher lines',()=>{
  const r=buildPurchaseReturnDetail([source(),source({rowId:2,product:'Soan Papdi Pack 1Kg',quantity:14,purchaseRate:413,amount:5782})]);
  assert.equal(r.totalEntries,2);assert.equal(r.rows[0].voucherNumber,'Rkp/26/223');assert.equal(r.rows[0].supplier,'Retail Store Balupar');
  assert.equal(r.rows[0].productName,'Soan Papdi Kg');assert.equal(r.rows[0].conversionQty,0.5);assert.equal(r.rows[0].finalQty,16.5);assert.equal(r.rows[0].finalUnit,'KG');
  assert.equal(r.rows[0].amount,6930);assert.equal(r.rows[0].purchaseRate,210);assert.equal(r.rows[1].finalQty,14);assert.equal(r.totals.amount,12712);
  assert.equal(r.totals.finalQtyByUnit.KG,30.5);
});
test('excludes deleted returns and searches original/mapped names, suppliers and vouchers',()=>{
  const entries=[source(),source({rowId:2,headerDeleted:true}),source({rowId:3,detailDeleted:true})];
  assert.equal(buildPurchaseReturnDetail(entries).totalEntries,1);
  assert.equal(buildPurchaseReturnDetail(entries,'all','Balupar').totalEntries,1);
  assert.equal(buildPurchaseReturnDetail(entries,'all','Soan Papdi Kg').totalEntries,1);
  assert.equal(buildPurchaseReturnDetail(entries,'all','Rkp/26/223').totalEntries,1);
  assert.equal(buildPurchaseReturnDetail(entries,'Bakery').totalEntries,0);
});
test('unknown products retain units and quantities, remarks use detail then narration',()=>{
  const r=buildPurchaseReturnDetail([source({product:'Unknown Return Item',unit:'Pcs',quantity:3,lineRemarks:' ',amount:123.45})]);
  assert.equal(r.rows[0].finalQty,3);assert.equal(r.rows[0].finalUnit,'NOS');assert.equal(r.rows[0].mappingStatus,'unmapped');
  assert.equal(r.rows[0].remarks,'Return to factory');assert.equal(r.rows[0].amount,123.45);assert.equal(r.unresolvedEntries,1);
});
test('Excel places supplier, rate, amount, converted quantity and totals correctly',async()=>{
  const r={...buildPurchaseReturnDetail([source()]),locationName:'Bailey Road',startDate:'2026-10-01',endDate:'2026-10-15'};
  const wb=await generatePurchaseReturnExcel(r);const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const ws=copy.worksheets[0];
  assert.equal(ws.columnCount,17);assert.equal(ws.getCell('G5').value,'Rkp/26/223');assert.equal(ws.getCell('H5').value,'Retail Store Balupar');
  assert.equal(ws.getCell('K5').value,210);assert.equal(ws.getCell('L5').value,6930);assert.equal(ws.getCell('N5').value,0.5);assert.equal(ws.getCell('O5').value,16.5);
  assert.equal(ws.getCell('P5').value,'KG');assert.equal(ws.getCell('Q5').value,'Rate issue');assert.equal(ws.getCell('L6').value,6930);
});
