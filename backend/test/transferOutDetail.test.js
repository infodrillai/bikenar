const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildTransferOutDetail,generateTransferOutExcel}=require('../transferOutDetailService');
const source=(overrides={})=>({rowId:1,productId:'p1',date:'2026-10-04',group:'Raw Material',subGroup:'Dairy',product:'Fresh Paneer Kg',fromLocation:'Bailey Road',toLocation:'Saguna More',
  voucherPrefix:'Rkp',voucherYear:'26',voucherSequence:219,unit:'Kgs',quantity:4,purchaseRate:432,amount:1728,lineRemarks:'',narration:'Transfer to outlet',...overrides});
test('preserves source/destination, month, voucher and recorded purchase values',()=>{
  const r=buildTransferOutDetail([source()]);const row=r.rows[0];
  assert.equal(row.month,'Oct-2026');assert.equal(row.fromLocation,'Bailey Road');assert.equal(row.toLocation,'Saguna More');assert.equal(row.voucherNumber,'Rkp/26/219');
  assert.equal(row.quantity,4);assert.equal(row.purchaseRate,432);assert.equal(row.amount,1728);assert.equal(row.finalQty,4);assert.equal(row.finalUnit,'KG');assert.equal(r.totals.amount,1728);
});
test('converts variants but keeps transfer lines and monetary amounts unchanged',()=>{
  const r=buildTransferOutDetail([source({product:'Soan Papdi Pack 500 Gm',unit:'Pac',quantity:33,purchaseRate:210,amount:6930}),source({rowId:2,toLocation:'Kankarbagh',amount:1700})]);
  assert.equal(r.totalEntries,2);assert.equal(r.rows[0].productName,'Soan Papdi Kg');assert.equal(r.rows[0].conversionQty,0.5);assert.equal(r.rows[0].finalQty,16.5);assert.equal(r.rows[0].amount,6930);assert.equal(r.rows[1].amount,1700);
});
test('searches both locations, vouchers and mapped names, preserves unknown quantities',()=>{
  const entries=[source(),source({rowId:2,product:'Unknown Transfer Item',unit:'Pcs',quantity:2,toLocation:'Kankarbagh'})];
  assert.equal(buildTransferOutDetail(entries,'all','Saguna').totalEntries,1);assert.equal(buildTransferOutDetail(entries,'all','Bailey').totalEntries,2);
  assert.equal(buildTransferOutDetail(entries,'all','Rkp/26/219').totalEntries,2);assert.equal(buildTransferOutDetail(entries,'Sweet').totalEntries,0);
  const r=buildTransferOutDetail(entries);assert.equal(r.rows[1].mappingStatus,'unmapped');assert.equal(r.rows[1].finalQty,2);assert.equal(r.rows[1].finalUnit,'NOS');
});
test('Excel has the requested month/source/destination layout and correct totals',async()=>{
  const report={...buildTransferOutDetail([source()]),locationName:'Bailey Road',startDate:'2026-10-01',endDate:'2026-10-21'};
  const wb=await generateTransferOutExcel(report);const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const ws=copy.worksheets[0];
  assert.equal(ws.columnCount,16);assert.equal(ws.getCell('A5').value,'Oct-2026');assert.equal(ws.getCell('F5').value,'Bailey Road');assert.equal(ws.getCell('G5').value,'Saguna More');assert.equal(ws.getCell('H5').value,'Rkp/26/219');
  assert.equal(ws.getCell('L5').value,1728);assert.equal(ws.getCell('N5').value,1);assert.equal(ws.getCell('O5').value,4);assert.equal(ws.getCell('P5').value,'KG');assert.equal(ws.getCell('L6').value,1728);
});
