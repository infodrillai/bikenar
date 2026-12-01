const sales = ['SaleHeader', 'SaleDetail'];
const purchases = ['PurchaseHeader', 'PurchaseDetail'];
const purchaseReturns = ['PurchaseReturnHeader', 'PurchaseReturnDetail'];
const transfers = ['StockTransferHeader', 'StockTransferDetail'];
const journals = ['StockJournalHeader', 'StockJournalDetail'];
const physical = ['PhysicalStockHeader', 'PhysicalStockDetail'];
const saleReturns = ['SaleReturnHeader', 'SaleReturnDetail'];
const challans = ['SaleChallanHeader', 'SaleChallanDetail'];
const productMasters = ['ProductMaster', 'ProductGroupMaster', 'SubGroupMaster', 'UnitMaster'];
const voucherDates = 'Select an outlet and a voucher date. Just date reads one day. As of date starts on the first of the month and includes the selected day.';
const voucherGrouping = 'Join headers and lines by SerialNumber. Look up the outlet, product, group, subgroup and unit. Keep each voucher line and apply the group and search filters.';
const quantityMapping = ['Final quantity', 'Source Quantity × conversion factor from the saved product mapping. Unmatched or conflicting mappings keep the source quantity and unit. A factor-1 mapping with inconsistent units also preserves the source unit.'];
const unitTotal = ['Quantity totals', 'Sum final quantities separately for each final unit.'];
const recordedAmounts = 'The quantity conversion does not change recorded rates, taxes or money.';
const channelSplit = 'Classify from TPChannel (Swiggy, then Zomato) and VchIDPrefix (ending in R → Resto, otherwise Shop).';
const alaCarteSplit = 'Classify from TPChannel (Swiggy, then Zomato, with remaining sales grouped as Ala Carte).';
const salesAmount = ['Sales', 'Sum SaleDetail.FinalSaleAmount.'];
const bills = ['Bills', 'Count distinct SaleHeader.SerialNumber within each query group.'];
const apc = ['APC / average bill value', 'Aggregate sales ÷ aggregate bill count.'];
const change = ['Difference', 'Current period value − previous period value.'];
const journalDetail = (endpoint, type, includesRetail = false) => ({
  endpoint,
  sources: [...journals, ...productMasters, 'LocationMaster'],
  filters: `${voucherDates} Keep journal detail rows with JournalType = ${type}.`,
  processing: voucherGrouping,
  calculations: [
    ['Purchase value', 'Recorded StockJournalDetail.PRateValue. The total is the sum of those line values.'],
    ...(includesRetail ? [['Sale value', 'Recorded StockJournalDetail.SRateValue. The total is the sum of those line values.']] : []),
    quantityMapping,
    unitTotal,
  ],
  notes: includesRetail
    ? [recordedAmounts, 'Remarks use nonblank detail remarks, then header narration. The Data column combines the Excel date serial and the product group.']
    : [recordedAmounts, 'This view displays purchase value and quantity.'],
});

const transferDetail = (direction) => {
  const incoming = direction === 'in';
  return {
    endpoint: `transfer-${direction}-detail`,
    sources: [...transfers, ...productMasters, 'LocationMaster'],
    filters: `${voucherDates} ${incoming
      ? 'The outlet filter matches ToLocationID. The optional source matches FromLocationID.'
      : 'The outlet filter matches FromLocationID. The optional destination matches ToLocationID.'}`,
    processing: 'Join header and detail by SerialNumber. Resolve both outlet names and keep each matching transfer line, including its original group. Apply the group and text filters.',
    calculations: [
      ['Purchase rate and amount', 'Use StockTransferDetail.PurchaseCost and the recorded PCostAmount. Total amount = sum of PCostAmount.'],
      quantityMapping,
      unitTotal,
    ],
    notes: [recordedAmounts, 'Remarks use nonblank detail remarks, then header narration.'],
  };
};

const purchasePivot = (monthly) => ({
  endpoint: monthly ? 'monthly-purchase' : 'daily-purchase',
  sources: [...purchases, ...productMasters, 'LocationMaster'],
  filters: 'Use the inclusive start and end dates and selected outlets. Exclude deleted purchase headers and details. Apply product group and search filters.',
  processing: monthly
    ? 'Join by SerialNumber and pivot voucher dates into calendar months. Keep separate rows for each product, source unit and outlet.'
    : 'Join by SerialNumber and pivot voucher dates into daily columns. Combine selected outlets by product and source unit.',
  calculations: [
    [monthly ? 'Monthly rate' : 'Daily rate', 'Maximum PurchaseDetail.PurchaseCost in the cell. Grand Total is the maximum observed cost over the entire filtered range.'],
    ...(!monthly ? [
      ['Quantity', 'Sum PurchaseDetail.Quantity for the day and across the range.'],
      ['Purchase amount', 'Sum PurchaseDetail.ItemValue for the day and across the range.'],
    ] : []),
  ],
  notes: ['Missing dates or months stay blank. The date range limits what is included in partial months. The maximum range is 731 days.'],
});

export const reportMethodology = {
  matrix: { endpoint: 'channel-matrix' },
  'daily-yoy': { endpoint: 'daily-sales-yoy' },
  'product-yoy': { endpoint: 'product-sales-yoy' },
  variance: {
    endpoint: 'stock-variance',
    sources: [...sales, ...purchases, ...purchaseReturns, ...transfers, ...journals, ...physical, ...productMasters, 'LocationMaster'],
    filters: 'Use the selected outlets and voucher date window. Just date uses only the end date. Apply the product group and text filters to the result.',
    processing: 'Sum quantities by ProductID and join to the product catalog. Direction comes from the transfer header. Journal types 73, 235 and 238 supply production, consumption and wastage. Consolidated view converts and groups saved product variants.',
    calculations: [
      ['Total inflow', 'Opening + purchases + transfer in + production.'],
      ['Total outflow', 'Ala Carte sales + Swiggy sales + Zomato sales + sale challan + transfer out + purchase returns + wastage + staff + consumption.'],
      ['System closing quantity', 'Total inflow − total outflow.'],
      ['Physical quantity and variance', 'Physical quantity = sum of PhysicalStockDetail.Quantity in the window. Variance = physical quantity − system closing quantity. Positive is surplus, negative is shortage.'],
    ],
    notes: ['Opening quantity, sale challan and staff are initialized to zero in this report. A date range with multiple physical counts sums those count lines.'],
  },
  audit: {
    endpoint: 'operational-audit',
    sources: [...sales, ...purchases, ...purchaseReturns, ...journals, 'StockTransferHeader', 'SaleReturnHeader', 'SaleChallanHeader', 'ProductMaster', 'ProductGroupMaster', 'CancellationReasonMaster', 'LocationMaster'],
    filters: 'Query two windows for the selected outlets. The month column uses the full selected calendar month, and the day column uses the selected date.',
    processing: `Join transaction lines by SerialNumber. ${channelSplit} Group purchases, returns and wastage by the report’s product group list. Classify Swiggy and Zomato cancellations using reason IDs, reason names and remarks.`,
    calculations: [
      salesAmount,
      ['Purchases and purchase returns', 'Sum ItemValue independently from the corresponding detail tables.'],
      ['Wastage', 'Sum StockJournalDetail.SRateValue for JournalType 238.'],
      ['Cancelled amount', 'Sum Quantity × InputRate on matching cancellation or void lines, using ProductMaster.StandardSalePrice if InputRate is zero or missing.'],
      ['Other data', 'Transfers sum StockTransferHeader.SRateTotal by direction. Sale returns and challans sum the corresponding header BillAmount.'],
      ['% of sales', 'Row amount ÷ total sales for its displayed period × 100.'],
    ],
    notes: ['Miscellaneous and staff are zero in this report. Some optional source queries fall back to zero when unavailable.'],
  },
  complaints: {
    endpoint: 'complaint-summary',
    sources: ['AggregatorComplaints', 'LocationMaster'],
    filters: 'Use the selected outlet and exact complaint date for the day column. Query the requested start and end dates inclusively for the monthly column.',
    processing: 'Group complaints by aggregator and category. Match Swiggy and Zomato to the report’s eight standard categories, with zero for missing combinations.',
    calculations: [
      ['Category count', 'Sum AggregatorComplaints.ComplaintCount for the aggregator, category and date window.'],
      ['Aggregator and combined totals', 'Add the displayed categories for each aggregator. Combined count = Swiggy + Zomato.'],
    ],
    notes: ['Only the displayed aggregators and categories contribute to the totals.'],
  },
  'sales-detail': {
    endpoint: 'sales-detail',
    sources: [...sales, ...productMasters, 'LocationMaster', 'CustomerMaster'],
    filters: `${voucherDates} Filter by channel, product group and search text.`,
    processing: `${voucherGrouping} ${alaCarteSplit} Join customer by CustomerID. The table uses server-side pagination.`,
    calculations: [
      ['Amount and tax', 'Amount = SaleDetail.FinalSaleAmount. Tax Amt = SaleDetail.TaxAmount.'],
      ['Final amount', 'If SaleDetail.IncludeInRate = 1, subtract Tax Amt from Amount. Otherwise use Amount as recorded.'],
      quantityMapping,
      ['Totals', 'Sum Amount, Tax Amt and Final Amount across the filtered lines.'],
    ],
    notes: ['The Excel export includes all matching lines. Data Month and Data combine the Excel date serial (month start or voucher date), sales channel and reporting product name.'],
  },
  'sales-challan': {
    endpoint: 'sales-challan-detail',
    sources: [...challans, ...productMasters, 'LocationMaster', 'CustomerMaster'],
    filters: voucherDates,
    processing: `${voucherGrouping} Join CustomerMaster by CustomerID.`,
    calculations: [
      ['Amount', 'Recorded SaleChallanDetail.FinalSaleAmount, including source tax and adjustments. Total = sum of recorded line amounts.'],
      quantityMapping, unitTotal,
    ],
    notes: [recordedAmounts, 'Remarks prefer detail remarks, then header remarks or narration.'],
  },
  'sales-return': {
    endpoint: 'sales-return-detail',
    sources: [...saleReturns, ...productMasters, 'LocationMaster', 'CustomerMaster'],
    filters: voucherDates,
    processing: `${voucherGrouping} Join CustomerMaster by CustomerID.`,
    calculations: [
      ['Rate and amount', 'Use the recorded SaleReturnDetail.SaleRate and FinalSaleAmount. Total = sum of the recorded return amounts.'],
      quantityMapping, unitTotal,
    ],
    notes: [recordedAmounts],
  },
  'purchase-detail': {
    endpoint: 'purchase-detail',
    sources: [...purchases, ...productMasters, 'LocationMaster', 'AccountMaster'],
    filters: `${voucherDates} Exclude deleted headers and detail lines.`,
    processing: `${voucherGrouping} Resolve the supplier via PurchaseHeader.AccountID.`,
    calculations: [
      ['Amount and tax', 'Amount = PurchaseDetail.ItemValue. Tax Amt = PurchaseDetail.TaxAmount.'],
      ['Final amount', 'Amount − Tax Amt. Totals sum the corresponding filtered line values.'],
      quantityMapping, unitTotal,
    ],
    notes: [recordedAmounts],
  },
  'purchase-return': {
    endpoint: 'purchase-return-detail',
    sources: [...purchaseReturns, ...productMasters, 'LocationMaster', 'AccountMaster'],
    filters: `${voucherDates} Exclude deleted headers and detail lines.`,
    processing: `${voucherGrouping} Resolve the supplier via PurchaseReturnHeader.AccountID.`,
    calculations: [
      ['Rate and amount', 'Use the recorded PurchaseReturnDetail.PurchaseCost and ItemValue. Total = sum of recorded ItemValue.'],
      quantityMapping, unitTotal,
    ],
    notes: [recordedAmounts, 'Remarks use nonblank detail remarks, then header narration. When both are empty, remarks stay blank.'],
  },
  'opening-stock': {
    endpoint: 'opening-stock-detail',
    sources: [...physical, ...productMasters, 'LocationMaster'],
    filters: 'Read physical stock vouchers for the selected outlet on exactly the selected count date.',
    processing: voucherGrouping,
    calculations: [
      ['Quantity and amount', 'Use the recorded PhysicalStockDetail.Quantity and PCostAmount. Total amount = sum of recorded PCostAmount.'],
      quantityMapping, unitTotal,
    ],
    notes: ['This is a snapshot of recorded physical counts. Choose the previous month-end count date when using it as a monthly opening balance.'],
  },
  'production-detail': journalDetail('production-detail', 73),
  'consumption-detail': journalDetail('consumption-detail', 235),
  'wastage-detail': journalDetail('wastage-detail', 238, true),
  'outlet-wastage': {
    endpoint: 'outlet-wastage',
    sources: [...journals, ...productMasters, 'LocationMaster'],
    filters: `${voucherDates} Keep journal detail rows with JournalType = 238.`,
    processing: 'Join by SerialNumber, then group the original voucher lines by outlet. Use detail remarks first, then narration, then No Reason.',
    calculations: [
      ['Cost and retail values', 'Purchase amount = PRateValue. Sale amount = SRateValue. Sale rate = SellingRate.'],
      ['Outlet and grand totals', 'Sum source Quantity, PRateValue and SRateValue independently at each level.'],
    ],
    notes: ['Quantity totals combine source units to match the report layout.'],
  },
  'factory-recycle': {
    endpoint: 'factory-recycle',
    sources: [...transfers, 'WarehouseMaster', 'ProductMaster', 'ProductGroupMaster', 'UnitMaster'],
    filters: 'Query Factory-to-Factory transfers (both LocationIDs = 19) for the selected day or month through that day. Include destination warehouses 10 (Recycle) and 11 (Wastage).',
    processing: 'Join by SerialNumber. Prefer detail warehouse IDs, falling back to header IDs. Group voucher lines by day and destination.',
    calculations: [
      ['Source values', 'Use StockTransferDetail.Quantity, SaleRate, SRateAmount and PCostAmount as recorded.'],
      ['Daily subtotals and grand total', 'Sum quantity, sale amount and purchase amount independently for each destination and across both destinations.'],
    ],
    notes: ['Quantity totals combine source units. Display and Excel round values to two decimals.'],
  },
  'factory-summary': {
    endpoint: 'factory-summary',
    sources: [...sales, ...purchases, ...transfers],
    filters: 'Use the selected date and month through that date, at Factory (19) and Retail Store Balupar (23). Exclude deleted purchase lines and headers, and transfers within the same location and warehouse.',
    processing: 'Assign events to First Floor (6), Bakery (12), Dispatch + Second/Third Floor (3, 7, 8), Packing (4, 13) or Store (5). In movements mode, include dispatch and receipt transfers alongside invoices. Both modes include transfers to Recycle (10) and Wastage (11) as losses of the source department.',
    calculations: [
      ['Sale and purchase', 'Sum FinalSaleAmount for sale invoices and ItemValue for purchase invoices. Movements mode adds outgoing SRateAmount to sales and incoming PCostAmount to purchases.'],
      ['Wastage and recycle', 'Sum PCostAmount by loss destination. Daily amounts use only the selected date. Monthly amounts use all included days.'],
      ['Monthly percentages', 'Divide purchases, wastage, or (wastage + recycle) respectively by monthly sales, then multiply by 100.'],
      ['Total daily wastage %', 'Total daily wastage ÷ total daily sales × 100.'],
    ],
    notes: ['Unassigned warehouses are excluded and disclosed. Zero sales leave ratios blank. The loss target is 0.50%. The department mapping was inferred from warehouse IDs.'],
  },
  'outlet-summary': {
    endpoint: 'outlet-summary',
    sources: [...sales, ...journals, ...transfers],
    filters: 'Read month-to-date records through the selected date for the selected supported outlets (15, 17, 18, 20, 21, 22). The daily column uses the selected day alone.',
    processing: 'Join each voucher header to its lines by SerialNumber and group amount totals by outlet and voucher date. Include journal type 238 and transfers from the outlet to Factory (19).',
    calculations: [
      salesAmount,
      ['Wastage and PRR', 'Wastage = sum of StockJournalDetail.PRateValue. PRR (factory returns) = sum of StockTransferDetail.PCostAmount.'],
      ['Combined loss', 'Wastage + PRR for the respective day or month.'],
      ['Percentages', 'Divide wastage or combined loss by sales for the same period and multiply by 100. The total row divides summed losses by summed sales.'],
    ],
    notes: ['A zero sales denominator leaves the ratio blank. The target is 0.50%.'],
  },
  'food-cost': {
    endpoint: 'food-cost',
    sources: [...sales, ...saleReturns, ...purchases, ...purchaseReturns, ...transfers, ...journals, ...physical, 'ProductMaster', 'ProductGroupMaster', 'SubGroupMaster', 'LocationMaster'],
    filters: 'Use month-to-date movements at the selected outlets. Use the previous month’s last day for opening physical counts and the cutoff date for closing physical counts. Exclude deleted purchase and purchase-return headers and lines.',
    processing: 'Group recorded amounts by product group and subgroup into Restaurant & Chat, Sweets & Savouries, Trading & Hampers, and Packing Material. Classify Factory/Balupar (19/23) receipts as purchases and shipments back as returns. Classify outgoing transfers to warehouse 9 as staff before checking for returns.',
    calculations: [
      ['Recorded values', 'Sales and sale returns use FinalSaleAmount. Purchase invoices and purchase returns use ItemValue. Physical stock and transfers use PCostAmount. Wastage uses type-238 journal PRateValue.'],
      ['Actual cost', 'Opening + purchases/factory receipts + transfer in − transfer out − returns − staff − miscellaneous − wastage − closing. Sales returns are displayed separately.'],
      ['Cost % and daily average', 'Cost % = amount ÷ section sales × 100. Average = amount ÷ elapsed calendar days. Packaging and grand summaries use combined food sales for percentages.'],
      ['Ideal and difference', 'Ideal amount = sales base × target % ÷ 100. Difference = ideal amount − actual cost. Grand actual = combined food actual + packaging actual.'],
    ],
    notes: [
      'Restaurant & Chat includes snacks, dine-in, beverages and raw materials. Bakery, sweets and packaged namkeen roll into Sweets & Savouries. Hamper’s and Packing groups roll into Trading & Hampers. Packing Material has its own section.',
      'Missing opening or closing counts at any included outlet leave actuals blank. Unclassified products are excluded and disclosed. Miscellaneous is unconfigured, and stock-adjustment journals are excluded.',
      'Ideal targets are editable. The default percentages are 39% for Restaurant & Chat, 73.02% for Sweets & Savouries, 68.10% for Trading & Hampers, 4.24% for Packing Material and 65.88% overall.',
    ],
  },
  'daily-purchase': purchasePivot(false),
  'monthly-purchase': purchasePivot(true),
  'outlet-channel-yoy': {
    endpoint: 'outlet-channel-yoy',
    sources: sales,
    filters: 'Compare a selected day or month-to-date with the matching prior-year period. Include selected supported outlets (15–22), with only online channels at Factory (19).',
    processing: `Join by SerialNumber and group by outlet, day and channel. ${channelSplit} Offline = Shop + Resto. Online = Swiggy + Zomato. Grand Total adds Offline and Online.`,
    calculations: [salesAmount, bills, apc, ['Change %', '(Current − previous) ÷ current × 100.']],
    notes: ['The percentage uses the current value as its denominator. It is blank when that value is zero. Total APC uses aggregate sales and bills.'],
  },
  'sales-summary-yoy': {
    endpoint: 'sales-summary-yoy',
    sources: sales,
    filters: 'Compare the current month through the selected date with the full corresponding prior-year month or matching days. Use the selected supported outlets (15–22), with online sales only at Factory (19).',
    processing: `Join by SerialNumber and group by outlet, day and channel. ${channelSplit} Roll up Offline, Online and Grand Total within the selected scope.`,
    calculations: [
      salesAmount, bills, apc,
      ['Average sales per day', 'Period sales ÷ calendar days in that period.'],
      change,
      ['Growth %', '(Current − previous) ÷ previous × 100.'],
      ['Contribution and change', 'Divide each outlet’s value by the corresponding overall channel value × 100. For APC, this is an index against overall weighted APC. Contribution change = current share − previous share in percentage points.'],
    ],
    notes: ['Unavailable percentages stay blank. The latest recorded current-period date shows database coverage.'],
  },
  'transfer-in': transferDetail('in'),
  'transfer-out': transferDetail('out'),
  'factory-returns': {
    endpoint: 'factory-returns',
    sources: [...transfers, ...productMasters, 'LocationMaster'],
    filters: `${voucherDates} Keep transfers to Factory (ToLocationID = 19) and exclude Factory-to-Factory transfers.`,
    processing: 'Join by SerialNumber and group the original transfer lines by sending outlet. Missing remarks display No Reason.',
    calculations: [
      ['Purchase rate and amount', 'Use StockTransferDetail.PurchaseCost and PCostAmount as recorded.'],
      ['Outlet and grand totals', 'Sum source Quantity and PCostAmount independently at each level.'],
    ],
    notes: ['Quantity totals combine source units to match the report layout.'],
  },
};
