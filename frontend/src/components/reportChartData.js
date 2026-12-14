import { format } from './chartFormat.js';

const chart = (title, unit, labels, rows, type = 'bar') => ({ title, unit, labels, rows, type });
const point = (label, ...values) => ({ label, values });
const money = 'INR';
const periodLabels = ['Current', 'Previous'];
const signedComparison = (title, unit, label, rows, note) =>
  ({ ...chart(title, unit, [label], rows, 'diverging'), note });

function byUnit(rows, unit, build) {
  return [...new Set(rows.map(unit).filter(Boolean))].sort().map(value => build(rows.filter(row => unit(row) === value), value));
}

function top(rows, value) {
  return [...rows].filter(row => Number.isFinite(value(row)))
    .sort((a, b) => Math.abs(value(b)) - Math.abs(value(a))).slice(0, 10);
}

function daily(rows, key) {
  const sums = new Map();
  for (const row of rows) {
    if (row.date && Number.isFinite(row[key])) sums.set(row.date, (sums.get(row.date) ?? 0) + row[key]);
  }
  if (!sums.size) return [];
  const dates = [...sums.keys()].sort();
  const end = Date.parse(dates.at(-1));
  const result = [];
  for (let day = Date.parse(dates[0]); day <= end; day += 86400000) {
    const date = new Date(day).toISOString().slice(0, 10);
    result.push(point(date, sums.get(date) ?? null));
  }
  return result;
}

function ranked(title, unit, series, rows, category, metric) {
  const totals = new Map();
  for (const row of rows) {
    const label = row[category]?.trim() || 'Unspecified';
    const value = row[metric];
    if (Number.isFinite(value)) totals.set(label, (totals.get(label) ?? 0) + value);
  }
  const points = [...totals].filter(([, value]) => value !== 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 10)
    .map(([label, value]) => point(label, value));
  return { ...chart(title, unit, [series], points), note: 'Up to 10 groups, ranked by absolute value.' };
}

const ledgerCharts = {
  'sales-challan': ['Challan value by outlet', 'locationName', 'amount', 'Recorded challan value'],
  'sales-return': ['Sales returns by product group', 'group', 'amount', 'Recorded return value'],
  'purchase-detail': ['Purchase spend by supplier', 'supplier', 'finalAmount', 'Net purchase amount'],
  'purchase-return': ['Purchase returns by supplier', 'supplier', 'amount', 'Recorded return value'],
  'opening-stock': ['Opening stock value by product group', 'group', 'amount', 'Recorded opening stock cost'],
  'production-detail': ['Production cost by product group', 'group', 'purchaseAmount', 'Recorded production cost'],
  'consumption-detail': ['Consumption cost by product group', 'group', 'purchaseAmount', 'Recorded consumption cost'],
  'wastage-detail': ['Wastage cost by reason', 'remarks', 'purchaseAmount', 'Recorded wastage cost'],
  'transfer-in': ['Incoming transfer cost by source', 'fromLocation', 'amount', 'Recorded transfer cost'],
  'transfer-out': ['Outgoing transfer cost by destination', 'toLocation', 'amount', 'Recorded transfer cost'],
};

function ledgerReportCharts(id, rows) {
  const [title, category, metric, series] = ledgerCharts[id];
  const charts = [ranked(title, money, series, rows, category, metric)];
  if (id !== 'opening-stock') charts.push(chart(`${series} by date`, money, [series], daily(rows, metric), 'line'));
  else charts.push(ranked('Opening stock value by outlet', money, series, rows, 'locationName', metric));
  return charts;
}

function detailLedgerCharts(id, rows) {
  if (!rows.length) return [];
  const amountKey = id === 'purchase-detail' ? 'finalAmount' : id === 'opening-stock' ? 'amount' : 'purchaseAmount';
  const costLabel = id === 'purchase-detail' ? 'Net purchase amount' : id === 'opening-stock' ? 'Opening stock value' : 'Consumption cost';
  const sumBy = (field, metric = amountKey) => {
    const values = new Map();
    for (const row of rows) {
      const label = row[field] || 'Unspecified';
      values.set(label, (values.get(label) || 0) + (Number(row[metric]) || 0));
    }
    return [...values].map(([label, value]) => ({label,value})).sort((a,b)=>b.value-a.value);
  };
  const points = values => values.map(item => point(item.label,item.value));
  const title = id === 'purchase-detail' ? 'Purchase' : id === 'opening-stock' ? 'Opening stock' : 'Consumption';
  const charts = [
    {...chart(`${title} amount by product group`,money,[costLabel],points(sumBy('group')))},
    {...chart(`${title} amount by subgroup`,money,[costLabel],points(sumBy('subGroup')))},
    {...chart(`Top ${title.toLowerCase()} products by value`,money,[costLabel],points(sumBy('product').slice(0,15)))},
    {...chart(`${title} value contribution by group`,money,[costLabel],points(sumBy('group')),'donut')},
  ];
  if (id === 'purchase-detail') {
    charts.unshift({...chart('Purchase amount by supplier',money,['Net purchase amount'],points(sumBy('supplier')))});
    for (const unit of [...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort()) {
      const quantities=new Map();
      for(const row of rows.filter(item=>item.finalUnit===unit)) quantities.set(row.product||'Unspecified',(quantities.get(row.product||'Unspecified')||0)+(Number(row.finalQty)||0));
      charts.push({...chart(`Purchased quantity by product · ${unit}`,unit,[unit],points([...quantities].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,15)))});
    }
    for(const unit of [...new Set(rows.map(row=>row.unit).filter(Boolean))].sort()){
      const rates=new Map();for(const row of rows.filter(item=>item.unit===unit)){const key=row.product||'Unspecified';rates.set(key,Math.max(rates.get(key)??-Infinity,Number(row.purchaseRate)||0));}
      charts.push({...chart(`Highest purchase rate by product · ${unit}`,`INR / ${unit}`,['Purchase rate'],points([...rates].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,15)))});
    }
  }
  if (id === 'opening-stock') {
    for (const unit of [...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort()) {
      const quantities=new Map();
      for(const row of rows.filter(item=>item.finalUnit===unit)) quantities.set(row.product||'Unspecified',(quantities.get(row.product||'Unspecified')||0)+(Number(row.finalQty)||0));
      charts.push({...chart(`Opening quantity by product · ${unit}`,unit,[unit],points([...quantities].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,15)))});
    }
  }
  if (id === 'consumption-detail') {
    for (const unit of [...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort()) {
      const quantities=new Map();
      for(const row of rows.filter(item=>item.finalUnit===unit)) quantities.set(row.product||'Unspecified',(quantities.get(row.product||'Unspecified')||0)+(Number(row.finalQty)||0));
      charts.push({...chart(`Consumption quantity by product · ${unit}`,unit,[unit],points([...quantities].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,15)))});
    }
  }
  return charts.map(model=>({...model,animate:true}));
}

function salesChallanCharts(rows) {
  if (!rows.length) return [];
  const sumBy = (field, metric='amount') => {
    const values=new Map();for(const row of rows){const label=row[field]||'Unspecified';values.set(label,(values.get(label)||0)+(Number(row[metric])||0));}
    return [...values].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value);
  };
  const points=items=>items.map(item=>point(item.label,item.value));
  const charts=[
    {...chart('Challan amount by customer',money,['Recorded amount'],points(sumBy('customer')))},
    {...chart('Challan amount by product group',money,['Recorded amount'],points(sumBy('group')))},
    {...chart('Top products by challan amount',money,['Recorded amount'],points(sumBy('product').slice(0,15)))},
    {...chart('Daily challan amount',money,['Recorded amount'],daily(rows,'amount'),'line'),wide:true},
    {...chart('Challan value distribution by group',money,['Recorded amount'],points(sumBy('group')),'donut')},
  ];
  for(const unit of [...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort()){
    const quantities=new Map();
    for(const row of rows.filter(item=>item.finalUnit===unit)) quantities.set(row.product||'Unspecified',(quantities.get(row.product||'Unspecified')||0)+(Number(row.finalQty)||0));
    charts.push({...chart(`Final challan quantity by product · ${unit}`,unit,[unit],points([...quantities].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value).slice(0,15)))});
  }
  return charts.map(model=>({...model,animate:true}));
}

function stockVarianceCharts(rows) {
  return byUnit(rows,row=>row.unit||'NOS',(items,unit)=>{
    const rank=[...items].sort((a,b)=>Math.abs(Number(b.varianceQty)||0)-Math.abs(Number(a.varianceQty)||0)).slice(0,15);
    const sum=key=>items.reduce((total,row)=>total+(Number(row[key])||0),0);
    const movement=[['Opening',sum('openingQty')],['Purchases',sum('purchaseQty')],['Transfer in',sum('transferInQty')],['Production',sum('productionQty')],['Sales',sum('totalSale')],['Sales challan',sum('saleChallan')],['Transfer out',sum('transferOutQty')],['Returns',sum('returnQty')],['Wastage',sum('wastageQty')],['Staff',sum('staffQty')],['Consumption',sum('consumptionQty')]].map(([label,value])=>point(label,value));
    const byGroup=new Map();for(const row of items){const name=row.group||'Unspecified';byGroup.set(name,(byGroup.get(name)||0)+(Number(row.varianceQty)||0));}
    return [
      {...chart(`Opening vs closing stock · ${unit}`,unit,['Opening','Closing'],rank.map(row=>point(row.productName||row.product||'Unspecified',row.openingQty,row.closingQty))),wide:true},
      {...chart(`System vs physical stock · ${unit}`,unit,['System closing','Physical count'],rank.map(row=>point(row.productName||row.product||'Unspecified',row.closingQty,row.physicalQty))),wide:true},
      signedComparison(`Product-wise stock variance · ${unit}`,unit,'Physical minus system',rank.filter(row=>Number(row.varianceQty)!==0).map(row=>point(row.productName||row.product||'Unspecified',row.varianceQty)),'Positive values are surplus; negative values are shortage.'),
      signedComparison(`Group-wise stock variance · ${unit}`,unit,'Physical minus system',[...byGroup].map(([label,value])=>point(label,value)).sort((a,b)=>Math.abs(b.values[0])-Math.abs(a.values[0])),'Net variance within this unit; positive is surplus and negative is shortage.'),
      {...chart(`Stock movement quantities · ${unit}`,unit,['Quantity'],movement),note:'Components follow the report movement fields; different units are shown in separate charts.'},
      {...chart(`Consumption vs closing stock · ${unit}`,unit,['Total consumption','Closing stock'],rank.map(row=>point(row.productName||row.product||'Unspecified',row.totalConsumptionQty,row.closingQty))),wide:true},
    ].map(model=>({...model,animate:true}));
  });
}

function salesReturnCharts(report, options = {}) {
  const rows = report.rows ?? [];
  if (!rows.length) return [];
  const amount = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const aggregate = (key, valueKey, label = row => row[key] || 'Unspecified') => {
    const sums = new Map();
    for (const row of rows) sums.set(label(row), (sums.get(label(row)) ?? 0) + (Number(row[valueKey]) || 0));
    return [...sums].map(([name, value]) => ({ label: name, value }))
      .sort((a, b) => b.value - a.value);
  };
  const chartRows = (items, limit = 12) => items.slice(0, limit).map(item => point(item.label, item.value));
  const byDate = aggregate('date', 'amount');
  const dailyQty = (unit) => aggregate('date', 'finalQty', row => row.date)
    .map(item => ({ ...item, value: rows.filter(row => row.date === item.label && row.finalUnit === unit)
      .reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) })).filter(item => item.value);
  const units = [...new Set(rows.map(row => row.finalUnit).filter(Boolean))].sort();
  const products = aggregate('product', 'amount');
  const productQty = unit => aggregate('product', 'finalQty', row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`)
    .filter(item => item.label.endsWith(`· ${unit}`));
  const groups = aggregate('group', 'amount');
  const subgroups = aggregate('subGroup', 'amount');
  const customers = aggregate('customer', 'amount');
  const vouchers = aggregate('voucherNumber', 'amount');
  const qtyByUnit = units.map(unit => ({ label: unit, value: rows.filter(row => row.finalUnit === unit)
    .reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) }));
  const conversionRows = [...new Set(rows.map(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`))]
    .map(label => {
      const matching = rows.filter(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}` === label);
      return { label, qty: matching.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0),
        final: matching.reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0),
        factor: matching[0]?.conversionQty ?? 1 };
    }).slice(0, 10);
  const highlights = [
    byDate[0] && { tone: 'positive', label: 'Highest return date', title: byDate[0].label, detail: format(byDate[0].value, money) },
    products[0] && { tone: 'neutral', label: 'Highest return product', title: products[0].label, detail: format(products[0].value, money) },
    customers[0] && { tone: 'neutral', label: 'Highest return customer', title: customers[0].label, detail: format(customers[0].value, money) },
    vouchers[0] && { tone: 'neutral', label: 'Highest return voucher', title: vouchers[0].label, detail: format(vouchers[0].value, money) },
    groups[0] && { tone: 'neutral', label: 'Highest return group', title: groups[0].label, detail: format(groups[0].value, money) },
    ...qtyByUnit.map(item => ({ tone: 'neutral', label: `Returned quantity · ${item.label}`, title: format(item.value, item.label), detail: 'Converted quantity by final unit' })),
  ].filter(Boolean);
  return [
    { ...chart('Return amount by date', money, ['Recorded amount'], chartRows(byDate), 'line'), wide: true,
      note: `${report.startDate} to ${report.endDate} · Recorded FinalSaleAmount; total ${format(amount, money)}.` },
    ...units.map(unit => chart(`Return quantity by date · ${unit}`, unit, [unit], chartRows(dailyQty(unit)), 'column')),
    { ...chart('Return amount distribution by date', money, ['Recorded amount'], chartRows(byDate), 'donut'), showContribution: true },
    { ...chart('Daily return comparison', money, ['Recorded amount'], chartRows(byDate), 'bar'),
      note: byDate.length ? `Highest return date: ${byDate[0].label}.` : undefined },
    { ...chart('Product return amount', money, ['Recorded amount'], chartRows(products), 'bar'), showContribution: true },
    ...units.map(unit => ({ ...chart(`Product return quantity · ${unit}`, unit,
      [unit], chartRows(productQty(unit)), 'bar'), note: 'Products are grouped only within the same final unit.' })),
    { ...chart('Product return distribution', money, ['Recorded amount'], chartRows(products), 'donut'), showContribution: true },
    { ...chart('Returns by product group', money, ['Recorded amount'], chartRows(groups), 'bar'),
      onPointClick: options.onGroupSelect },
    { ...chart('Returns by sub group', money, ['Recorded amount'], chartRows(subgroups), 'bar') },
    { ...chart('Customer return amount', money, ['Recorded amount'], chartRows(customers), 'bar'), showContribution: true },
    { ...chart('Customer return distribution', money, ['Recorded amount'], chartRows(customers), 'donut'), showContribution: true },
    { ...chart('Return amount by voucher', money, ['Recorded amount'], chartRows(vouchers), 'bar') },
    { ...chart('Return quantity by final unit', 'Quantity', ['Final quantity'], chartRows(qtyByUnit), 'donut') },
    { ...chart('Original and converted quantity', 'Quantity', ['Qty', 'Final Qty'], conversionRows.map(row => ({
        ...point(row.label, row.qty, row.final), detail: `Conversion factor: ${row.factor}` })), 'bar'),
      note: 'Each product is shown with its final unit; paired values are the original and converted quantities for those lines.' },
    { ...chart('Product conversion relationship', 'Conversion factor', ['Conv Qty'], conversionRows.map(row => point(row.label, Number(row.factor) || 1)), 'bar'),
      note: 'Conversion factors come from the existing product mapping. Unmapped items retain their original quantity and unit.' },
    { type: 'insights', title: 'Return insights', unit: money, labels: [], rows: [], insights: highlights },
  ].map(model => ({ ...model, animate: true }));
}

function purchaseReturnCharts(report, options = {}) {
  const rows = report.rows ?? [];
  if (!rows.length) return [];
  const by = (field, metric = 'amount', label = row => row[field] || 'Unspecified') => {
    const values = new Map();
    for (const row of rows) values.set(label(row), (values.get(label(row)) ?? 0) + (Number(row[metric]) || 0));
    return [...values].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
  };
  const points = list => list.map(item => point(item.label, item.value));
  const dates = by('date');
  const locations = by('locationName');
  const suppliers = by('supplier');
  const products = by('product');
  const groups = by('group');
  const subgroups = by('subGroup');
  const vouchers = by('voucherNumber');
  const units = [...new Set(rows.map(row => row.finalUnit).filter(Boolean))].sort();
  const quantityByUnit = unit => by('product', 'finalQty', row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`)
    .filter(item => item.label.endsWith(`· ${unit}`));
  const dayQty = unit => by('date', 'finalQty', row => row.date).map(item => ({ ...item,
    value: rows.filter(row => row.date === item.label && row.finalUnit === unit).reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) })).filter(item => item.value);
  const remarks = by('remarks', 'amount', row => row.remarks?.trim() || 'No remark recorded');
  const qtyUnits = units.map(unit => ({ label: unit, value: rows.filter(row => row.finalUnit === unit)
    .reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) }));
  const conversion = [...new Set(rows.map(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`))].map(label => {
    const lines = rows.filter(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}` === label);
    return { label, original: lines.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0),
      final: lines.reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0), factor: Number(lines[0]?.conversionQty) || 1 };
  });
  const rates = [...new Set(rows.map(row => row.product || 'Unspecified'))].map(label => {
    const lines = rows.filter(row => (row.product || 'Unspecified') === label);
    return { label, value: lines.reduce((sum, row) => sum + (Number(row.purchaseRate) || 0), 0) / lines.length };
  }).sort((a, b) => b.value - a.value);
  const voucherProducts = vouchers.map(voucher => ({ ...voucher,
    value: new Set(rows.filter(row => row.voucherNumber === voucher.label).map(row => row.product)).size }));
  const productSeries = products.slice(0, 5);
  const crossSeries = (category, series) => {
    const categories = [...new Set(rows.map(row => row[category] || 'Unspecified'))];
    return { labels: series.map(item => item.label), rows: categories.map(name => ({
      label: name, values: series.map(item => rows.filter(row => (row[category] || 'Unspecified') === name && row.product === item.label)
        .reduce((sum, row) => sum + (Number(row.amount) || 0), 0)),
    })) };
  };
  const unresolved = rows.filter(row => row.mappingStatus !== 'mapped');
  const highlights = [
    locations[0] && { tone: 'positive', label: 'Highest return outlet', title: locations[0].label, detail: format(locations[0].value, money) },
    suppliers[0] && { tone: 'neutral', label: 'Highest return supplier', title: suppliers[0].label, detail: format(suppliers[0].value, money) },
    products[0] && { tone: 'neutral', label: 'Highest return product', title: products[0].label, detail: format(products[0].value, money) },
    groups[0] && { tone: 'neutral', label: 'Highest return group', title: groups[0].label, detail: format(groups[0].value, money) },
    dates[0] && { tone: 'neutral', label: 'Highest return date', title: dates[0].label, detail: format(dates[0].value, money) },
    vouchers[0] && { tone: 'neutral', label: 'Largest voucher', title: vouchers[0].label, detail: format(vouchers[0].value, money) },
    { tone: unresolved.length ? 'warning' : 'positive', label: 'Quantity mapping review', title: `${unresolved.length} unresolved entries`, detail: 'Unmapped/conflicting lines retain their original quantity and unit.' },
    { tone: remarks.some(item => item.label === 'No remark recorded') ? 'warning' : 'neutral', label: 'Remarks review', title: `${rows.filter(row => !row.remarks?.trim()).length} missing remarks`, detail: 'Blank remarks are kept separate; no reasons are inferred.' },
  ].filter(Boolean);
  return [
    { ...chart('Purchase return trend by date', money, ['Recorded amount'], points(dates), 'line'), wide: true,
      note: `${report.startDate} to ${report.endDate} · Amount is the recorded ItemValue.` },
    { ...chart('Daily return amount comparison', money, ['Recorded amount'], points(dates), 'column') },
    ...units.map(unit => chart(`Return quantity trend · ${unit}`, unit, [unit], points(dayQty(unit)), 'line')),
    { ...chart('Return amount distribution by date', money, ['Recorded amount'], points(dates), 'donut'), showContribution: true },
    { ...chart('Outlet return amount', money, ['Recorded amount'], points(locations), 'bar'), showContribution: true },
    { ...chart('Outlet return distribution', money, ['Recorded amount'], points(locations), 'donut'), showContribution: true },
    ...(productSeries.length ? [{ ...chart('Outlet product returns', money, productSeries.map(item => item.label),
      crossSeries('locationName', productSeries).rows, 'stacked'), note: 'Top five products compared across all locations.' }] : []),
    { ...chart('Supplier return amount', money, ['Recorded amount'], points(suppliers), 'bar'), showContribution: true, onPointClick: options.onSupplierSelect },
    { ...chart('Supplier return distribution', money, ['Recorded amount'], points(suppliers), 'donut'), showContribution: true, onPointClick: options.onSupplierSelect },
    ...(productSeries.length ? [{ ...chart('Supplier product returns', money, productSeries.map(item => item.label),
      crossSeries('supplier', productSeries).rows, 'stacked'), note: 'Top five products compared across suppliers.' }] : []),
    { ...chart('Product return amount', money, ['Recorded amount'], points(products), 'bar'), showContribution: true },
    ...units.map(unit => ({ ...chart(`Product return quantity · ${unit}`, unit, [unit], points(quantityByUnit(unit)), 'bar'),
      note: 'Final quantities are separated by final unit.' })),
    { ...chart('Returns by product group', money, ['Recorded amount'], points(groups), 'bar'), onPointClick: options.onGroupSelect },
    { ...chart('Returns by sub group', money, ['Recorded amount'], points(subgroups), 'bar') },
    { ...chart('Product return amount distribution', money, ['Recorded amount'], points(products), 'treemap') },
    { ...chart('Average recorded purchase rate by product', money, ['Average purchase rate'], points(rates), 'bar'),
      note: 'Simple average of the recorded voucher line rates for each product.' },
    { ...chart('Return amount by voucher', money, ['Recorded amount'], points(vouchers), 'bar') },
    { ...chart('Distinct products by voucher', 'Products', ['Product count'], points(voucherProducts), 'bar') },
    { ...chart('Returned quantity by final unit', 'Quantity', ['Final quantity'], points(qtyUnits), 'donut') },
    { ...chart('Original vs converted quantity', 'Quantity', ['Qty', 'Final Qty'], conversion.map(item => ({
      ...point(item.label, item.original, item.final), detail: `Conv Qty: ${item.factor}` })), 'bar'),
      note: 'Paired quantities are shown per product and final unit; incompatible units are kept separate.' },
    { ...chart('Conversion factor by product', 'Conversion factor', ['Conv Qty'], conversion.map(item => point(item.label, item.factor)), 'bar'),
      note: 'Conversion factors come from product mapping; factors other than 1 are visible in the chart.' },
    { ...chart('Unmapped/conflicting quantity lines', 'Quantity', ['Original quantity'], points(unresolved.map(row => ({
      label: `${row.product} · ${row.unit}`, value: Number(row.quantity) || 0 }))), 'bar'),
      note: 'These lines are flagged separately; original quantity is shown because conversion is unresolved.' },
    { ...chart('Return remarks', money, ['Recorded amount'], points(remarks), 'bar') },
    { ...chart('Remarks by product', money, ['Recorded amount'], rows.map(row => point(`${row.product} · ${row.remarks?.trim() || 'No remark recorded'}`, Number(row.amount) || 0)), 'bar') },
    { type: 'insights', title: 'Purchase return insights', unit: money, labels: [], rows: [], insights: highlights },
  ].map(model => ({ ...model, animate: true }));
}

function productionDetailCharts(report, options = {}) {
  const rows = report.rows ?? [];
  if (!rows.length) return [];
  const sumBy = (field, metric, label = row => row[field] || 'Unspecified') => {
    const sums = new Map();
    for (const row of rows) sums.set(label(row), (sums.get(label(row)) ?? 0) + (Number(row[metric]) || 0));
    return [...sums].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
  };
  const points = values => values.map(item => point(item.label, item.value));
  const outlets = sumBy('locationName', 'purchaseAmount');
  const groups = sumBy('group', 'purchaseAmount');
  const subgroups = sumBy('subGroup', 'purchaseAmount');
  const products = sumBy('product', 'purchaseAmount');
  const vouchers = sumBy('voucherNumber', 'purchaseAmount');
  const units = [...new Set(rows.map(row => row.finalUnit).filter(Boolean))].sort();
  const quantityByOutlet = unit => sumBy('locationName', 'finalQty', row => row.locationName || 'Unspecified')
    .map(item => ({ ...item, value: rows.filter(row => row.locationName === item.label && row.finalUnit === unit)
      .reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) }));
  const productQuantity = unit => sumBy('product', 'finalQty', row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`)
    .filter(item => item.label.endsWith(`· ${unit}`));
  const quantityByUnit = units.map(unit => ({ label: unit, value: rows.filter(row => row.finalUnit === unit)
    .reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) }));
  const voucherProducts = vouchers.map(voucher => ({ label: voucher.label,
    value: new Set(rows.filter(row => row.voucherNumber === voucher.label).map(row => row.product)).size }));
  const unresolved = rows.filter(row => row.mappingStatus !== 'mapped');
  const top = options.topN === 'all' ? products : products.slice(0, Number(options.topN) || 10);
  const selectedUnits = options.unit && options.unit !== 'all' && units.includes(options.unit) ? [options.unit] : units;
  const conversion = [...new Set(rows.map(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}`))].map(label => {
    const matching = rows.filter(row => `${row.product || 'Unspecified'} · ${row.finalUnit || 'Unknown unit'}` === label);
    return { label, factor: Number(matching[0]?.conversionQty) || 1,
      original: matching.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0),
      final: matching.reduce((sum, row) => sum + (Number(row.finalQty) || 0), 0) };
  });
  const highlights = [
    outlets[0] && { tone: 'positive', label: 'Highest production cost outlet', title: outlets[0].label, detail: format(outlets[0].value, money) },
    ...units.map(value => { const ranked = quantityByOutlet(value).sort((a, b) => b.value - a.value); return ranked[0] && {
      tone: 'neutral', label: `Highest production quantity outlet · ${value}`, title: ranked[0].label, detail: format(ranked[0].value, value) }; }),
    products[0] && { tone: 'neutral', label: 'Highest production cost product', title: products[0].label, detail: format(products[0].value, money) },
    groups[0] && { tone: 'neutral', label: 'Highest production group', title: groups[0].label, detail: format(groups[0].value, money) },
    subgroups[0] && { tone: 'neutral', label: 'Highest production subgroup', title: subgroups[0].label, detail: format(subgroups[0].value, money) },
    vouchers[0] && { tone: 'neutral', label: 'Largest production voucher', title: vouchers[0].label, detail: format(vouchers[0].value, money) },
    { tone: unresolved.length ? 'warning' : 'positive', label: 'Conversion review', title: `${unresolved.length} unresolved entries`, detail: 'Original quantities and units are retained for unmapped/conflicting lines.' },
  ].filter(Boolean);
  const productNames = top.map(item => item.label);
  const categoriesByOutlet = (field, values) => {
    const names = [...new Set(rows.map(row => row[field] || 'Unspecified'))];
    return { labels: values.map(item => item.label), rows: names.map(name => ({ label: name,
      values: values.map(item => rows.filter(row => (row[field] || 'Unspecified') === name && row.product === item.label)
        .reduce((sum, row) => sum + (Number(row.purchaseAmount) || 0), 0)) })) };
  };
  return [
    { ...chart('Outlet production cost', money, ['Recorded PRate Amount'], points(outlets), 'bar'), showContribution: true,
      onPointClick: options.onOutletSelect, note: 'Sorted highest to lowest using recorded PRate Amount.' },
    ...units.map(value => chart(`Outlet production quantity · ${value}`, value, [value], points(quantityByOutlet(value)), 'bar')),
    { ...chart('Production cost distribution by outlet', money, ['Recorded PRate Amount'], points(outlets), 'donut'), showContribution: true,
      onPointClick: options.onOutletSelect },
    { ...chart('Production cost by product', money, ['Recorded PRate Amount'], points(top), 'bar'), showContribution: true,
      note: options.topN === 'all' ? 'All products, ranked by recorded cost.' : `Top ${options.topN || 10} products by recorded cost.` },
    ...selectedUnits.map(value => ({ ...chart(`Production quantity by product · ${value}`, value, [value], points(productQuantity(value)), 'bar'),
      note: 'Quantities are separated by final unit.' })),
    { ...chart('Production cost by group', money, ['Recorded PRate Amount'], points(groups), 'bar'), onPointClick: options.onGroupSelect },
    { ...chart('Production cost by subgroup', money, ['Recorded PRate Amount'], points(subgroups), 'bar') },
    { ...chart('Product cost distribution by outlet', money, productNames, categoriesByOutlet('locationName', top).rows, 'stacked'),
      note: 'Top products compared across locations using recorded PRate Amount.' },
    { ...chart('Production cost by voucher', money, ['Recorded PRate Amount'], points(vouchers), 'bar'), onPointClick: options.onVoucherSelect },
    { ...chart('Distinct products by voucher', 'Products', ['Product count'], points(voucherProducts), 'bar'), onPointClick: options.onVoucherSelect },
    { ...chart('Production quantity by final unit', 'Quantity', ['Final Qty'], points(quantityByUnit), 'donut') },
    { ...chart('Original vs converted quantity', 'Quantity', ['Qty', 'Final Qty'], conversion.map(item => ({
      ...point(item.label, item.original, item.final), detail: `Conv Qty: ${item.factor}` })), 'bar'),
      note: 'Paired quantities are grouped by product and final unit; KG and NOS are not combined.' },
    { ...chart('Conversion factor by product', 'Conversion factor', ['Conv Qty'], conversion.map(item => point(item.label, item.factor)), 'bar'),
      note: 'Conversion factors come from the existing product mapping.' },
    { ...chart('Unmapped/conflicting production lines', 'Quantity', ['Original quantity'], points(unresolved.map(row => ({
      label: `${row.product} · ${row.locationName} · ${row.voucherNumber}`, value: Number(row.quantity) || 0 }))), 'bar'),
      note: 'Unresolved lines are flagged and shown with their original quantity.' },
    { type: 'insights', title: 'Production insights', unit: money, labels: [], rows: [], insights: highlights },
  ].map(model => ({ ...model, animate: true }));
}

function wastageDetailCharts(report, options = {}) {
  const rows = report.rows ?? [];
  if (!rows.length) return [];
  const aggregate = (field, metric = 'purchaseAmount', label = row => row[field] || 'Unspecified') => {
    const sums = new Map();
    for (const row of rows) sums.set(label(row), (sums.get(label(row)) ?? 0) + (Number(row[metric]) || 0));
    return [...sums].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
  };
  const countBy = field => {
    const counts = new Map();
    for (const row of rows) { const key = row[field]?.trim() || 'No remark recorded'; counts.set(key, (counts.get(key) ?? 0) + 1); }
    return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  const points = values => values.map(item => point(item.label, item.value));
  const outlets = aggregate('locationName');
  const groups = aggregate('group');
  const subgroups = aggregate('subGroup');
  const unit = options.unit && options.unit !== 'all' ? options.unit : null;
  const unitRows = unit ? rows.filter(row => row.finalUnit === unit) : rows;
  const metric = options.metric === 'quantity' ? 'finalQty' : 'purchaseAmount';
  const quantityRanked = (field, label = row => row[field] || 'Unspecified') => {
    const sums = new Map();
    for (const row of unitRows) sums.set(label(row), (sums.get(label(row)) ?? 0) + (Number(row[metric]) || 0));
    return [...sums].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value);
  };
  const quantityRankedByUnit = value => {
    const sums=new Map();
    for(const row of rows.filter(item=>item.finalUnit===value)) sums.set(row.product||'Unspecified',(sums.get(row.product||'Unspecified')||0)+(Number(row.finalQty)||0));
    return [...sums].map(([label,total])=>({label,value:total})).sort((a,b)=>b.value-a.value);
  };
  const products = quantityRanked('product').slice(0, 10);
  const units = [...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort();
  const productEntryCount=name=>rows.filter(row=>row.product===name).length;
  const productCharts = options.metric === 'quantity'
    ? (unit?[unit]:units).map(value=>({ ...chart(`Top 10 wastage products · ${value}`,value,[value],quantityRankedByUnit(value).slice(0,10).map(item=>({...point(item.label,item.value),detail:`${productEntryCount(item.label)} entries`})),'bar'),
      note:'Ranks products by converted final quantity within this unit.',onPointClick:options.onProductSelect }))
    : [{ ...chart('Top 10 wastage products by purchase amount',money,['Recorded PRate Amount'],products.map(item=>({...point(item.label,item.value),detail:`${productEntryCount(item.label)} entries`})),'bar'),
      note:'Top ten ranked by recorded purchase amount.',onPointClick:options.onProductSelect }];
  const productCounts = new Map();
  for (const row of rows) productCounts.set(row.product || 'Unspecified', (productCounts.get(row.product || 'Unspecified') ?? 0) + 1);
  const vouchers = aggregate('voucherNumber');
  const remarks = countBy('remarks');
  const unresolved = rows.filter(row => row.mappingStatus !== 'mapped');
  const outletComparison = [...new Set(rows.map(row => row.locationName || 'Unspecified'))].map(outlet => ({
    label: outlet, values: ['purchaseAmount', 'saleAmount'].map(metricName => rows.filter(row => (row.locationName || 'Unspecified') === outlet)
      .reduce((sum, row) => sum + (Number(row[metricName]) || 0), 0)),
  }));
  const groupPoints=groups.map(item=>({...point(item.label,item.value),detail:`${rows.filter(row=>row.group===item.label).length} entries`}));
  return [
    { ...chart('Wastage cost by outlet', money, ['Recorded PRate Amount'], points(outlets), 'bar'), showContribution: true, onPointClick: options.onOutletSelect },
    { ...chart('Wastage by product group', money, ['Recorded PRate Amount'], groupPoints, 'donut'), showContribution: true, onPointClick: options.onGroupSelect,
      note: 'Each tooltip includes the filtered entry count.' },
    ...productCharts,
    { ...chart('Recorded purchase and sale values by outlet', money, ['PRate Amount', 'SRate Amount'], outletComparison, 'bar'),
      note: 'Recorded purchase and sale values are compared as separate source fields; their difference is not classified.' },
    { ...chart('Wastage by subgroup', money, ['Recorded PRate Amount'], points(subgroups), 'bar') },
    { ...chart('Recorded wastage remarks', 'Entries', ['Entry count'], points(remarks), 'bar') },
    { ...chart('Wastage amount by voucher', money, ['Recorded PRate Amount'], points(vouchers), 'bar'), onPointClick: options.onVoucherSelect },
    { ...chart('Product entry counts', 'Entries', ['Entry count'], points([...productCounts].map(([label, value]) => ({ label, value })).sort((a,b)=>b.value-a.value).slice(0,10)), 'bar') },
    { ...chart('Unmapped/conflicting lines', 'Quantity', ['Original quantity'], points(unresolved.map(row => ({
      label: `${row.product} · ${row.locationName} · ${row.voucherNumber}`, value: Number(row.quantity) || 0 }))), 'bar'),
      note: 'Unresolved lines retain their original quantities and units.' },
  ].map(model => ({ ...model, animate: true }));
}

function factoryRecycleCharts(report, options = {}) {
  const rows = report.rows ?? [];
  const activeRows = rows.filter(row => (options.group === 'all' || !options.group || row.group === options.group) &&
    (options.destination === 'all' || !options.destination || row.toWarehouse === options.destination));
  if (!activeRows.length) return [];
  const aggregate = (items, label, metric) => {
    const sums = new Map();
    for (const row of items) sums.set(label(row), (sums.get(label(row)) ?? 0) + (Number(row[metric]) || 0));
    return [...sums].map(([name, value]) => ({ label: name, value })).sort((a,b)=>b.value-a.value);
  };
  const points = items => items.map(item => point(item.label, item.value));
  const destinations = aggregate(activeRows, row => row.toWarehouse || 'Unspecified', 'purchaseAmount');
  const groups = aggregate(activeRows.filter(row => row.toWarehouse === 'Wastage'), row => row.group || 'Unspecified', 'purchaseAmount');
  const recycleProducts = aggregate(activeRows.filter(row => row.toWarehouse === 'Recycle'), row => row.product || 'Unspecified', 'purchaseAmount');
  const sourceWarehouses = [...new Set(activeRows.map(row => row.fromWarehouse || 'Unspecified'))];
  const movement = sourceWarehouses.map(name => ({ label: name, values: ['Recycle','Wastage'].map(dest => activeRows.filter(row =>
    (row.fromWarehouse || 'Unspecified') === name && row.toWarehouse === dest).reduce((sum,row)=>sum+(Number(row.purchaseAmount)||0),0)) }));
  const qtyUnits = [...new Set(activeRows.map(row => row.unit).filter(Boolean))].sort();
  const destinationPoints = destinations.map(item => {
    const destinationRows=activeRows.filter(row=>(row.toWarehouse||'Unspecified')===item.label);
    const quantityNote=qtyUnits.map(unit=>`${unit}: ${format(destinationRows.filter(row=>row.unit===unit).reduce((sum,row)=>sum+(Number(row.quantity)||0),0),unit)}`).join(' · ');
    return {...point(item.label,item.value),detail:`${destinationRows.length} entries · ${quantityNote}`};
  });
  const amountByGroup = groups;
  const amountSales = aggregate(activeRows.filter(row => row.toWarehouse === 'Recycle'), row => row.product || 'Unspecified', 'saleAmount');
  const amountPurchase = new Map(recycleProducts.map(item => [item.label,item.value]));
  const comparisons = amountSales.map(item => point(item.label, amountPurchase.get(item.label) || 0, item.value));
  const qtyByDest = qtyUnits.flatMap(unit => ['Recycle','Wastage'].map(destination => {
    const total = activeRows.filter(row => row.toWarehouse === destination && row.unit === unit).reduce((sum,row)=>sum+(Number(row.quantity)||0),0);
    return { label: `${destination} · ${unit}`, value: total };
  }));
  const topProducts = aggregate(activeRows.filter(row => row.toWarehouse === 'Wastage'), row => row.product || 'Unspecified', options.sort === 'quantity' ? 'quantity' : 'purchaseAmount');
  const wastageProductCharts=options.sort==='quantity'
    ? qtyUnits.map(unit=>({ ...chart(`Wastage products · ${unit}`,unit,[unit],points(aggregate(activeRows.filter(row=>row.toWarehouse==='Wastage'&&row.unit===unit),row=>row.product||'Unspecified','quantity')),'bar'),
      note:'Quantity ranking is separated by source unit.' }))
    : [{ ...chart('Wastage products by purchase amount',money,['Recorded PRate Amount'],points(topProducts),'bar'),
      note:'Product labels retain source units; amount uses recorded PRate Amount.' }];
  return [
    { ...chart('Recycle and wastage value mix', money, ['Recorded PRate Amount'], destinationPoints, 'donut'), showContribution: true,
      onPointClick:options.onDestinationSelect },
    { ...chart('Wastage cost by group', money, ['Recorded PRate Amount'], points(amountByGroup), 'bar'), showContribution: true },
    { ...chart('Recycle value by product', money, ['PRate Amount', 'SRate Amount'], comparisons, 'bar'),
      note: 'Recorded purchase and sale values are shown separately; their difference is not classified.' },
    ...wastageProductCharts,
    { ...chart('Warehouse movements by destination', money, ['Recycle', 'Wastage'], movement, 'stacked') },
    ...qtyUnits.map(unit => chart(`Movement quantity · ${unit}`, unit, ['Recorded quantity'], points(qtyByDest.filter(item=>item.label.endsWith(`· ${unit}`))), 'bar')),
  ].map(model=>({...model,animate:true}));
}

function outletSummaryCharts(report, options = {}) {
  const rows=(report.rows||[]).filter(row=>row.name!=='Total');
  if(!rows.length)return [];
  const sorted=(key)=>[...rows].sort((a,b)=>(Number(b[key])||0)-(Number(a[key])||0));
  const points=(items,key)=>items.map(row=>point(row.name,Number.isFinite(row[key])?row[key]:null));
  const grouped=rows.map(row=>point(row.name,row.dailySale,row.dailyWastage,row.dailyPrr));
  const monthlyCompare=rows.map(row=>point(row.name,row.sale,row.wastage));
  const loss=sorted('lossPct');
  const wastage=[...rows].sort((a,b)=>(Number(b.wastage)||0)-(Number(a.wastage)||0));
  const monthlyWastage=wastage.map(row=>point(row.name,row.wastage));
  const max=wastage[0];
  return [
    { ...chart('Daily sale by outlet','INR',['Sale'],points(sorted('dailySale'),'dailySale'),'bar'),showContribution:true,onPointClick:options.onOutletSelect,
      note:`Daily values for ${report.date}.` },
    { ...chart('Daily sale, wastage and PRR','INR',['Sale','Wastage','PRR'],grouped,'bar'),seriesColors:[0,6,3],onPointClick:options.onOutletSelect,
      note:'Daily values are kept separate from monthly totals.' },
    { ...chart('Monthly wastage by outlet','INR',['Wastage'],monthlyWastage,'bar'),showContribution:true,onPointClick:options.onOutletSelect,
      note:max?`Highest monthly wastage: ${max.name}.`:undefined },
    { ...chart('Monthly sale vs wastage','INR',['Monthly sale','Monthly wastage'],monthlyCompare,'bar'),seriesColors:[0,6],onPointClick:options.onOutletSelect },
    { ...chart('Monthly wastage percentage','%',['Wastage %'],points([...rows].sort((a,b)=>(Number(b.wastagePct)||0)-(Number(a.wastagePct)||0)),'wastagePct'),'bar'),onPointClick:options.onOutletSelect },
    { ...chart('Monthly PRR percentage','%',['PRR %'],points([...rows].sort((a,b)=>(Number(b.prrPct)||0)-(Number(a.prrPct)||0)),'prrPct'),'bar'),onPointClick:options.onOutletSelect,
      note:'PRR is shown separately using the source report percentage.' },
    { ...chart('Monthly Wastage + PRR vs 0.5% target','%',['Wastage + PRR %'],points(loss,'lossPct'),'bar'),onPointClick:options.onOutletSelect,
      referenceLine:report.targetPct,note:'Uses the source Wastage + PRR percentage; the dashed line marks the report target.' },
    { ...chart('Outlet contribution to monthly wastage','INR',['Monthly wastage'],monthlyWastage,'donut'),showContribution:true,onPointClick:options.onOutletSelect },
  ].map(model=>({...model,animate:true}));
}

function dailyPurchaseAnalytics(report, options = {}) {
  const rows=report.rows||[];
  if(!rows.length)return [];
  const units=[...new Set(rows.map(row=>row.unit).filter(Boolean))].sort();
  const selectedUnit=options.unit&&options.unit!=='all'?options.unit:null;
  const active=selectedUnit?rows.filter(row=>row.unit===selectedUnit):rows;
  const product=active.find(row=>row.id===options.selectedProductId)||active[0];
  const selected=(options.selectedProductIds||[]).map(id=>active.find(row=>row.id===id)).filter(Boolean);
  const rateRows=items=>items.map(row=>point(`${row.product} · ${row.unit}`,row.grandTotal));
  const result=[];
  if(product)result.push({ ...chart(`Daily purchase rate · ${product.product} · ${product.unit}`,`INR / ${product.unit}`,['Maximum recorded rate'],
    report.dates.map(date=>point(date,product.buckets[date]??null)),'line'),wide:true,onPointClick:options.onProductSelect,note:'Daily maximum recorded PurchaseCost. Missing purchase dates remain blank.' });
  for(const unit of selectedUnit?[selectedUnit]:units){
    const unitProducts=active.filter(row=>row.unit===unit);
    const productTotals=[...unitProducts].sort((a,b)=>(Number(b.grandTotal)||0)-(Number(a.grandTotal)||0));
    result.push({ ...chart(`Product maximum recorded rate · ${unit}`,`INR / ${unit}`,['Grand Total · maximum rate'],rateRows(productTotals)),type:'bar',showContribution:false,onPointClick:options.onProductSelect,
      note:'Grand Total is the maximum recorded rate over the selected period, not a sum.' });
    const filteredGroup=options.group&&options.group!=='all'?unitProducts.filter(row=>row.group===options.group):unitProducts;
    result.push({ ...chart(`Product rates by group · ${unit}`,`INR / ${unit}`,['Maximum recorded rate'],rateRows(filteredGroup)),type:'bar',onPointClick:options.onProductSelect,
      note:'Products remain individual comparisons; product rates are not summed into group totals.' });
    const subgroup=options.subGroup&&options.subGroup!=='all'?unitProducts.filter(row=>row.subGroup===options.subGroup):unitProducts;
    result.push({ ...chart(`Product rates by subgroup · ${unit}`,`INR / ${unit}`,['Maximum recorded rate'],subgroup.map(row=>point(`${row.subGroup} · ${row.product} · ${row.unit}`,row.grandTotal)),'bar'),onPointClick:options.onProductSelect });
    const lines=selected.filter(row=>row.unit===unit);
    if(lines.length)result.push({ ...chart(`Purchase rate movement · ${unit}`,`INR / ${unit}`,lines.map(row=>row.product),
      report.dates.map(date=>point(date,...lines.map(row=>row.buckets[date]??null))),'line'),wide:true,
      note:'Only products with the same unit are compared. Missing daily values remain gaps.' });
    const ranges=unitProducts.map(row=>{
      const values=report.dates.map(date=>row.buckets[date]).filter(Number.isFinite);
      return {row,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null};
    }).filter(item=>item.min!==null);
    result.push({ ...chart(`Recorded purchase rate range · ${unit}`,`INR / ${unit}`,['Minimum rate','Maximum rate'],ranges.map(({row,min,max})=>point(row.product,min,max)),'bar'),
      note:'Minimum and maximum use only dates with an actual recorded rate.' });
    const heatmapRows=unitProducts.map(row=>({label:row.product,values:report.dates.map(date=>row.buckets[date]??null),detail:row.unit}));
    result.push({ ...chart(`Daily rate by product heatmap · ${unit}`,`INR / ${unit}`,report.dates,heatmapRows,'heatmap'),wide:true,
      note:'Blank cells indicate no recorded purchase on that date.' });
  }
  return result.map(model=>({...model,animate:true}));
}

function monthlyPurchaseAnalytics(report, options = {}) {
  const rows = report.rows || [];
  if (!options.unit || options.unit === 'all') {
    return [...new Set(rows.map(row => row.unit).filter(Boolean))].sort().flatMap(value =>
      monthlyPurchaseAnalytics(report, { ...options, unit: value }).map(model => ({
        ...model, title: `${model.title} · ${value}`,
      })));
  }
  const unit = options.unit && options.unit !== 'all' ? options.unit : null;
  const active = rows.filter(row => (!unit || row.unit === unit) &&
    (!options.group || options.group === 'all' || row.group === options.group) &&
    (!options.subGroup || options.subGroup === 'all' || row.subGroup === options.subGroup));
  if (!active.length) return [];
  const dates = report.dates || [];
  const groups = [...new Set(active.map(row => row.group))].sort();
  const subgroups = [...new Set(active.map(row => row.subGroup))].sort();
  const groupColors = groups.map((_, i) => i % 12);
  const top = [...active].sort((a,b) => (b.grandTotal ?? -Infinity) - (a.grandTotal ?? -Infinity));
  const series = [...new Set(active.map(row => row.unit))];
  const result = [
    { ...chart('Monthly maximum recorded purchase rate', `INR / ${unit || 'unit'}`, dates, series.map(u => {
      const items = active.filter(row => row.unit === u);
      return { label: u, values: dates.map(date => {
        const values = items.map(row => row.buckets?.[date]).filter(Number.isFinite);
        return values.length ? Math.max(...values) : null;
      }) };
    }), 'line'), wide: true, seriesColors: series.map((_, i) => i % 12),
      note: 'Monthly maximum recorded product rate. Units are plotted separately; this is not a summed rate.' },
    { ...chart('Highest recorded product rates', `INR / ${unit || 'unit'}`, ['Grand Total · maximum rate'], top.slice(0, 15).map(row => point(`${row.product} · ${row.unit}`, row.grandTotal)), 'bar'),
      onPointClick:options.onProductSelect, note: 'Grand Total is each product’s maximum recorded rate over the selected months, not a sum.' },
    { ...chart('Group-wise highest product rate', `INR / ${unit || 'unit'}`, ['Maximum recorded rate'], groups.map(group => {
      const items = active.filter(row => row.group === group);
      const rates = items.map(row => row.grandTotal).filter(Number.isFinite);
      return point(group, rates.length ? Math.max(...rates) : null);
    }).filter(row => Number.isFinite(row.values[0])), 'bar'), onPointClick:options.onGroupSelect,
      note: 'Shows the highest product rate recorded in each group; rates are not added together.' },
    { ...chart('Subgroup-wise highest product rate', `INR / ${unit || 'unit'}`, ['Maximum recorded rate'], subgroups.map(subgroup => {
      const items = active.filter(row => row.subGroup === subgroup);
      return point(subgroup, Math.max(...items.map(row => Number.isFinite(row.grandTotal) ? row.grandTotal : -Infinity)));
    }).filter(row => Number.isFinite(row.values[0]) && row.values[0] !== -Infinity), 'bar'), onPointClick:options.onSubGroupSelect,
      note: 'Each bar is the highest individual product rate in that subgroup.' },
    { ...chart('Product price variation across months', `INR / ${unit || 'unit'}`, ['Minimum rate','Maximum rate'], top.slice(0, 15).map(row => {
      const values = dates.map(date => row.buckets?.[date]).filter(Number.isFinite);
      return point(`${row.product} · ${row.unit}`, values.length ? Math.min(...values) : null, values.length ? Math.max(...values) : null);
    })), onPointClick:options.onProductSelect, note: 'Range uses recorded months only; blank months are excluded.' },
    { ...chart('Products by group', 'Products', ['Products'], groups.map(group => point(group, active.filter(row => row.group === group).length)), 'donut'),
      seriesColors: groupColors, onPointClick:options.onGroupSelect, note: 'Count of distinct report product rows in each group.' },
  ];
  if (active.length) {
    const chosen = active.find(row => row.id === options.selectedProductId) || top[0];
    result.splice(1, 0, { ...chart(`Month-to-month rate · ${chosen.product} · ${chosen.unit}`, `INR / ${chosen.unit}`, ['Maximum recorded rate'], dates.map(date => point(date, chosen.buckets?.[date] ?? null)), 'line'),
      wide: true, note: 'Shows the selected product and unit across months. Missing month values remain blank.' });
  }
  return result.map(model => ({ ...model, animate: true }));
}

function outletChannelAnalytics(report, options = {}) {
  const outlets=(report.rows||[]).filter(row=>row.name!=='TTL'&&row.name!=='Total');
  if(!outlets.length)return [];
  const channelDefs=[['shop','Shop Sale'],['resto','Resto Sale'],['swiggy','Swiggy Sale'],['zomato','Zomato Sale']];
  const factory=outlets.find(row=>row.id===19||row.name==='Factory');
  const outletSales=[...outlets].sort((a,b)=>(b.current.sales.total||0)-(a.current.sales.total||0));
  const billMetric=options.billMode||'total';
  const billSeries=billMetric==='offline'?[['shop','Shop bills'],['resto','Restaurant bills']]:billMetric==='online'?[['swiggy','Swiggy bills'],['zomato','Zomato bills']]:[['total','Grand Total bills']];
  const comparisonKey=options.comparisonChannel||'total';
  const currentPrevious=outlets.map(row=>point(row.name,row.current.sales[comparisonKey],row.previous.sales[comparisonKey]));
  const offlineOnline=outlets.map(row=>point(row.name,row.current.sales.offline,row.current.sales.online));
  const shopResto=outlets.filter(row=>row.id!==19&&row.name!=='Factory').map(row=>point(row.name,row.current.sales.shop,row.current.sales.resto));
  const online=outlets.map(row=>point(row.name,row.current.sales.swiggy,row.current.sales.zomato));
  const APC=outlets.map(row=>point(row.name,row.current.apc.shop,row.current.apc.resto,row.current.apc.offline,row.current.apc.swiggy,row.current.apc.zomato,row.current.apc.online,row.current.apc.total));
  const changes=[...outlets].sort((a,b)=>(Number(b.change.sales.total)||0)-(Number(a.change.sales.total)||0));
  const factoryChannels=factory?[["Swiggy",factory.current.sales.swiggy],["Zomato",factory.current.sales.zomato]].map(([label,value])=>point(label,value)):[];
  const channelMix=channelDefs.map(([key,label])=>point(label,outlets.reduce((sum,row)=>sum+(Number(row.current.sales[key])||0),0)));
  return [
    { ...chart('Outlet-wise total sales',money,['Grand Total'],outletSales.map(row=>point(row.name,row.current.sales.total)),'bar'),showContribution:true,onPointClick:options.onOutletSelect },
    { ...chart('Sales channel contribution',money,['Recorded sales'],channelMix,'donut'),seriesColors:[0,3,6,7],showContribution:true },
    { ...chart('Offline vs online sales',money,['Ttl Offline Sale','Ttl Online Sale'],offlineOnline,'bar'),seriesColors:[0,5],onPointClick:options.onOutletSelect },
    { ...chart('Shop vs Restaurant sales',money,['Shop Sale','Resto Sale'],shopResto,'bar'),seriesColors:[0,3],onPointClick:options.onOutletSelect },
    { ...chart('Swiggy vs Zomato sales',money,['Swiggy Sale','Zomato Sale'],online,'bar'),seriesColors:[6,7],onPointClick:options.onOutletSelect },
    { ...chart(`Outlet-wise bills · ${billMetric}`, 'Bills',billSeries.map(([,label])=>label),outlets.map(row=>point(row.name,...billSeries.map(([key])=>row.current.bills[key]))),'bar'),seriesColors:[0,3,6,7],onPointClick:options.onOutletSelect },
    { ...chart('APC by outlet and channel',money,['Shop APC','Resto APC','Offline APC','Swiggy APC','Zomato APC','Online APC','Grand Total APC'],APC,'bar'),seriesColors:[0,3,5,6,7,1,2],onPointClick:options.onOutletSelect,
      note:'APC is an average per bill/customer measure; it is not total sales.' },
    { ...chart('Grand Total APC by outlet',money,['Grand Total APC'],outlets.map(row=>point(row.name,row.current.apc.total)),'bar'),onPointClick:options.onOutletSelect },
    { ...chart(`Current vs previous sales · ${report.channelLabels?.[report.channels?.indexOf(comparisonKey)]||comparisonKey}`,money,['Current','Previous'],currentPrevious,'bar'),onPointClick:options.onOutletSelect,
      note:`Current ${report.currentStart}–${report.currentEnd}; previous ${report.previousStart}–${report.previousEnd}.` },
    { ...chart('Source-reported outlet comparison percentage','%', ['Current-denominator comparison'],changes.map(row=>point(row.name,row.change.sales.total)),'bar'),onPointClick:options.onOutletSelect,
      note:'Uses the source formula (Current − Previous) / Current × 100. This is not standard YoY growth.' },
    { ...chart('Factory online channel sales',money,['Swiggy Sale','Zomato Sale'],factoryChannels,'bar'),wide:true,
      note:'Factory is represented for online channels only.' },
  ].map(model=>({...model,animate:true}));
}

function salesSummaryAnalytics(report, options = {}) {
  const outlets=(report.rows||[]).filter(row=>!['TTL','Total'].includes(row.name));
  const allowed=metric=>!options.section||options.section==='all'||options.section===metric;
  const charts=[];
  if(allowed('sales')){
    const bySales=[...outlets].sort((a,b)=>(b.values?.sales?.current?.total??0)-(a.values?.sales?.current?.total??0));
    charts.push({...chart('Year-over-year sales by location',money,['Current','Previous'],bySales.map(row=>point(row.name,row.values?.sales?.current?.total,row.values?.sales?.previous?.total))),wide:true,onPointClick:options.onOutletSelect,note:`Current ${report.currentStart}–${report.currentEnd} compared with ${report.previousStart}–${report.previousEnd}.`});
    charts.push({...chart('Offline vs online sales by location',money,['Offline','Online'],outlets.map(row=>point(row.name,row.values?.sales?.current?.offline,row.values?.sales?.current?.online))),seriesColors:[0,5],onPointClick:options.onOutletSelect});
    charts.push({...chart('Shop vs restaurant sales by location',money,['Shop','Restaurant'],outlets.map(row=>point(row.name,row.values?.sales?.current?.shop,row.values?.sales?.current?.resto))),seriesColors:[0,3],onPointClick:options.onOutletSelect});
    charts.push({...chart('Swiggy vs Zomato sales by location',money,['Swiggy','Zomato'],outlets.map(row=>point(row.name,row.values?.sales?.current?.swiggy,row.values?.sales?.current?.zomato))),seriesColors:[6,7],onPointClick:options.onOutletSelect});
    charts.push({...chart('Location-wise sales growth','%',['Growth'],[...outlets].sort((a,b)=>(b.values?.sales?.growth?.total??-Infinity)-(a.values?.sales?.growth?.total??-Infinity)).map(row=>point(row.name,row.values?.sales?.growth?.total)),'diverging'),onPointClick:options.onOutletSelect,note:`${report.growthFormula} Outlets with zero previous sales have no growth value.`});
    charts.push({...chart('Sales contribution by location',money,['Current sales'],bySales.map(row=>point(row.name,row.values?.sales?.current?.total)),'donut'),onPointClick:options.onOutletSelect});
    charts.push({...chart('Average per day sales comparison',money,['Current','Previous'],outlets.map(row=>point(row.name,row.values?.dailySales?.current?.total,row.values?.dailySales?.previous?.total))),seriesColors:[0,1],onPointClick:options.onOutletSelect,note:'Each period uses its own calendar-day count.'});
    charts.push(signedComparison('Contribution difference by location','pp','Current minus previous',[...outlets].sort((a,b)=>(b.values?.sales?.shareDifference?.total??-Infinity)-(a.values?.sales?.shareDifference?.total??-Infinity)).map(row=>point(row.name,row.values?.sales?.shareDifference?.total)),'Change in each location’s share of sales, in percentage points.'));
  }
  if(allowed('apc'))charts.push({...chart('APC comparison by location',money,['Current','Previous'],outlets.map(row=>point(row.name,row.values?.apc?.current?.total,row.values?.apc?.previous?.total))),seriesColors:[0,1],onPointClick:options.onOutletSelect,note:'APC is the source weighted average per bill, not total sales.'});
  if(allowed('bills'))charts.push({...chart('Bill count by location','Bills',['Current','Previous'],outlets.map(row=>point(row.name,row.values?.bills?.current?.total,row.values?.bills?.previous?.total))),seriesColors:[0,1],onPointClick:options.onOutletSelect});
  return charts.map(model=>({...model,animate:true}));
}

function transferDetailCharts(report,options={}) {
  const rows=report.rows||[];
  if(!rows.length)return [];
  const isIn=report.direction==='in'||options.direction==='in';
  const aggregate=(items,label,metric='amount')=>{const map=new Map();for(const row of items){const key=label(row)||'Unspecified';map.set(key,(map.get(key)||0)+(Number(row[metric])||0));}return [...map].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value);};
  const points=items=>items.map(item=>point(item.label,item.value));
  const groups=aggregate(rows,row=>row.group);
  const locations=aggregate(rows,row=>isIn?row.fromLocation:row.toLocation);
  const vouchers=aggregate(rows,row=>row.voucherNumber);
  const units=[...new Set(rows.map(row=>row.finalUnit).filter(Boolean))].sort();
  const unit=options.unit&&options.unit!=='all'?options.unit:null;
  const unitRows=unit?rows.filter(row=>row.finalUnit===unit):rows;
  const topMetric=options.metric==='quantity'?'finalQty':'amount';
  const topProducts=aggregate(unitRows,row=>`${row.product||'Unspecified'} · ${row.finalUnit||'Unknown unit'}`,topMetric).slice(0,10);
  const daily=new Map();for(const row of rows)daily.set(row.date,(daily.get(row.date)||0)+(Number(row.amount)||0));
  const start=Date.parse(`${report.startDate}T00:00:00Z`),end=Date.parse(`${report.endDate}T00:00:00Z`);
  const dailyRows=Number.isFinite(start)&&Number.isFinite(end)?Array.from({length:Math.max(0,Math.floor((end-start)/86400000)+1)},(_,index)=>{const date=new Date(start+index*86400000).toISOString().slice(0,10);return point(date,daily.has(date)?daily.get(date):null);}):[...daily].sort(([a],[b])=>a.localeCompare(b)).map(([date,value])=>point(date,value));
  const groupPoints=groups.map(item=>({...point(item.label,item.value),detail:`${rows.filter(row=>row.group===item.label).length} entries`}));
  const locationPoints=locations.map(item=>({...point(item.label,item.value),detail:`${rows.filter(row=>(isIn?row.fromLocation:row.toLocation)===item.label).length} entries`}));
  const rateMap=new Map();for(const row of rows){const key=`${row.product||'Unspecified'} · ${row.unit||'Unknown unit'}`;const value=Number(row.purchaseRate);if(Number.isFinite(value))rateMap.set(key,Math.max(rateMap.get(key)??-Infinity,value));}
  const rates=[...rateMap].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value);
  const rateCharts=units.map(value=>({ ...chart(`Recorded purchase rates · ${value}`,`INR / ${value}`,['Pur Rate'],points(rates.filter(item=>item.label.endsWith(`· ${value}`))),'bar'),
    onPointClick:options.onProductSelect,note:'Highest recorded source rate per product and unit; products from different units are not compared.' }));
  const unresolved=rows.filter(row=>row.mappingStatus!=='mapped');
  return [
    { ...chart(`Daily transfer ${isIn?'in':'out'} cost`,money,['Recorded PRate Amount'],dailyRows,'line'),wide:true,note:`${report.startDate} to ${report.endDate}.` },
    { ...chart('Transfer cost by product group',money,['Recorded PRate Amount'],groupPoints,'donut'),showContribution:true,onPointClick:options.onGroupSelect },
    { ...chart(`Top 10 ${isIn?'incoming':'outgoing'} products by ${topMetric==='amount'?'amount':unit||'unit quantity'}`,topMetric==='amount'?money:unit||'Quantity',[topMetric==='amount'?'Recorded PRate Amount':unit||'Final Qty'],points(topProducts),'bar'),onPointClick:options.onProductSelect,
      note:topMetric==='amount'?'Ranked by recorded PRate Amount.':'Quantity is separated by Final Unit.' },
    { ...chart(`${isIn?'Source':'Destination'} location analysis`,money,['Recorded PRate Amount'],locationPoints,'bar'),showContribution:true,onPointClick:options.onLocationSelect },
    { ...chart('Transfer cost by voucher',money,['Recorded PRate Amount'],points(vouchers),'bar'),onPointClick:options.onVoucherSelect },
    ...rateCharts,
    ...units.map(value=>({ ...chart(`Product quantity · ${value}`,value,[value],points(aggregate(rows.filter(row=>row.finalUnit===value),row=>row.product||'Unspecified','finalQty')),'bar'),
      note:'Uses Final Qty for this unit.' })),
    { ...chart('Unmapped/conflicting transfer lines','Quantity',['Original Qty'],points(unresolved.map(row=>({label:`${row.product} · ${row.voucherNumber} · ${row.unit}`,value:Number(row.quantity)||0}))),'bar'),
      note:'Unresolved mappings are flagged and original quantities are retained.' },
    ...(options.comparisonReport?(isIn?transferComparisonCharts(report,options.comparisonReport):transferComparisonCharts(options.comparisonReport,report)):[]),
  ].map(model=>({...model,animate:true}));
}

function transferComparisonCharts(inReport,outReport) {
  const inRows=inReport.rows||[],outRows=outReport.rows||[];
  const inCost=amountRows(inRows),outCost=amountRows(outRows);
  const rows=[point('Recorded report cost',inCost,outCost)];
  return [
    { ...chart('Transfer In vs Transfer Out recorded cost',money,['Transfer In','Transfer Out'],rows,'bar'),wide:true,
      note:`Transfer In ${inReport.startDate}–${inReport.endDate} · Transfer Out ${outReport.startDate}–${outReport.endDate}. Separate report totals; no net balance is calculated.` },
    { ...chart('Transfer direction coverage', 'Entries',['Transfer In','Transfer Out'],[point('Transaction lines',inRows.length,outRows.length)],'bar'),
      note:'Different date coverage and transaction sets are kept distinct.' },
  ];
}
const amountRows=rows=>rows.reduce((sum,row)=>sum+(Number(row.amount)||0),0);

const matrixChannels = [
  { key: 'shop', label: 'Shop', group: 'offline', color: 0 },
  { key: 'resto', label: 'Restaurant', group: 'offline', color: 2 },
  { key: 'swiggy', label: 'Swiggy', group: 'online', color: 1 },
  { key: 'zomato', label: 'Zomato', group: 'online', color: 3 },
];
const matrixMetrics = [
  ['sales', 'Sales by period', money, 'stacked'],
  ['bills', 'Bills by period', 'Bills', 'column'],
  ['discounts', 'Discount amount by period', money, 'stacked'],
  ['discountPcts', 'Discount rate by period', '%', 'stacked'],
  ['apc', 'Average bill value by period', money, 'stacked'],
];

function channelMatrixCharts(report, filter) {
  const periods = report.periods ?? [];
  if (!periods.length) return [];
  const channels = matrixChannels.filter(channel => filter !== 'offline' && filter !== 'online' || channel.group === filter);
  const days = periods.map(period => (Date.parse(period.end) - Date.parse(period.start)) / 86400000 + 1);
  const unequalPeriods = new Set(days.filter(Number.isFinite)).size > 1;
  const periodNote = unequalPeriods ? 'Selected periods cover different numbers of days.' : undefined;
  const charts = matrixMetrics.map(([metric, title, unit, type]) => {
    const weightedMetric = metric === 'discountPcts' || metric === 'apc';
    const rows = periods.map((period, index) => {
      const values = channels.map(({ key }) => period.data?.[metric]?.[key]);
      const row = {
        ...point(period.label, ...values),
        detail: days[index] > 0 ? `${period.start} to ${period.end} · ${days[index]} days` : undefined,
      };
      if (!weightedMetric) return row;

      const numerator = metric === 'discountPcts' ? 'discounts' : 'sales';
      const denominator = metric === 'discountPcts' ? 'sales' : 'bills';
      const weights = channels.map(({ key }) => period.data?.[denominator]?.[key]);
      const amounts = channels.map(({ key }) => period.data?.[numerator]?.[key]);
      const total = weights.reduce((sum, value) => sum + value, 0);
      const valid = total > 0 && weights.every(Number.isFinite) && amounts.every(Number.isFinite);
      return {
        ...row,
        values: amounts.map(amount => valid ? amount / total * (metric === 'discountPcts' ? 100 : 1) : null),
        channelValues: values,
      };
    });
    const metricNote = weightedMetric ? (metric === 'discountPcts'
      ? 'Segments show each channel’s contribution to the combined discount rate, weighted by sales.'
      : 'Segments show each channel’s contribution to the combined average bill value, weighted by bill count.') : undefined;
    return {
      ...chart(title, unit, channels.map(channel => channel.label), rows, type),
      seriesColors: channels.map(channel => channel.color),
      stackBySign: true,
      note: [metricNote, periodNote].filter(Boolean).join(' '),
    };
  });

  if (filter !== 'offline' && filter !== 'online') {
    charts.splice(1, 0, {
      ...chart('Offline and online sales mix', '%', ['Offline', 'Online'], periods.map((period, index) => {
        const { ttlOffline, ttlOnline, grandTotal } = period.data?.sales ?? {};
        const valid = grandTotal > 0 && ttlOffline >= 0 && ttlOnline >= 0;
        return {
          ...point(period.label, valid ? ttlOffline / grandTotal * 100 : null, valid ? ttlOnline / grandTotal * 100 : null),
          detail: charts[0].rows[index].detail,
        };
      }), 'stacked'),
      stackBySign: true,
      domain: [0, 100],
      note: 'Share of recorded sales. Periods with nonpositive total sales or negative channel totals are omitted.',
    });
  }

  const comparisons = report.growthComparisons ?? [];
  if (comparisons.length) {
    const growthChannels = [
      ...channels.filter(channel => channel.group === 'offline'),
      ...(filter !== 'online' ? [{ key: 'ttlOffline', label: 'Offline total' }] : []),
      ...channels.filter(channel => channel.group === 'online'),
      ...(filter !== 'offline' ? [{ key: 'ttlOnline', label: 'Online total' }] : []),
      { key: 'grandTotal', label: 'Grand total' },
    ];
    charts.push({
      ...chart('Sales growth matrix', '%', comparisons.map(row => row.label), growthChannels.map(({ key, label }) => ({
        ...point(label, ...comparisons.map(row => row.growth?.[key])),
        subtotal: ['ttlOffline', 'ttlOnline', 'grandTotal'].includes(key),
      })), 'heatmap'),
      note: [periodNote, 'The report shows 0% when prior sales are zero.'].filter(Boolean).join(' '),
    });
  }
  return charts;
}

function dailyYoYCharts(report, rows) {
  const days = rows.filter(row => row.includedCurrent || row.includedPrevious);
  if (!days.length) return [];
  const labels = [report.currentLabel ?? 'Current', report.previousLabel ?? 'Previous'];
  const dailyMetric = (metric, title, unit) => chart(title, unit, labels, days.map(row => point(String(row.day),
    row.includedCurrent && row.recordedCurrent !== false ? row.current?.[metric]?.total : null,
    row.includedPrevious && row.recordedPrevious !== false ? row.previous?.[metric]?.total : null)), 'line');
  const sales = dailyMetric('sales', 'Daily sales', money);
  const bills = dailyMetric('bills', 'Daily bills', 'Bills');
  const running = [0, 0];
  const pace = {
    ...chart('Cumulative sales pace', money, labels, sales.rows.map(row => point(row.label,
      ...row.values.map((value, index) => Number.isFinite(value) ? (running[index] += value) : null))), 'line'),
    wide: true,
    note: 'Running total of recorded sales in each selected period.',
  };
  const difference = (model, title) => ({
    ...chart(title, model.unit, ['Current minus previous'], model.rows.map(row => point(row.label,
      row.values.every(Number.isFinite) ? row.values[0] - row.values[1] : null)), 'signed-column'),
    note: 'Current minus previous, for days with records in both periods.',
  });
  return [sales, bills, pace, difference(sales, 'Daily sales difference'), difference(bills, 'Daily bill count difference')]
    .map(model => ({ ...model, syncId: 'daily-yoy', xLabel: 'Day of month' }));
}

export const productQuantityUnits = rows => [...new Set(rows.map(row => row.unit).filter(Boolean))].sort();

function productYoYDashboardCharts(report, rows, options = {}) {
  const units = productQuantityUnits(rows);
  const unit = units.includes(options.unit) ? options.unit : units[0];
  if (!unit) return [];
  const products = rows.filter(row => row.unit === unit);
  const periods = ['current', 'previous'];
  const labels = periods.map(period => report.columnGroups?.find(group => group.key === period)?.label ?? period);
  const amount = value => Number.isFinite(value) ? `${format(value, unit)} ${unit}` : '—';
  const signed = (value, u = unit) => `${value > 0 ? '+' : ''}${format(value, u)}`;
  const all = products.map(row => ({ ...row, values: periods.map(period => row.buckets?.[period]?.[0]) }))
    .filter(row => row.values.every(Number.isFinite));
  const active = all.filter(row => row.values.some(value => value !== 0));
  const totals = periods.map((_, i) => all.reduce((sum, row) => sum + row.values[i], 0));
  const delta = totals[0] - totals[1];
  const growth = totals[1] > 0 ? delta / totals[1] * 100 : null;
  const channels = ['Ala Carte', 'Swiggy', 'Zomato'].map((label, i) => ({ label, values: periods.map(period => products.reduce((sum, row) =>
    sum + (Number.isFinite(row.buckets?.[period]?.[i + 1]) ? row.buckets[period][i + 1] : 0), 0)) }));
  const groupNames = [...new Set(products.map(row => row.group))];
  const groups = groupNames.map(label => ({ label, values: periods.map(period => products.filter(row => row.group === label).reduce((sum, row) =>
    sum + (Number.isFinite(row.buckets?.[period]?.[0]) ? row.buckets[period][0] : 0), 0)) }));
  const groupIndex = options.groupPeriod === 'previous' ? 1 : 0;
  const rankIndex = options.rankPeriod === 'previous' ? 1 : 0;
  groups.sort((a, b) => b.values[groupIndex] - a.values[groupIndex]);
  const ranked = [...active].sort((a, b) => b.values[rankIndex] - a.values[rankIndex]);
  const topRows = options.topProducts === 'all' ? ranked : ranked.slice(0, 10);
  const bestProduct = [...active].sort((a, b) => b.values[0] - a.values[0])[0];
  const bestGroup = [...groups].filter(row => row.values[0] > 0).sort((a, b) => b.values[0] - a.values[0])[0];
  const bestChannel = [...channels].filter(row => row.values[0] > 0).sort((a, b) => b.values[0] - a.values[0])[0];
  const positiveBase = active.filter(row => row.values[1] > 0);
  const fastest = [...positiveBase].sort((a, b) => (b.values[0] - b.values[1]) / b.values[1] - (a.values[0] - a.values[1]) / a.values[1])[0];
  const biggestDecline = [...active].filter(row => row.values[0] < row.values[1]).sort((a, b) => (a.values[0] - a.values[1]) - (b.values[0] - b.values[1]))[0];
  const cutoffs = [report.currentEnd, report.previousEnd];
  const dayCount = Math.max(0, ...cutoffs.map(date => Number(date?.slice(-2)) || 0));
  const dailyTotals = new Map();
  const dailyChannels = new Map();
  for (const row of products) for (const [date, values] of Object.entries(row.buckets ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (Number.isFinite(values?.[0])) dailyTotals.set(date, (dailyTotals.get(date) ?? 0) + values[0]);
    const prior = dailyChannels.get(date) ?? [0, 0, 0];
    dailyChannels.set(date, prior.map((value, i) => value + (Number.isFinite(values?.[i + 1]) ? values[i + 1] : 0)));
  }
  const channelNames = ['Ala Carte', 'Swiggy', 'Zomato'];
  const channelIndex = Math.max(0, channelNames.indexOf(options.channel));
  const daily = Array.from({ length: dayCount }, (_, i) => {
    const day = String(i + 1);
    const dates = cutoffs.map(end => end && `${end.slice(0, 8)}${day.padStart(2, '0')}`);
    const values = dates.map((date, index) => date && date <= cutoffs[index] ? (dailyTotals.has(date) ? dailyTotals.get(date) : null) : null);
    const channelValues = dates.map((date, index) => date && date <= cutoffs[index] ? (dailyChannels.has(date) ? dailyChannels.get(date)[channelIndex] : null) : null);
    return { day, values, channelValues };
  });
  const kpis = [
    { label: `${labels[0]} sales quantity`, value: amount(totals[0]), detail: `Unit: ${unit}` },
    { label: `${labels[1]} sales quantity`, value: amount(totals[1]), detail: 'Previous-year comparison period' },
    { label: 'Quantity difference', value: `${signed(delta)} ${unit}`, detail: 'Current minus previous' },
    { label: 'Year-over-year growth', value: growth === null ? '—' : signed(growth, '%'), detail: growth === null ? 'Requires positive previous quantity' : `Compared with ${labels[1]}` },
    { label: 'Best performing product', value: bestProduct?.productName ?? 'No recorded quantity', detail: bestProduct ? `${amount(bestProduct.values[0])} · ${bestProduct.group}` : '' },
    { label: 'Best performing group', value: bestGroup?.label ?? 'No recorded quantity', detail: bestGroup ? amount(bestGroup.values[0]) : '' },
  ];
  const insights = [
    fastest && { tone: 'positive', label: 'Fastest growth', title: fastest.productName, detail: `${signed((fastest.values[0] - fastest.values[1]) / fastest.values[1] * 100, '%')} · ${amount(fastest.values[0])}` },
    biggestDecline && { tone: 'negative', label: 'Largest decline', title: biggestDecline.productName, detail: `${signed(biggestDecline.values[0] - biggestDecline.values[1])} · ${amount(biggestDecline.values[0])}` },
    bestChannel && { tone: 'neutral', label: 'Leading channel', title: bestChannel.label, detail: amount(bestChannel.values[0]) },
    bestGroup && { tone: 'neutral', label: 'Leading group', title: bestGroup.label, detail: amount(bestGroup.values[0]) },
    active.filter(row => row.values[0] === 0 && row.values[1] > 0).length > 0 && { tone: 'negative', label: 'No current-period quantity', title: `${active.filter(row => row.values[0] === 0 && row.values[1] > 0).length} products`, detail: 'Previous-period quantity exists for these products.' },
    active.filter(row => row.values[0] > 0 && row.values[1] === 0).length > 0 && { tone: 'positive', label: 'New current-period quantity', title: `${active.filter(row => row.values[0] > 0 && row.values[1] === 0).length} products`, detail: 'Current quantity exists with no previous-period quantity.' },
  ].filter(Boolean);
  const movers = [...active].sort((a, b) => Math.abs(b.values[0] - b.values[1]) - Math.abs(a.values[0] - a.values[1])).slice(0, 10);
  return [
    { ...chart('Daily sales quantity', unit, labels, daily.map(row => point(row.day, ...row.values)), 'line'), wide: true,
      xLabel: 'Day of month', note: 'Gaps indicate dates with no recorded quantity in the selected product set.', kpis,
      kpiNote: cutoffs.every(Boolean) && cutoffs[0].slice(-2) !== cutoffs[1].slice(-2) ? 'The periods cover different numbers of days. Same days aligns the cutoffs.' : undefined },
    { ...chart(`${labels[0]} channel distribution`, unit, ['Quantity'], channels.map(row => point(row.label, row.values[0])), 'donut'), note: 'Channel contribution by quantity for the selected unit.' },
    { ...chart(`Product group performance · ${labels[groupIndex]}`, unit, [labels[groupIndex]], groups.map(row => point(row.label, row.values[groupIndex])), 'bar'),
      note: 'Select a bar to filter the report by product group.', onPointClick: options.onGroupSelect },
    { ...chart(`Top products · ${labels[rankIndex]}`, unit, labels, topRows.map(row => point(row.productName, ...row.values))), note: options.topProducts === 'all' ? 'All products with recorded quantity.' : 'Top 10 by selected period.' },
    { ...chart('Product-level year comparison', unit, labels, movers.map(row => point(row.productName, ...row.values))), note: 'Products ranked by the size of their quantity difference.' },
    { ...chart('Sales channel comparison', unit, labels, channels.map(row => point(row.label, ...row.values))), note: 'Ala Carte, Swiggy and Zomato quantities across both years.' },
    { ...chart(`Daily ${channelNames[channelIndex]} performance`, unit, labels, daily.map(row => point(row.day, ...row.channelValues)), 'line'), xLabel: 'Day of month', note: 'Gaps indicate dates with no recorded channel quantity.' },
    { type: 'insights', title: 'Sales insights', unit, labels: [], rows: [], insights },
  ].map(model => ({ ...model, animate: true }));
}

function operationalAuditCharts(report, options = {}) {
  const mtd = report.mtdPeriod?.data;
  const day = report.singleDatePeriod?.data;
  if (!mtd || !day) return [];
  const mode = options.periodMode ?? 'both';
  const periods = mode === 'mtd' ? [{ key: 'mtd', data: mtd, label: report.mtdPeriod.label }]
    : mode === 'single' ? [{ key: 'single', data: day, label: report.singleDatePeriod.label }]
      : [{ key: 'mtd', data: mtd, label: report.mtdPeriod.label }, { key: 'single', data: day, label: report.singleDatePeriod.label }];
  const periodLabels = periods.map(period => period.label);
  const categoryFilter = options.category && options.category !== 'all' ? options.category : null;
  const channelFilter = options.salesChannel && options.salesChannel !== 'all' ? options.salesChannel : null;
  const channelDefs = [
    { key: 'shop', label: 'Shop Sale', color: 4 }, { key: 'resto', label: 'Resto Sale', color: 5 },
    { key: 'swiggy', label: 'Swiggy Sale', color: 1 }, { key: 'zomato', label: 'Zomato Sale', color: 6 },
  ];
  const amount = value => Number.isFinite(value) ? value : 0;
  const pct = (value, total) => total > 0 ? value / total * 100 : null;
  const sumItems = (data, key) => (data?.[key]?.items ?? [])
    .filter(item => !categoryFilter || item.name === categoryFilter)
    .reduce((sum, item) => sum + amount(item.amount), 0);
  const salesValue = data => channelFilter ? amount(data.sales[channelFilter]) : amount(data.sales.totalSale);
  const sectionTotal = (data, section, field) => categoryFilter
    ? sumItems(data, section) : amount(data?.[section]?.[field]);
  const chosenData = periods[0].data;
  const salesCurrent = channelFilter ? amount(chosenData.sales[channelFilter]) : amount(chosenData.sales.totalSale);
  const selectedPurchase = sectionTotal(chosenData, 'purchases', 'totalPurchase');
  const selectedReturns = sectionTotal(chosenData, 'purchaseReturns', 'totalPurchaseReturn');
  const selectedWaste = sectionTotal(chosenData, 'wastage', 'totalWastage');
  const cancelTotal = data => amount(data.cancellationZomato.totalZomatoCancel) + amount(data.cancellationSwiggy.totalSwiggyCancel);
  const other = name => amount(chosenData.otherData.items.find(item => item.name === name)?.amount);
  const contribution = (value, total) => total > 0 ? `${pct(value, total).toFixed(1)}% of section` : 'No recorded activity';
  const kpis = [
    { label: 'Total Sales', value: format(salesCurrent, money), detail: channelFilter ? `${channelDefs.find(item => item.key === channelFilter)?.label} · ${contribution(salesCurrent, amount(chosenData.sales.totalSale))}` : '100% of sales total', icon: 'sales', tone: 'sales' },
    { label: 'Total Purchase', value: format(selectedPurchase, money), detail: contribution(selectedPurchase, amount(chosenData.purchases.totalPurchase)), icon: 'purchase', tone: 'purchase' },
    { label: 'Purchase Return', value: format(selectedReturns, money), detail: contribution(selectedReturns, amount(chosenData.purchaseReturns.totalPurchaseReturn)), icon: 'return', tone: 'return' },
    { label: 'Total Wastage', value: format(selectedWaste, money), detail: contribution(selectedWaste, amount(chosenData.wastage.totalWastage)), icon: 'waste', tone: 'waste' },
    { label: 'Cancellation Returns', value: format(cancelTotal(chosenData), money), detail: 'Zomato and Swiggy cancellation totals', icon: 'cancel', tone: 'cancel' },
    { label: 'Transfer In', value: format(other('Transfer In'), money), detail: 'Other operations · selected period', icon: 'transferIn', tone: 'transfer' },
    { label: 'Transfer Out', value: format(other('Transfer Out'), money), detail: 'Other operations · selected period', icon: 'transferOut', tone: 'transfer' },
    { label: 'Sale Challan Pending', value: format(other('Sale Challan Pending'), money), detail: 'Pending amount · selected period', icon: 'pending', tone: 'pending' },
  ];
  const channelKpis = channelDefs.filter(item => !channelFilter || item.key === channelFilter).map(item => ({
    label: item.label, value: format(amount(chosenData.sales[item.key]), money),
    detail: `${pct(amount(chosenData.sales[item.key]), amount(chosenData.sales.totalSale))?.toFixed(1) ?? '—'}% of sales`,
    icon: 'sales', tone: 'sales',
  }));
  if (channelFilter) kpis[0].detail = `${channelDefs.find(item => item.key === channelFilter)?.label} · ${contribution(salesCurrent, amount(chosenData.sales.totalSale))}`;
  if (mode === 'both') kpis.forEach(item => { item.detail += ` · ${report.singleDatePeriod.label}: ${item.label === 'Total Sales' ? format(salesValue(day), money) : item.label === 'Total Purchase' ? format(sectionTotal(day, 'purchases', 'totalPurchase'), money) : item.label === 'Purchase Return' ? format(sectionTotal(day, 'purchaseReturns', 'totalPurchaseReturn'), money) : item.label === 'Total Wastage' ? format(sectionTotal(day, 'wastage', 'totalWastage'), money) : item.label === 'Cancellation Returns' ? format(cancelTotal(day), money) : format(amount(day.otherData.items.find(row => row.name === item.label)?.amount), money)}`; });
  const makeCompare = (title, section, colorIndex) => {
    const dataRows = periods[0].data[section]?.items ?? [];
    const names = dataRows.map(item => item.name).filter(name => !categoryFilter || name === categoryFilter);
    const sorted = names.sort((a, b) => {
      const value = name => periods[0].data[section].items.find(item => item.name === name)?.amount ?? 0;
      return options.sortDirection === 'asc' ? value(a) - value(b) : value(b) - value(a);
    });
    const limit = options.categoryLimit === 'all' ? sorted.length : Number(options.categoryLimit) || 10;
    return { ...chart(title, money, periodLabels, sorted.slice(0, limit).map(name => point(name, ...periods.map(period =>
      amount(period.data[section]?.items?.find(item => item.name === name)?.amount))))), seriesColors: periods.map((_, i) => i ? 2 : colorIndex), showContribution: true,
      note: `${categoryFilter ? `Filtered to ${categoryFilter}. ` : ''}${options.sortDirection === 'asc' ? 'Ascending' : 'Descending'} order · up to ${limit} categories. Period values are shown separately.`, onPointClick: options.onCategorySelect };
  };
  const salesItems = channelDefs.filter(item => !channelFilter || item.key === channelFilter);
  const salesRows = salesItems.map(item => point(item.label, ...periods.map(period => amount(period.data.sales[item.key]))));
  const purchaseDonut = chosenData.purchases.items.filter(item => item.amount > 0 && (!categoryFilter || item.name === categoryFilter)).map(item => point(item.name, item.amount));
  const returnDonut = chosenData.purchaseReturns.items.filter(item => item.amount > 0 && (!categoryFilter || item.name === categoryFilter)).map(item => point(item.name, item.amount));
  const wasteDonut = chosenData.wastage.items.filter(item => item.amount > 0 && (!categoryFilter || item.name === categoryFilter)).map(item => point(item.name, item.amount));
  const salesDonut = salesItems.map(item => point(item.label, amount(chosenData.sales[item.key])));
  const cancellations = ['cancellationZomato', 'cancellationSwiggy'];
  const cancellationRows = cancellations.flatMap(section => (periods[0].data[section]?.items ?? []).map(item => ({ section, item })))
    .map(({ section, item }) => point(`${section === 'cancellationZomato' ? 'Zomato' : 'Swiggy'} · ${item.name}`,
      ...periods.map(period => amount(period.data[section]?.items?.find(row => row.name === item.name)?.amount))));
  const insights = [];
  const topOf = (data, section) => [...(data?.[section]?.items ?? [])].sort((a, b) => amount(b.amount) - amount(a.amount))[0];
  const highestPurchase = topOf(chosenData, 'purchases');
  const highestPurchaseReturn = topOf(chosenData, 'purchaseReturns');
  const highestWaste = topOf(chosenData, 'wastage');
  const highestZomato = topOf(chosenData, 'cancellationZomato');
  const highestSwiggy = topOf(chosenData, 'cancellationSwiggy');
  const topSale = [...channelDefs].sort((a, b) => amount(chosenData.sales[b.key]) - amount(chosenData.sales[a.key]))[0];
  if (topSale && amount(chosenData.sales[topSale.key]) > 0) insights.push({ tone: 'positive', label: 'Leading sales channel', title: topSale.label, detail: `${format(chosenData.sales[topSale.key], money)} · ${pct(chosenData.sales[topSale.key], chosenData.sales.totalSale).toFixed(1)}% of sales` });
  if (highestPurchase?.amount > 0) insights.push({ tone: 'neutral', label: 'Highest purchase category', title: highestPurchase.name, detail: format(highestPurchase.amount, money) });
  if (highestPurchaseReturn?.amount > 0) insights.push({ tone: 'neutral', label: 'Highest purchase return category', title: highestPurchaseReturn.name, detail: format(highestPurchaseReturn.amount, money) });
  if (highestWaste?.amount > 0) insights.push({ tone: 'negative', label: 'Highest wastage category', title: highestWaste.name, detail: format(highestWaste.amount, money) });
  if (highestZomato?.amount > 0) insights.push({ tone: 'negative', label: 'Top Zomato cancellation reason', title: highestZomato.name, detail: format(highestZomato.amount, money) });
  if (highestSwiggy?.amount > 0) insights.push({ tone: 'negative', label: 'Top Swiggy cancellation reason', title: highestSwiggy.name, detail: format(highestSwiggy.amount, money) });
  const zeroWaste = (chosenData.wastage.items ?? []).filter(item => amount(item.amount) === 0).length;
  if (zeroWaste) insights.push({ tone: 'neutral', label: 'Zero wastage values', title: `${zeroWaste} categories`, detail: 'Zero values are shown as returned by the current API.' });
  const transferIn = other('Transfer In'), transferOut = other('Transfer Out');
  if (transferIn || transferOut) insights.push({ tone: 'neutral', label: 'Transfer activity', title: `In ${format(transferIn, money)} · Out ${format(transferOut, money)}`, detail: 'Displayed separately; values are not netted.' });
  const pending = other('Sale Challan Pending');
  if (pending > 0) insights.push({ tone: 'negative', label: 'Pending sale challan', title: format(pending, money), detail: `${report.singleDatePeriod.label} is shown separately from month total.` });
  const checks = [
    ['Sales channels', channelDefs.reduce((sum, item) => sum + amount(chosenData.sales[item.key]), 0), amount(chosenData.sales.totalSale)],
    ['Purchases', chosenData.purchases.items.reduce((sum, item) => sum + amount(item.amount), 0), amount(chosenData.purchases.totalPurchase)],
    ['Purchase returns', chosenData.purchaseReturns.items.reduce((sum, item) => sum + amount(item.amount), 0), amount(chosenData.purchaseReturns.totalPurchaseReturn)],
    ['Wastage', chosenData.wastage.items.reduce((sum, item) => sum + amount(item.amount), 0), amount(chosenData.wastage.totalWastage)],
  ].map(([label, actual, total]) => ({ label, actual, total, ok: Math.abs(actual - total) < 0.02 }));
  return [
    { ...chart('Sales channel distribution', money, ['Sales'], salesDonut, 'donut'), seriesColors: salesItems.map(item => item.color), kpis, channelKpis, note: `${periods[0].label} · Share is calculated against total sales.`, onPointClick: options.onSalesChannelSelect },
    { ...chart('Sales channel comparison', money, periodLabels, salesRows), showContribution: true, note: 'Month-to-date and selected-date values are separate reporting periods.', onPointClick: options.onSalesChannelSelect },
    { ...chart('Sales composition', money, ['Sales'], salesDonut, 'treemap'), seriesColors: salesItems.map(item => item.color), note: 'Each tile is sized by its contribution to the selected period sales total.', onPointClick: options.onSalesChannelSelect },
    makeCompare('Purchase by category', 'purchases', 7),
    { ...chart('Purchase distribution', money, ['Purchase'], purchaseDonut, 'donut'), seriesColors: purchaseDonut.map((_, i) => 12 + (i % 6)), note: 'Share of the recorded purchase total.', onPointClick: options.onCategorySelect },
    makeCompare('Purchase return by category', 'purchaseReturns', 8),
    { ...chart('Purchase return distribution', money, ['Purchase return'], returnDonut, 'donut'), seriesColors: returnDonut.map((_, i) => 8 + (i % 4)), note: 'Purchase returns remain separate from sales returns.', onPointClick: options.onCategorySelect },
    makeCompare('Wastage by category', 'wastage', 9),
    { ...chart('Wastage distribution', money, ['Wastage'], wasteDonut, 'donut'), seriesColors: wasteDonut.map((_, i) => 18 + (i % 6)), note: 'Share of recorded wastage value; no wastage-to-sales ratio is inferred.', onPointClick: options.onCategorySelect },
    ...cancellations.map((section, index) => {
      const items = chosenData[section]?.items ?? [];
      return { ...chart(`${index === 0 ? 'Zomato' : 'Swiggy'} cancellation distribution`, money, ['Cancellation'], items.filter(item => item.amount > 0).map(item => point(item.name, item.amount)), 'donut'), seriesColors: items.map((_, i) => index === 0 ? 10 + i % 2 : 6 + i % 2), note: 'Share of this platform’s recorded cancellation return total.' };
    }),
    { ...chart('Cancellation reasons by platform', money, periodLabels, cancellationRows), showContribution: true, note: 'Reasons retain their source platform labels.' },
    { ...chart('Transfer in vs transfer out', money, periodLabels, ['Transfer In', 'Transfer Out'].map(name => point(name, ...periods.map(period => amount(period.data.otherData.items.find(item => item.name === name)?.amount))))), showContribution: false, note: 'Transfer values remain separate and are not netted.' },
    { ...chart('Other operational values', money, periodLabels, chosenData.otherData.items.filter(item => !['Transfer In', 'Transfer Out'].includes(item.name)).map(item => point(item.name, ...periods.map(period => amount(period.data.otherData.items.find(row => row.name === item.name)?.amount))))), note: 'Each category is shown independently. No combined total is calculated.' },
    { type: 'insights', title: 'Operational audit insights', unit: money, labels: [], rows: [], insights },
    { type: 'validation', title: 'Data validation', unit: money, checks, note: 'Section checks compare subtotals with detail rows. The API does not expose a completeness flag, so zero responses are not asserted as confirmed no-activity.' },
  ].map(model => ({ ...model, animate: true }));
}

function salesDetailCharts(report, options = {}) {
  const channels = ['Ala Carte Sale', 'Zomato Sale', 'Swiggy Sale'];
  const channelColors = { 'Ala Carte Sale': 4, 'Zomato Sale': 6, 'Swiggy Sale': 5 };
  const totals = new Map((report.channelTotals ?? []).map(row => [row.channel, Number(row.finalAmount)]));
  const channelRows = channels.filter(name => totals.has(name) && Number.isFinite(totals.get(name)))
    .map(name => point(name, totals.get(name)));
  const daily = [...(report.dailyTotals ?? [])]
    .filter(row => row.date && Number.isFinite(Number(row.finalAmount)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const dailyMap = new Map(daily.map(row => [row.date, Number(row.finalAmount)]));
  const dailyRows = [];
  for (let cursor = Date.parse(`${report.startDate}T00:00:00Z`), end = Date.parse(`${report.endDate}T00:00:00Z`); cursor <= end; cursor += 86400000) {
    const date = new Date(cursor).toISOString().slice(0, 10);
    dailyRows.push(point(date, dailyMap.has(date) ? dailyMap.get(date) : null));
  }
  const highestDay = [...daily].sort((a, b) => b.finalAmount - a.finalAmount)[0];
  const lowestDay = [...daily].filter(row => row.finalAmount > 0).sort((a, b) => a.finalAmount - b.finalAmount)[0];
  const bestChannel = [...channelRows].sort((a, b) => b.values[0] - a.values[0])[0];
  const total = channelRows.reduce((sum, row) => sum + row.values[0], 0);
  const insights = [
    highestDay && { tone: 'positive', label: 'Highest sales day', title: highestDay.date, detail: format(highestDay.finalAmount, money) },
    lowestDay && { tone: 'neutral', label: 'Lowest positive sales day', title: lowestDay.date, detail: format(lowestDay.finalAmount, money) },
    bestChannel && { tone: 'positive', label: report.channel === 'all' ? 'Leading sales channel' : 'Selected sales channel', title: bestChannel.label, detail: `${format(bestChannel.values[0], money)} · ${total > 0 ? (bestChannel.values[0] / total * 100).toFixed(1) : '0.0'}% of filtered channel total` },
  ].filter(Boolean);
  const chartChannels = [...channelRows].sort((a, b) => b.values[0] - a.values[0]);
  const chartColors = chartChannels.map(row => channelColors[row.label] ?? 0);
  return [
    { ...chart('Daily sales trend · Final Amount', money, ['Final Amount'], dailyRows, 'line'),
      wide: true, note: `${report.startDate} to ${report.endDate} · Each point is the recorded daily Final Amount.` },
    { ...chart('Sales channel comparison', money, ['Final Amount'], chartChannels), type: 'bar', seriesColors: chartColors,
      showContribution: true, note: 'Ranked by Final Amount. Hover for value and share of the filtered channel total.', onPointClick: options.onChannelSelect },
    { ...chart('Sales channel distribution', money, ['Final Amount'], chartChannels, 'donut'), seriesColors: chartColors,
      note: 'Share and actual Final Amount for each returned sales channel.', onPointClick: options.onChannelSelect },
    { type: 'insights', title: 'Sales highlights', unit: money, labels: [], rows: [], context: 'Calculated from the filtered daily and channel totals.', insights },
  ].map(model => ({ ...model, animate: true }));
}

export function reportCharts(id, report, options = {}) {
  if (!report) return [];
  const rows = report.rows ?? [];
  if (id === 'sales-return') return salesReturnCharts(report, options);
  if (id === 'purchase-return') return purchaseReturnCharts(report, options);
  if (id === 'production-detail') return productionDetailCharts(report, options);
  if (id === 'wastage-detail') return wastageDetailCharts(report, options);
  if (id === 'transfer-in'||id==='transfer-out') return transferDetailCharts(report,{...options,direction:id==='transfer-in'?'in':'out'});
  if (id === 'sales-summary-yoy') return salesSummaryAnalytics(report, options);
  if (id === 'sales-challan') return salesChallanCharts(rows);
  if (['purchase-detail','opening-stock','consumption-detail'].includes(id)) return detailLedgerCharts(id,rows);
  if (id === 'variance') return stockVarianceCharts(rows);
  if (Object.hasOwn(ledgerCharts, id)) return ledgerReportCharts(id, rows);
  switch (id) {
    case 'daily-yoy':
      return dailyYoYCharts(report, rows);
    case 'matrix':
      return channelMatrixCharts(report, options.channel);
    case 'outlet-channel-yoy':
      return outletChannelAnalytics(report,options);
    case 'sales-summary-yoy': {
      const outlets = rows.filter(row => !['TTL', 'Total'].includes(row.name));
      const charts = (id === 'sales-summary-yoy' ? ['sales', 'bills', 'apc', 'dailySales'] : ['sales', 'bills', 'apc']).filter(metric => !options.section || options.section === 'all' || options.section === metric)
        .map(metric => chart({ sales: 'Sales by outlet', bills: 'Bills by outlet', apc: 'Average bill value by outlet', dailySales: 'Average daily sales by outlet' }[metric],
          metric === 'bills' ? 'Bills' : money, periodLabels, outlets.map(row => point(row.name, ...['current', 'previous'].map(period =>
              row.values?.[metric]?.[period]?.total ?? row[period]?.[metric]?.total)))));
      if (id === 'sales-summary-yoy' && (!options.section || ['all', 'sales'].includes(options.section))) {
        charts.push(signedComparison('Sales growth by outlet', '%', 'Sales growth',
          top(outlets, row => row.values?.sales?.growth?.total).map(row => point(row.name, row.values.sales.growth.total)),
          'Current sales compared with prior sales. Outlets with a zero prior baseline are omitted.'));
      }
      if (id === 'outlet-channel-yoy') charts.push(chart('Current sales by outlet and channel', money,
        ['Shop', 'Restaurant', 'Swiggy', 'Zomato'], outlets.map(row => point(row.name,
          ...['shop', 'resto', 'swiggy', 'zomato'].map(channel => row.current?.sales?.[channel]))), 'stacked'));
      if (id === 'sales-summary-yoy' && (!options.section || ['all', 'sales'].includes(options.section))) {
        charts.push(chart('Share of sales by outlet', '%', periodLabels, outlets.map(row => point(row.name,
          row.values?.sales?.currentShare?.total, row.values?.sales?.previousShare?.total))));
      }
      return charts;
    }
    case 'product-yoy':
      return productYoYDashboardCharts(report, rows, options);
    case 'outlet-summary':
      return outletSummaryCharts(report,options);
    case 'outlet-wastage':
      return [
        ranked('Wastage cost by outlet', money, 'Recorded cost', report.outlets ?? [], 'locationName', 'purchaseAmount'),
        ranked('Wastage cost by reason', money, 'Recorded cost', rows, 'remarks', 'purchaseAmount'),
        ranked('Products with the highest wastage cost', money, 'Recorded cost', rows, 'product', 'purchaseAmount'),
      ];
    case 'factory-returns':
      return [
        ranked('Returns to factory by sending outlet', money, 'Recorded cost', report.outlets ?? [], 'locationName', 'amount'),
        ranked('Products with the highest factory return cost', money, 'Recorded cost', rows, 'product', 'amount'),
      ];
    case 'factory-recycle':
      return factoryRecycleCharts(report, options);
    case 'wastage-detail':
      return wastageDetailCharts(report, options);
    case 'factory-summary':
      return [
        {...chart('Daily sale vs purchase by department',money,['Daily sale','Daily purchase'],rows.map(row=>point(row.name,row.dailySale,row.dailyPurchase))),seriesColors:[0,6]},
        {...chart('Daily wastage vs recycling',money,['Daily wastage','Daily recycle'],rows.map(row=>point(row.name,row.dailyWastage,row.dailyRecycle))),seriesColors:[7,5]},
        {...chart('Monthly sales by department',money,['Month-to-date sales'],[...rows].sort((a,b)=>b.sale-a.sale).map(row=>point(row.name,row.sale)))},
        {...chart('Monthly purchases by department',money,['Month-to-date purchases'],[...rows].sort((a,b)=>b.purchase-a.purchase).map(row=>point(row.name,row.purchase)))},
        {...chart('Monthly wastage and recycling by department',money,['Wastage','Recycling'],[...rows].sort((a,b)=>(b.wastage+b.recycle)-(a.wastage+a.recycle)).map(row=>point(row.name,row.wastage,row.recycle)),'stacked'),seriesColors:[7,5]},
        {...chart('Purchase as a share of sales','%',['Purchase %'],[...rows].sort((a,b)=>(b.purchasePct??-Infinity)-(a.purchasePct??-Infinity)).map(row=>point(row.name,row.purchasePct)))},
        {...chart('Wastage as a share of sales','%',['Wastage %'],[...rows].sort((a,b)=>(b.wastagePct??-Infinity)-(a.wastagePct??-Infinity)).map(row=>point(row.name,row.wastagePct)))},
        {...chart('Wastage plus recycling as a share of sales','%',['Wastage + recycle %'],[...rows].sort((a,b)=>(b.lossPct??-Infinity)-(a.lossPct??-Infinity)).map(row=>point(row.name,row.lossPct))),note:'Uses the report formula (wastage + recycling) / sales.'},
        {...chart('Daily vs month-to-date performance',money,['Selected day','Month to date'],rows.map(row=>point(row.name,row.dailySale,row.sale))),wide:true,note:`Daily values are for ${report.date}; month-to-date values run from ${report.startDate} through ${report.date}.`},
      ].map(model=>({...model,animate:true}));
    case 'food-cost': {
      const sections = report.sections.filter(section => options.section === section.id ||
        (section.id !== 'combined' && (!options.section || options.section === 'all')));
      const points = sections.map(section => point(section.title, section.rows.find(row => row.key === 'actual')?.percent,
        section.rows.find(row => row.key === 'ideal')?.percent));
      if (!options.section || ['all', 'summary'].includes(options.section)) {
        points.push(point('Overall', report.summary.find(row => row.key === 'actual')?.percent, report.targets.grand));
      }
      const activeSections=(report.sections||[]).filter(section=>options.section==='grand'?false:(options.section==='all'||!options.section?section.id!=='combined':section.id===options.section));
      const actualAmounts=activeSections.map(section=>point(section.title,section.rows.find(row=>row.key==='actual')?.amount));
      const salesAmounts=activeSections.map(section=>point(section.title,section.sale));
      const componentAmounts=activeSections.flatMap(section=>section.rows.filter(row=>row.kind==='detail'&&!row.key.startsWith('sale')&&Number.isFinite(row.amount)).map(row=>point(`${section.title} · ${row.label}`,row.amount)));
      const averageAmounts=activeSections.map(section=>point(section.title,section.rows.find(row=>row.key==='actual')?.average));
      const charts=[
        chart('Food cost versus target', '%', ['Actual', 'Target'], points),
        signedComparison('Food cost above or below target', 'pp', 'Actual minus target',
          points.filter(row => row.values.every(Number.isFinite))
            .map(row => point(row.label, row.values[0] - row.values[1])),
          'Positive values indicate the cost ran over target. Categories without a measured cost are omitted.'),
        {...chart('Food cost composition by section',money,['Actual cost'],actualAmounts.filter(row=>Number.isFinite(row.values[0])),'donut'),showContribution:true,note:'Uses the report actual cost amount for each section.'},
        {...chart('Sales contribution by section',money,['Recorded sales'],salesAmounts.filter(row=>Number.isFinite(row.values[0])),'donut'),showContribution:true},
        {...chart('Section cost components',money,['Recorded amount'],componentAmounts,'bar'),wide:true,note:'Shows detail rows only. Subtotals and grand totals are omitted to avoid double counting.'},
        {...chart('Average actual cost per day',money,['Average / day'],averageAmounts.filter(row=>Number.isFinite(row.values[0])))},
      ];
      if(options.section==='all'||options.section==='grand'||!options.section){
        const summaryActual=report.summary.find(row=>row.key==='actual');
        if(Number.isFinite(summaryActual?.amount))charts.push({...chart('Grand actual cost summary',money,['Actual amount'],[point(summaryActual.label,summaryActual.amount)]),note:'Report grand actual amount, shown separately from section totals.'});
      }
      return charts.map(model=>({...model,animate:true}));
    }
    case 'variance':
      return stockVarianceCharts(rows);
    case 'audit':
      return operationalAuditCharts(report, options);
    case 'complaints': {
      const reasons = new Map();
      for (const [index, platform] of ['zomato', 'swiggy'].entries()) {
        for (const row of report[platform]?.rows ?? []) {
          const values = reasons.get(row.category) ?? [0, 0];
          values[index] = row.mtd;
          reasons.set(row.category, values);
        }
      }
      return [
        chart('Month-to-date complaint reasons by platform', 'Complaints', ['Zomato', 'Swiggy'],
          [...reasons].sort((a, b) => (b[1][0] + b[1][1]) - (a[1][0] + a[1][1]))
            .filter(([, values]) => values.some(Boolean)).map(([label, values]) => point(label, ...values)), 'stacked'),
        chart('Selected-day complaints by reason', 'Complaints', ['Complaints'],
          [...report.totalSummary.rows].sort((a, b) => b.day - a.day).filter(row => row.day > 0)
            .map(row => point(row.category, row.day))),
      ];
    }
    case 'sales-detail':
      return salesDetailCharts(report, options);
    case 'daily-purchase':
    case 'monthly-purchase': {
      if (id === 'monthly-purchase') return monthlyPurchaseAnalytics(report, options);
      if(id==='daily-purchase'&&report.metric==='rate')return dailyPurchaseAnalytics(report,options);
      const product = rows.find(row => row.id === (options.selectedProductId ?? options.productId)) ?? rows[0];
      if (!product) return [];
      const unit = report.metric === 'quantity' ? product.unit : report.metric === 'rate' ? `INR / ${product.unit}` : money;
      const period = id === 'monthly-purchase' ? 'Monthly' : 'Daily';
      const title = `${period} ${{ rate: 'purchase rate', quantity: 'purchase quantity', amount: 'purchase spend' }[report.metric]}`;
      return [{ ...chart(`${title} · ${[product.product, product.locationName].filter(Boolean).join(' · ')}`, unit, [report.metric === 'rate' ? 'Maximum recorded rate' : report.metric === 'amount' ? 'Amount' : 'Quantity'],
        report.dates.map(date => point(date, product.buckets[date] ?? null)), 'line'),
        note: report.metric === 'rate' ? 'Each point is the maximum recorded purchase rate for this product, unit, and period.' : undefined }];
    }
    default:
      return [];
  }
}
