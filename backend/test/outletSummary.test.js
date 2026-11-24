const test=require('node:test');const assert=require('node:assert/strict');const {buildOutletSummary,generateOutletSummaryExcel}=require('../outletSummaryService');
test('outlet daily and monthly totals use recorded costs and weighted percentages',()=>{const r=buildOutletSummary([{date:'2026-10-01',locationId:15,metric:'sale',amount:100},{date:'2026-10-18',locationId:15,metric:'sale',amount:300},{date:'2026-10-18',locationId:15,metric:'wastage',amount:1},{date:'2026-10-18',locationId:15,metric:'prr',amount:3},{date:'2026-10-18',locationId:20,metric:'sale',amount:100},{date:'2026-10-19',locationId:15,metric:'prr',amount:999}],'2026-10-18');assert.equal(r.rows[2].dailySale,300);assert.equal(r.rows[2].sale,400);assert.equal(r.rows[2].lossPct,1);assert.equal(r.dailyLossAmount,4);assert.equal(r.monthlyLossAmount,4);assert.equal(r.monthlyLossPct,0.8);assert.equal(r.rows[0].lossPct,null);assert.equal(r.total.sale,500);});
test('outlet summary Excel matches percentage and target positions',async()=>{const r={...buildOutletSummary([{date:'2026-10-18',locationId:15,metric:'sale',amount:100},{date:'2026-10-18',locationId:15,metric:'prr',amount:1}],'2026-10-18'),date:'2026-10-18'};const wb=await generateOutletSummaryExcel(r);const ws=wb.worksheets[0];assert.equal(ws.columnCount,10);assert.equal(ws.getCell('E7').value,100);assert.equal(ws.getCell('J7').value,1);assert.equal(ws.getCell('C12').value,1);assert.equal(ws.getCell('G13').value,1);assert.equal(ws.getCell('J14').value,0.5);});

test('restricted outlet summary totals and Excel include only allowed outlets', async () => {
  const date = '2026-10-18';
  const events = [
    { date, locationId: 15, metric: 'sale', amount: 100 },
    { date, locationId: 17, metric: 'sale', amount: 900 },
  ];
  const report = { date, ...buildOutletSummary(events, date, [15]) };
  assert.deepEqual(report.rows.map(row => row.id), [15]);
  assert.equal(report.total.sale, 100);
  const workbook = await generateOutletSummaryExcel(report);
  assert.equal(workbook.worksheets[0].getCell('A5').value, 'Bailey Road');
  assert.equal(workbook.worksheets[0].getCell('A6').value, 'Total');
});
