const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildProductComparison, generateProductComparisonExcel } = require('../productSalesComparisonService');
const { comparisonOptions } = require('../dailySalesComparisonService');
const options = comparisonOptions('2026-10-31');
const products = [
  { ProductID:'base',ProductName:'Honey Bliss Kg',Group:'Bakery',SubGroup:'Baked Sweets',Unit:'KG' },
  { ProductID:'pack',ProductName:'Honey Bliss 250G',Group:'Bakery',SubGroup:'Baked Sweets',Unit:'NOS' },
  { ProductID:'unknown',ProductName:'Honey Bliss',Group:'Bakery',SubGroup:'Baked Sweets',Unit:'NOS' },
  { ProductID:'zero',ProductName:'Roasted Gujiya 350G',Group:'Bakery',SubGroup:'Baked Sweets',Unit:'NOS' }
];
const sales = [
  { ProductID:'base',date:'2026-10-02',channel:'alaCarte',quantity:2 },
  { ProductID:'pack',date:'2026-10-02',channel:'zomato',quantity:4 },
  { ProductID:'base',date:'2025-10-02',channel:'swiggy',quantity:5 },
  { ProductID:'unknown',date:'2026-10-02',channel:'zomato',quantity:7 }
];
test('consolidates converted quantities in monthly and daily blocks, keeps unknown packs and zero products', () => {
  const r=buildProductComparison(products,sales,options);
  assert.equal(r.totalItems,3);
  const honey=r.rows.find(row=>row.productName==='Honey Bliss Kg');
  assert.deepEqual(honey.buckets.current,[3,2,0,1]);
  assert.deepEqual(honey.buckets.previous,[5,0,5,0]);
  assert.deepEqual(honey.buckets.difference,[-2,2,-5,1]);
  assert.deepEqual(honey.buckets['2026-10-02'],[3,2,0,1]);
  assert.equal(honey.unit,'KG');
  assert.equal(r.rows.find(row=>row.productName==='Honey Bliss').mappingStatus,'unmapped');
  assert.deepEqual(r.rows.find(row=>row.productName==='Roasted Gujiya 350G').buckets.current,[0,0,0,0]);
  assert.equal(r.columnGroups.length,65);
  assert.equal(r.columnGroups[3].key,'2026-10-31');
  assert.equal(r.columnGroups[4].key,'2025-10-31');
  assert.ok(!r.columnGroups.some(g=>g.key.includes('-11-')));
});
test('separate view preserves original quantities and searches include all mapped variants', () => {
  const separate=buildProductComparison(products,sales,options,'separate');
  assert.equal(separate.totalItems,4);
  assert.deepEqual(separate.rows.find(row=>row.productId==='pack').buckets.current,[4,0,0,4]);
  const searched=buildProductComparison(products,sales,options,'consolidated','Bakery','250G');
  assert.equal(searched.totalItems,1);
  assert.equal(searched.rows[0].buckets.current[0],3);
  assert.equal(buildProductComparison(products,sales,options,'consolidated','Sweet').totalItems,0);
  assert.throws(()=>buildProductComparison(products,sales,options,'invalid'),/Invalid/);
});
test('cutoff excludes later sales and leap-year columns do not invent dates', () => {
  const matched=comparisonOptions('2026-10-01',null,'matched');
  assert.deepEqual(buildProductComparison(products,sales,matched).rows[0].buckets.current,[0,0,0,0]);
  const leap=buildProductComparison([],[],comparisonOptions('2024-02-29'));
  assert.equal(leap.columnGroups.length,60);
  assert.ok(leap.columnGroups.some(g=>g.key==='2024-02-29'));
  assert.ok(!leap.columnGroups.some(g=>g.key==='2023-02-29'));
});
test('Excel exports every product and all 264 columns with merged period headers and correct quantity conversion', async()=>{
  const report={...buildProductComparison(products,sales,options,'consolidated','Bakery','250G'),locationName:'Test'};
  const wb=await generateProductComparisonExcel(report);
  const ExcelJS=require('exceljs');const copy=new ExcelJS.Workbook();await copy.xlsx.load(await wb.xlsx.writeBuffer());const sheet=copy.worksheets[0];
  assert.equal(sheet.columnCount,264);
  assert.equal(sheet.getCell('E3').value,'Difference');
  assert.equal(sheet.getCell('I3').value,'Oct 2026');
  assert.equal(sheet.getCell('M3').value,'Oct 2025');
  assert.equal(sheet.getCell('I5').value,3);
  assert.equal(sheet.getCell('E5').value,-2);
  assert.equal(sheet.getCell('D5').value,'KG');
  assert.equal(sheet.views[0].xSplit,4);
});
