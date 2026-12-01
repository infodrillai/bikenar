const saleHeader = [
  ['SerialNumber', 'decimal(18,4)', 'Inner join to SaleDetail.SerialNumber.'],
  ['VoucherDate', 'smalldatetime', 'Select the two period windows and derive the calendar date.'],
  ['LocationID', 'smallint', 'Match the selected outlet IDs.'],
  ['TPChannel', 'nvarchar(50)', 'Identify Swiggy or Zomato by case-insensitive substring checks.'],
];
const detailSerial = ['SerialNumber', 'decimal(18,4)', 'Join the transaction line to its sale header.'];
const locationColumns = ['dbo.LocationMaster', [
  ['LocationID', 'smallint', 'Look up and order the selected outlet names. Also identifies rows in the outlet selector.'],
  ['LocationName', 'nvarchar(100)', 'Display the outlet name in the selector, report and workbook.'],
  ['IsActive', 'bit', 'The shared outlet selector includes records where this value is 1.'],
  ['CompanyName', 'nvarchar(75)', 'Returned by the shared outlet selector endpoint.'],
  ['LocationCode', 'nvarchar(3)', 'Returned by the shared outlet selector endpoint.'],
  ['CityID', 'int', 'Returned by the shared outlet selector endpoint.'],
]];
const productColumns = [
  ['dbo.ProductMaster', [
    ['ProductID', 'nvarchar(4)', 'Identify each catalog product and associate its aggregated sales.'],
    ['ProductName', 'nvarchar(50), nullable', 'Display the source name and match it against the saved product mapping.'],
    ['ProductGroupID', 'int', 'Left join to ProductGroupMaster.ProductGroupID.'],
    ['SubGroupID', 'int', 'Left join to SubGroupMaster.SubGroupID.'],
    ['UnitID', 'smallint', 'Left join to UnitMaster.UnitID to get the catalog unit.'],
  ]],
  ['dbo.ProductGroupMaster', [
    ['ProductGroupID', 'int', 'Match ProductMaster.ProductGroupID.'],
    ['ProductGroupName', 'nvarchar(50)', 'Source reporting group. Missing group becomes Other and the _1 suffix is removed.'],
  ]],
  ['dbo.SubGroupMaster', [
    ['SubGroupID', 'int', 'Match ProductMaster.SubGroupID.'],
    ['SubGroupName', 'nvarchar(50)', 'Source reporting subgroup. Missing subgroup becomes General.'],
  ]],
  ['dbo.UnitMaster', [
    ['UnitID', 'smallint', 'Match ProductMaster.UnitID.'],
    ['UnitName', 'nvarchar(20)', 'Catalog unit. KG and KGS become KG. PCS, PAC and NOS become NOS. Missing units become NOS.'],
  ]],
];

const aggregatorRules = [
  ['1', "LOWER(h.TPChannel) LIKE '%swiggy%'", 'Swiggy'],
  ['2', "LOWER(h.TPChannel) LIKE '%zomato%'", 'Zomato'],
];
const dailyChannels = [
  ...aggregatorRules,
  ['3', "LOWER(h.VchIDPrefix) LIKE '%r'", 'Resto'],
  ['4', 'ELSE', 'Shop'],
];
const productChannels = [...aggregatorRules, ['3', 'ELSE', 'Ala Carte']];

function salesQuery({ columns, caseSql, aggregates, groups }) {
  return `WITH Sales AS (
  SELECT
    ${columns},
    CONVERT(char(10), h.VoucherDate, 23) AS [date],
    CASE
      WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'swiggy'
      WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'zomato'
      ${caseSql}
    END AS channel
  FROM dbo.SaleHeader AS h
  INNER JOIN dbo.SaleDetail AS d ON h.SerialNumber = d.SerialNumber
  WHERE ((h.VoucherDate >= @currentStart AND h.VoucherDate < @currentEnd)
      OR (h.VoucherDate >= @previousStart AND h.VoucherDate < @previousEnd))
    AND h.LocationID = @locationId
)
SELECT ${groups}, ${aggregates}
FROM Sales
GROUP BY ${groups};`;
}

const catalogQuery = `SELECT p.ProductID, p.ProductName,
  ISNULL(pg.ProductGroupName, 'Other') AS [Group],
  ISNULL(sg.SubGroupName, 'General') AS SubGroup,
  CASE
    WHEN UPPER(u.UnitName) IN ('KG', 'KGS') THEN 'KG'
    WHEN UPPER(u.UnitName) IN ('PCS', 'PAC', 'NOS') THEN 'NOS'
    ELSE ISNULL(u.UnitName, 'NOS')
  END AS Unit
FROM dbo.ProductMaster AS p
LEFT JOIN dbo.ProductGroupMaster AS pg ON p.ProductGroupID = pg.ProductGroupID
LEFT JOIN dbo.SubGroupMaster AS sg ON p.SubGroupID = sg.SubGroupID
LEFT JOIN dbo.UnitMaster AS u ON p.UnitID = u.UnitID;`;

const outletInput = ['locationId', 'Outlet ID, comma-separated outlet IDs or all for unrestricted access. If omitted for unrestricted requests, the report uses outlet ID 15.'];
const cutoffInput = ['date', 'Required cutoff date in YYYY-MM-DD format.'];
const modeInput = ['mode', 'full (default) uses the entire comparison month. matched ends at the same day number, capped at the comparison month’s last day.'];
const chooseDates = ['Set the periods', 'Read the selected outlets and cutoff. Choose Full previous month or Same days for the comparison period.'];

export const yoyMethodology = {
  'daily-yoy': {
    retrieval: [
      chooseDates,
      ['Join SQL rows', 'Join SaleHeader and SaleDetail by SerialNumber and filter on voucher date and outlet.'],
      ['Aggregate by day', 'Assign one channel. Sum FinalSaleAmount and count distinct bill serials per day and channel.'],
      ['Build the comparison', 'Align calendar days and calculate totals, differences and averages. Use the result in the table, charts and Excel.'],
    ],
    sourceColumns: [
      ['dbo.SaleHeader', [...saleHeader,
        ['VchIDPrefix', 'nvarchar(15)', 'After the aggregator checks, an R suffix assigns the bill to Resto.'],
      ]],
      ['dbo.SaleDetail', [detailSerial,
        ['FinalSaleAmount', 'decimal(34,12), nullable', 'Recorded sales amount on each line. SQL SUM ignores NULL values.'],
      ]],
      locationColumns,
    ],
    queries: [['View the daily sales and bill SQL for one outlet', salesQuery({
      columns: 'h.SerialNumber, d.FinalSaleAmount',
      caseSql: "WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'resto'\n      ELSE 'shop'",
      groups: '[date], channel',
      aggregates: 'SUM(FinalSaleAmount) AS sales,\n  COUNT(DISTINCT SerialNumber) AS bills',
    })]],
    channels: dailyChannels,
    channelNote: 'A joined bill falls into one of four channels. Total adds Shop, Resto, Swiggy and Zomato.',
    formulaRows: [
      ['Daily sales', 'SUM(SaleDetail.FinalSaleAmount) per calendar date and channel. A null aggregate becomes zero.'],
      ['Daily bills', 'COUNT(DISTINCT SaleHeader.SerialNumber) per calendar date and channel after joining details. Multiple lines on one bill count once.'],
      ['Total channel', 'Add Shop, Resto, Swiggy and Zomato for each day and measure.'],
      ['Period total', 'Sum the daily values for each channel and measure across its period.'],
      ['Average per day', 'Period total sales or bills ÷ included calendar days. Use each period’s own day count, even when records are missing.'],
      ['Average bill value', 'Period total sales ÷ period total bills in the same channel. Zero bills return 0. The Total column uses total sales and total bills.'],
      ['Difference (Δ)', 'Current − previous. This applies independently to each aligned day, each period total, average per day and average bill value.'],
    ],
    calculationTitle: 'Date alignment and calculation flow',
    calculationFlow: [
      ['Align day numbers', 'Compare the first day with the first day, the second with the second, and so on. The dates may fall on different weekdays.'],
      ['Fill the table', 'Create rows through the longer of the two calendar months. Missing records or values outside a cutoff contribute zero.'],
      ['Summarize each period', 'Add the daily sales and bills. Calculate the two averages using calendar days and total bill counts respectively.'],
      ['Subtract', 'Show current minus previous for each daily row and footer measure.'],
    ],
    layout: 'The 35-column data grid has 12 current-period columns, 12 comparison-period columns and 11 difference columns. Each period shows Date, weekday, five sales columns and five bill columns. The difference block uses calendar day number and the same sales and bill channels. A date with no calendar equivalent, such as 29 February in a non-leap year, displays a dash for date and weekday. The average bill value footer uses only the sales-side columns.',
    coverage: 'Latest recorded sale is the latest current-period voucher date returned by the grouped query. currentRecordedDays counts the distinct returned current dates. The selected cutoff and the latest recorded date can differ.',
    exampleCaption: 'Illustrative totals for one channel in Same days mode, 10 days per period',
    exampleHeaders: ['Measure', 'Current', 'Previous', 'Difference'],
    exampleRows: [
      ['Sale', '₹12,000', '₹9,000', '₹3,000'],
      ['Bills', '40', '30', '10'],
      ['Average daily sales', '₹1,200', '₹900', '₹300'],
      ['Average daily bills', '4', '3', '1'],
      ['Average bill value', '₹300', '₹300', '₹0'],
    ],
    exampleNote: 'The current period’s average bill value is ₹12,000 ÷ 40 = ₹300. The previous period’s is ₹9,000 ÷ 30 = ₹300. Sales increased by ₹3,000 while the average bill value stayed the same.',
    outputs: [
      ['Charts', 'Daily lines use the Total channel for sales and bills. Dates outside the range or with no returned records are gaps. The cumulative line sums recorded sales through each plotted day. Difference charts subtract only when both periods have a recorded value for the aligned day.'],
      ['Excel', 'The export regenerates the selected report as the Daily Sales YoY worksheet. It preserves the daily and footer calculations and freezes the date and weekday columns and first four rows. Numeric cells show two decimals, with zero shown as a dash.'],
    ],
    inputs: [outletInput, cutoffInput, modeInput,
      ['previousYear', 'Optional comparison year supported by the API. Defaults to cutoff year − 1. Explicit values must be integers from 1900 through the year before the cutoff. The browser uses the default.'],
    ],
  },

  'product-yoy': {
    retrieval: [
      chooseDates,
      ['Read the catalog', 'Read all ProductMaster records and look up group, subgroup and unit. Retain products with zero sales.'],
      ['Read sales quantities', 'Join sales by SerialNumber. Group Quantity by ProductID, voucher date and channel.'],
      ['Build product rows', 'Use source rows or apply saved variant factors, then total quantities by day and period for the table, charts and Excel.'],
    ],
    sourceColumns: [
      ['dbo.SaleHeader', saleHeader],
      ['dbo.SaleDetail', [detailSerial,
        ['ProductID', 'nvarchar(4)', 'Group transactions by source product and associate them with catalog products.'],
        ['Quantity', 'decimal(13,3)', 'Sum the recorded quantity by product, date and channel.'],
      ]],
      ...productColumns,
      locationColumns,
    ],
    queries: [
      ['View the product catalog SQL', catalogQuery],
      ['View the product sales quantity SQL for one outlet', salesQuery({
        columns: 'd.ProductID, d.Quantity',
        caseSql: "ELSE 'alaCarte'",
        groups: 'ProductID, [date], channel',
        aggregates: 'SUM(Quantity) AS quantity',
      })],
    ],
    channels: productChannels,
    channelNote: 'Ala Carte combines every remaining sale, including shop and restaurant transactions. Total adds Ala Carte, Swiggy and Zomato.',
    formulaRows: [
      ['Source quantity', 'SUM(SaleDetail.Quantity) per source ProductID, calendar date and channel.'],
      ['Converted quantity', 'Source quantity × the saved factor for that source variant. Separate view and unmatched or conflicting mappings use factor 1.'],
      ['Daily quantity', 'Sum the quantities of the variants assigned to this reporting row for the date and channel. Total adds the three sales channels for the same row and date.'],
      ['Period quantity', 'Sum the reporting row’s quantities across included dates for each period and channel, using the same conversion factors as the daily values.'],
      ['Difference', 'Current period quantity − previous period quantity, separately for Total and each channel.'],
      ['Quantity change % (chart KPI)', 'For the selected chart unit, (current quantity − previous quantity) ÷ previous quantity × 100. A previous quantity at or below zero leaves the percentage unavailable.'],
    ],
    calculationTitle: 'Product mapping and quantity flow',
    calculationFlow: [
      ['Identify the source product', 'Read ProductID, source product name and catalog unit. Match the source name against the mapping in Consolidated view.'],
      ['Choose the reporting identity', 'Group mapped variants by canonical product, unit, group and subgroup. Keep other products under their own ProductID.'],
      ['Apply the factor', 'Multiply sales quantity for each variant by its own factor before adding its daily and period buckets.'],
      ['Compare the periods', 'For the resulting row and unit, subtract the previous period from the current period across Total and all three channels.'],
    ],
    layout: 'Group, Sub Group, Product Name and Unit are followed by Difference, Current Month and Previous Month blocks. Daily blocks follow in descending day-number order, with current before previous for each day. Only valid calendar dates get columns. Each block has Total, Ala Carte Sale, Swiggy Sale and Zomato Sale. Unrecorded or excluded dates display zero. The service rounds each bucket and difference to six decimal places, and each difference is calculated before rounding the displayed buckets.',
    coverage: 'Latest recorded sale is the latest current-period date returned by the SQL query for the selected outlets, before product filters and mapping are applied. A zero for a particular product can coexist with recent outlet sales.',
    exampleCaption: 'Illustrative consolidated row, with 6 pieces per carton',
    exampleHeaders: ['Source variant', 'Factor to NOS', 'Current sale quantity', 'Previous sale quantity'],
    exampleRows: [
      ['6-piece carton', '6', '2 cartons × 6 = 12 NOS', '1 carton × 6 = 6 NOS'],
      ['Single piece', '1', '3 pieces × 1 = 3 NOS', '4 pieces × 1 = 4 NOS'],
      ['Reporting total', '', '15 NOS', '10 NOS'],
    ],
    exampleNote: 'Both variants map to the same reporting product and unit in this example. The total difference is 15 − 10 = 5 NOS. With only this row in the chart’s selected unit, the change KPI is 5 ÷ 10 × 100 = 50%.',
    outputs: [
      ['Charts', 'Charts sum only rows in the selected quantity unit. The cumulative chart adds units recorded each day and leaves gaps when no buckets were recorded. Channel bars sum each period’s quantities by channel. The driver chart ranks up to five gains and five declines by absolute quantity change within their respective groups. The gain and decline counts use rows with nonzero quantity in either period.'],
      ['Excel', 'The Product Sales Qty YoY worksheet exports all matching rows, including products outside the current 50-row screen page and all daily columns. The chart unit selector changes only the charts. Excel freezes the four product identity columns and first four rows, displays two decimals, and shows zero as a dash.'],
    ],
    inputs: [outletInput, cutoffInput, modeInput,
      ['view', 'consolidated (default) applies the saved product mapping. separate uses individual source products and catalog units.'],
      ['group', 'Match a group exactly after case and whitespace normalization, or send all. The browser starts on Bakery.'],
      ['search', 'Case-insensitive text match against reporting product, group, subgroup, source product names and source ProductIDs. A matching variant keeps its entire consolidated row.'],
    ],
  },
};
