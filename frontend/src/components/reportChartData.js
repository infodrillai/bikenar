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

function productYoYCharts(report, rows, unit) {
  const units = productQuantityUnits(rows);
  const selectedUnit = units.includes(unit) ? unit : units[0];
  if (!selectedUnit) return [];
  const products = rows.filter(row => row.unit === selectedUnit);
  const periods = ['current', 'previous'];
  const labels = periods.map(period =>
    report.columnGroups?.find(group => group.key === period)?.label ?? (period === 'current' ? 'Current' : 'Previous'));
  const net = (current, previous) => Number((current - previous).toFixed(6));
  const comparable = products.flatMap(row => {
    const values = periods.map(period => row.buckets?.[period]?.[0]);
    return values.every(Number.isFinite) ? [{ label: row.productName, values, change: net(...values) }] : [];
  });
  const totals = periods.map((_, index) => comparable.length
    ? comparable.reduce((sum, row) => sum + row.values[index], 0) : null);
  const change = comparable.length ? net(...totals) : null;
  const rate = totals[1] > 0 ? change / totals[1] * 100 : null;
  const active = comparable.filter(row => row.values.some(value => value !== 0));
  const gains = active.filter(row => row.change > 0).sort((a, b) => b.change - a.change);
  const declines = active.filter(row => row.change < 0).sort((a, b) => a.change - b.change);
  const drivers = [...gains.slice(0, 5), ...declines.slice(0, 5).reverse()];
  const channelTotals = ['À la carte', 'Swiggy', 'Zomato'].map((label, index) => point(label, ...periods.map(period => {
    const values = products.map(row => row.buckets?.[period]?.[index + 1]).filter(Number.isFinite);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  })));
  const totalsByDate = new Map();
  for (const { buckets } of products) {
    for (const [date, values] of Object.entries(buckets ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(values?.[0])) {
        totalsByDate.set(date, (totalsByDate.get(date) ?? 0) + values[0]);
      }
    }
  }
  const cutoffs = [report.currentEnd, report.previousEnd];
  const days = Math.max(0, ...cutoffs.map(date => Number(date?.slice(-2)) || 0));
  const running = [0, 0];
  const pace = Array.from({ length: days }, (_, index) => {
    const day = String(index + 1);
    return point(day, ...cutoffs.map((end, period) => {
      const date = end && `${end.slice(0, 8)}${day.padStart(2, '0')}`;
      const value = date && date <= end ? totalsByDate.get(date) : null;
      return Number.isFinite(value) ? (running[period] += value) : null;
    }));
  });
  const signed = (value, unit) => `${value > 0 ? '+' : ''}${format(value, unit)}`;
  const quantity = value => Number.isFinite(value) ? `${format(value, selectedUnit)} ${selectedUnit}` : '—';
  const kpis = [
    { label: 'Current quantity', value: quantity(totals[0]), detail: `${quantity(totals[1])} in ${labels[1]}` },
    { label: 'YoY quantity change', value: Number.isFinite(change) ? `${signed(change, selectedUnit)} ${selectedUnit}` : '—',
      detail: rate === null ? 'Percentage requires positive prior quantity' : `${signed(rate, '%')} versus ${labels[1]}` },
    { label: 'Products gaining / declining', value: `${gains.length} / ${declines.length}`,
      detail: `${active.length - gains.length - declines.length} unchanged out of ${active.length} products with nonzero quantity` },
  ];
  return [
    { ...chart('Cumulative quantity by day', selectedUnit, labels, pace, 'line'), wide: true,
      xLabel: 'Day of month', note: 'Running totals for the selected date ranges. Gaps mark days without recorded quantities.',
      kpis, kpiNote: cutoffs.every(Boolean) && cutoffs[0].slice(-2) !== cutoffs[1].slice(-2)
        ? 'The selected periods cover different numbers of days. Use Same days for a matched comparison.' : undefined },
    { ...chart('Quantity by sales channel', selectedUnit, labels, channelTotals),
      note: 'Compare period totals for À la carte, Swiggy, and Zomato.' },
    signedComparison('Biggest product gains and declines', selectedUnit, 'Current minus previous',
      drivers.map(row => point(row.label, row.change)), 'Up to five gains and five declines, measured in quantity.'),
  ];
}

export const productQuantityUnits = rows => [...new Set(rows.map(row => row.unit).filter(Boolean))].sort();

export function reportCharts(id, report, options = {}) {
  if (!report) return [];
  const rows = report.rows ?? [];
  if (Object.hasOwn(ledgerCharts, id)) return ledgerReportCharts(id, rows);
  switch (id) {
    case 'daily-yoy':
      return dailyYoYCharts(report, rows);
    case 'matrix':
      return channelMatrixCharts(report, options.channel);
    case 'outlet-channel-yoy':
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
      return productYoYCharts(report, rows, options.unit);
    case 'outlet-summary': {
      const losses = [...rows].sort((a, b) => (b.wastage + b.prr) - (a.wastage + a.prr));
      return [
        chart('Month-to-date outlet losses', money, ['Wastage', 'Returns to factory'],
          losses.map(row => point(row.name, row.wastage, row.prr)), 'stacked'),
        {
          ...signedComparison('Outlet loss rate above or below target', 'pp', 'Loss rate minus target',
            top(rows, row => row.lossPct).map(row => point(row.name, row.lossPct - report.targetPct))),
          note: 'Positive values are above target. Outlets without a sales baseline are omitted.',
        },
      ];
    }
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
      return [
        chart('Recycle and wastage by day', money, ['Recycle', 'Wastage'],
          (report.days ?? []).map(day => point(day.date, day.sections.find(x => x.name === 'Recycle')?.purchaseAmount,
            day.sections.find(x => x.name === 'Wastage')?.purchaseAmount)), 'line'),
        ranked('Wastage cost by source warehouse', money, 'Recorded cost',
          rows.filter(row => row.toWarehouse === 'Wastage'), 'fromWarehouse', 'purchaseAmount'),
        ranked('Recycled cost by source warehouse', money, 'Recorded cost',
          rows.filter(row => row.toWarehouse === 'Recycle'), 'fromWarehouse', 'purchaseAmount'),
      ];
    case 'factory-summary':
      return [
        chart('Month-to-date wastage and recycle by department', money, ['Wastage', 'Recycle'],
          [...rows].sort((a, b) => (b.wastage + b.recycle) - (a.wastage + a.recycle))
            .map(row => point(row.name, row.wastage, row.recycle)), 'stacked'),
        chart('Month-to-date sales and purchases by department', money, ['Sales', 'Purchases'],
          rows.map(row => point(row.name, row.sale, row.purchase))),
      ];
    case 'food-cost': {
      const sections = report.sections.filter(section => options.section === section.id ||
        (section.id !== 'combined' && (!options.section || options.section === 'all')));
      const points = sections.map(section => point(section.title, section.rows.find(row => row.key === 'actual')?.percent,
        section.rows.find(row => row.key === 'ideal')?.percent));
      if (!options.section || ['all', 'summary'].includes(options.section)) {
        points.push(point('Overall', report.summary.find(row => row.key === 'actual')?.percent, report.targets.grand));
      }
      return [
        chart('Food cost versus target', '%', ['Actual', 'Target'], points),
        signedComparison('Food cost above or below target', 'pp', 'Actual minus target',
          points.filter(row => row.values.every(Number.isFinite))
            .map(row => point(row.label, row.values[0] - row.values[1])),
          'Positive values indicate the cost ran over target. Categories without a measured cost are omitted.'),
      ];
    }
    case 'variance':
      return byUnit(rows, row => row.unit, (items, unit) => signedComparison('Largest stock discrepancies', unit, 'Physical minus expected',
        top(items.filter(row => row.varianceQty !== 0), row => row.varianceQty)
          .map(row => point(row.productName ?? row.product, row.varianceQty)),
        'Up to 10 products, ranked by discrepancy size. Negative values indicate shortages.'));
    case 'audit': {
      const metrics = [
        ['Sales', 'sales', 'totalSale'], ['Purchases', 'purchases', 'totalPurchase'],
        ['Purchase returns', 'purchaseReturns', 'totalPurchaseReturn'], ['Wastage', 'wastage', 'totalWastage'],
      ];
      const month = report.mtdPeriod?.data;
      return [
        chart('Operational audit totals', money, ['Month to date', 'Selected day'],
          metrics.map(([label, key, field]) => point(label, month?.[key]?.[field],
            report.singleDatePeriod?.data?.[key]?.[field]))),
        ranked('Month-to-date wastage by product group', money, 'Wastage at sale value',
          month?.wastage?.items ?? [], 'name', 'amount'),
        chart('Month-to-date cancellation value by platform', money, ['Cancelled value'], [
          point('Swiggy', month?.cancellationSwiggy?.totalSwiggyCancel),
          point('Zomato', month?.cancellationZomato?.totalZomatoCancel),
        ]),
      ];
    }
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
      return [chart('Sales by date', money, ['Final amount'], daily(report.dailyTotals ?? [], 'finalAmount'), 'line'),
        ranked('Sales by channel', money, 'Final sales amount', report.channelTotals ?? [], 'channel', 'finalAmount')];
    case 'daily-purchase':
    case 'monthly-purchase': {
      const product = rows.find(row => row.id === options.productId) ?? rows[0];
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
