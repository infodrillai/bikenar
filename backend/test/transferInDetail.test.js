const test=require('node:test');const assert=require('node:assert/strict');
const {getTransferInDetail,generateTransferInExcel}=require('../transferInDetailService');
test('incoming transfers filter receiving outlet and optional source',async()=>{const queries=[];const pool={request(){return {input(){return this;},async query(q){queries.push(q);return {recordset:q.includes('StockTransferHeader')?[{rowId:1,date:'2026-10-02',product:'Rasgulla Pcs',group:'Bakery_1',unit:'Pcs',quantity:500,purchaseRate:14,amount:7000,fromLocation:'S K Puri',toLocation:'Bailey Road',voucherPrefix:'Skp',voucherYear:26,voucherSequence:146}]:[{LocationName:'Bailey Road'}]};}};}};const r=await getTransferInDetail(pool,'15','2026-10-21','asOf','all','','20');assert.match(queries[0],/h.ToLocationID=@locationId/);assert.match(queries[0],/h.FromLocationID=@toLocationId/);assert.equal(r.rows[0].group,'Bakery_1');assert.equal(r.rows[0].finalQty,500);assert.equal(r.totals.amount,7000);const wb=await generateTransferInExcel(r);const ws=wb.worksheets[0];assert.equal(ws.name,'Transfer In Detail');assert.match(ws.getCell('A1').value,/TRANSFER IN/);assert.match(ws.getCell('A2').value,/Receiving outlet/);assert.equal(ws.getCell('F5').value,'S K Puri');assert.equal(ws.getCell('G5').value,'Bailey Road');assert.equal(ws.getCell('L5').value,7000);});

test('multiple receiving outlets and sources use separate bound SQL parameters', async () => {
  const requests = [];
  const pool = {
    request() {
      const inputs = {};
      return {
        input(name, type, value) { inputs[name] = value; return this; },
        async query(sql) {
          requests.push({ inputs, sql });
          return { recordset: sql.includes('LocationMaster WHERE') ?
            [{ LocationName: 'Bailey Road' }, { LocationName: 'Anisabad' }] : [] };
        },
      };
    },
  };
  const report = await getTransferInDetail(pool, '15,17,15', '2026-10-21', 'day', 'all', '', '19,20');
  assert.match(requests[0].sql, /h\.ToLocationID IN \(@locationId0, @locationId1\)/);
  assert.match(requests[0].sql, /h\.FromLocationID IN \(@toLocationId0, @toLocationId1\)/);
  assert.deepEqual(Object.values(requests[0].inputs).slice(2), [15, 17, 19, 20]);
  assert.equal(report.locationId, '15,17');
  assert.equal(report.locationName, 'Bailey Road, Anisabad');
});
