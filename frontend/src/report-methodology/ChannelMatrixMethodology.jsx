import DocumentationTable from './DocumentationTable';
import MethodologyFlow from './MethodologyFlow';

const sourceColumns = [
  ['dbo.SaleHeader', [
    ['SerialNumber', 'decimal(18,4)', 'Join to SaleDetail.SerialNumber and count distinct bills in each channel.'],
    ['VoucherDate', 'smalldatetime', 'Apply the start and end of each period.'],
    ['LocationID', 'smallint', 'Restrict sales to the requested outlet IDs.'],
    ['TPChannel', 'nvarchar(50)', 'Identify Swiggy and Zomato.'],
    ['VchIDPrefix', 'nvarchar(15)', 'Identify Other Online and Resto after the aggregator checks.'],
  ]],
  ['dbo.SaleDetail', [
    ['SerialNumber', 'decimal(18,4)', 'Join each line to its sale header.'],
    ['FinalSaleAmount', 'decimal(34,12), nullable', 'Sum recorded line sales. SQL SUM ignores individual NULL values.'],
    ['DiscountFinal', 'decimal(14,3)', 'Sum recorded line discounts.'],
  ]],
  ['dbo.LocationMaster', [
    ['LocationID', 'smallint', 'Look up the report outlet names, order them by ID and populate the selector.'],
    ['LocationName', 'nvarchar(100)', 'Display the outlet name in the selector, report and workbook.'],
    ['IsActive', 'bit', 'The outlet selector endpoint reads records with IsActive = 1.'],
    ['CompanyName', 'nvarchar(75)', 'Returned by the shared outlet selector endpoint.'],
    ['LocationCode', 'nvarchar(3)', 'Returned by the shared outlet selector endpoint.'],
    ['CityID', 'int', 'Returned by the shared outlet selector endpoint.'],
  ]],
];

const channelRules = [
  ['1', 'LOWER(SaleHeader.TPChannel) LIKE \'%swiggy%\'', 'Swiggy', 'Online'],
  ['2', 'LOWER(SaleHeader.TPChannel) LIKE \'%zomato%\'', 'Zomato', 'Online'],
  ['3', 'LOWER(SaleHeader.VchIDPrefix) LIKE \'%on%\'', 'Other Online', 'Online'],
  ['4', 'LOWER(SaleHeader.VchIDPrefix) LIKE \'%r\'', 'Resto', 'Offline'],
  ['5', 'ELSE', 'Shop', 'Offline'],
];

const metrics = [
  ['Sale', 'sales', 'SUM(SaleDetail.FinalSaleAmount).'],
  ['Discount', 'discounts', 'SUM(SaleDetail.DiscountFinal).'],
  ['Disc % Age', 'discountPcts', 'Discount ÷ Sale × 100. A zero sale value returns 0%.'],
  ['No Bill', 'bills', 'COUNT(DISTINCT SaleHeader.SerialNumber) after the join. A bill with multiple lines counts once per channel.'],
  ['APC', 'apc', 'Sale ÷ No Bill. The matrix measures average sales per bill. Zero bills return 0.'],
  ['Growth % Age', 'growth', '(Comparison-period Sale − base-period Sale) ÷ base-period Sale × 100. Zero base-period Sale returns 0%.'],
];

const defaultComparisons = [
  ['August → September (MoM)', '1–31 Aug 2026', '1–30 Sep 2026'],
  ['September (YoY)', '1–30 Sep 2025', '1–30 Sep 2026'],
  ['September → October (MoM)', '1–30 Sep 2026', '1–19 Oct 2026'],
  ['October (YoY)', '1–31 Oct 2025', '1–19 Oct 2026'],
];

const example = [
  ['Shop', '₹1,000', '₹100', '10'],
  ['Resto', '₹500', '₹25', '5'],
  ['Offline subtotal', '₹1,500', '₹125', '15'],
  ['Swiggy', '₹300', '₹30', '3'],
  ['Zomato', '₹200', '₹10', '2'],
  ['Other Online (included in subtotal)', '₹100', '₹5', '1'],
  ['Online subtotal', '₹600', '₹45', '6'],
  ['Grand Total', '₹2,100', '₹170', '21'],
];

const representativeQuery = `WITH ClassifiedSales AS (
  SELECT
    CASE
      WHEN LOWER(h.TPChannel) LIKE '%swiggy%' THEN 'Swiggy'
      WHEN LOWER(h.TPChannel) LIKE '%zomato%' THEN 'Zomato'
      WHEN LOWER(h.VchIDPrefix) LIKE '%on%' THEN 'Other Online'
      WHEN LOWER(h.VchIDPrefix) LIKE '%r' THEN 'Resto'
      ELSE 'Shop'
    END AS Channel,
    h.SerialNumber,
    d.FinalSaleAmount,
    d.DiscountFinal
  FROM dbo.SaleHeader AS h
  INNER JOIN dbo.SaleDetail AS d ON h.SerialNumber = d.SerialNumber
  WHERE h.VoucherDate >= @startDate
    AND h.VoucherDate <= @endDate
    AND h.LocationID = @locationId
)
SELECT Channel,
  COUNT(DISTINCT SerialNumber) AS billCount,
  SUM(FinalSaleAmount) AS saleAmount,
  SUM(DiscountFinal) AS discountAmount
FROM ClassifiedSales
GROUP BY Channel;`;

export default function ChannelMatrixMethodology({ endpoint }) {
  const api = `/api/reports/${endpoint}`;
  return <>
    <section aria-labelledby="matrix-data-flow">
      <h2 id="matrix-data-flow">Data retrieval and aggregation</h2>
      <MethodologyFlow steps={[
        ['Choose inputs', 'Use the selected outlets and the start and end dates of each period.'],
        ['Read SQL Server', 'In FR8HODB, join SaleHeader to SaleDetail by SerialNumber and apply the outlet and voucher date filters.'],
        ['Aggregate by channel', 'Classify each bill, then sum sales and discounts and count distinct bill serials.'],
        ['Build the matrix', 'Add subtotals and calculate ratios in the API. The table, charts and Excel render the results.'],
      ]} />
      <p>Date-only inputs run from <code>00:00:00</code> on the first day through <code>23:59:59</code> on the last day, inclusive. Each period is queried independently. Explicit outlet IDs filter <code>SaleHeader.LocationID</code>. For unrestricted users, <strong>All outlets</strong> omits that SQL filter. <strong>All allowed outlets</strong> sends the allowed IDs available in the selector.</p>
      <p>The inner join requires at least one detail line. The aggregation uses the recorded line amounts, with date and outlet as its transaction filters. A missing channel or a null aggregate is displayed as zero.</p>
    </section>

    <section aria-labelledby="matrix-source-columns">
      <h2 id="matrix-source-columns">SQL tables and columns</h2>
      <p>Column types are from the local FR8HODB schema. <code>LocationMaster</code> supplies outlet names through a separate lookup and active outlets through the selector endpoint. The sales query filters by <code>SaleHeader.LocationID</code> directly.</p>
      {sourceColumns.map(([table, rows]) => <DocumentationTable key={table} caption={<code>{table}</code>}
        headers={['Column', 'SQL type', 'Use in the report']}
        rows={rows.map(([column, type, use]) => [column, <code key={column}>{type}</code>, use])} />)}
      <details className="report-methodology-query">
        <summary>View the aggregation SQL for one outlet</summary>
        <p>This equivalent query shows the single-outlet case. Multiple outlets use an <code>IN</code> list of bound IDs.</p>
        <pre tabIndex={0} aria-label="Matrix aggregation SQL"><code>{representativeQuery}</code></pre>
      </details>
    </section>

    <section aria-labelledby="matrix-channel-rules">
      <h2 id="matrix-channel-rules">Channel classification</h2>
      <p>SQL checks these conditions in order and uses the first match. The two text columns are lowercased for matching.</p>
      <DocumentationTable caption="Channel rules in evaluation order" headers={['Priority', 'SQL condition', 'Channel', 'Subtotal']}
        rows={channelRules.map(([priority, condition, channel, group]) => [priority, <code key={priority}>{condition}</code>, channel, group])} />
      <p>The table and workbook include <strong>Other Online</strong> within the Online and Grand Total rows. Online can therefore exceed the sum of the displayed Swiggy and Zomato rows.</p>
    </section>

    <section aria-labelledby="matrix-formulas">
      <h2 id="matrix-formulas">Matrix fields and formulas</h2>
      <DocumentationTable caption="Displayed metrics and API fields" headers={['Report field', 'API field', 'Calculation']}
        rows={metrics.map(([label, key, formula]) => [label, <code key={key}>{key}</code>, formula])} />
      <p>For Sale, Discount and No Bill, <strong>Offline</strong> adds Shop and Resto. <strong>Online</strong> adds Swiggy, Zomato and Other Online. <strong>Grand Total</strong> adds Offline and Online. For each subtotal, recompute Discount % from its total discounts and sales, and APC from its total sales and bills. Growth uses the same row’s sales from both periods.</p>
      <p>Each metric in <code>periods[].data</code> and each object in <code>growthComparisons[].growth</code> uses the same row keys <code>shop</code>, <code>resto</code>, <code>ttlOffline</code>, <code>swiggy</code>, <code>zomato</code>, <code>ttlOnline</code> and <code>grandTotal</code>.</p>
    </section>

    <section aria-labelledby="matrix-growth-flow">
      <h2 id="matrix-growth-flow">Growth comparison flow</h2>
      <MethodologyFlow steps={[
        ['Pick two periods', 'Use the earlier-listed period as the base and the next period as the comparison, or use the explicit pair supplied to the API.'],
        ['Read matching rows', 'Take Sale from the same channel or subtotal in each period.'],
        ['Calculate change', 'Subtract base sales from comparison sales, divide by base sales and multiply by 100. A zero base returns 0%.'],
        ['Display growth', 'Show one percentage per report row and pair in Growth % Age and in the heatmap.'],
      ]} />
      <p>When the browser sends a period list, the API compares adjacent columns in the order received unless the request also supplies explicit pairs. For <strong>Sep / Oct YoY</strong>, the browser sends September 2025, September 2026, October 2025 and 1–19 October 2026 in that order. It therefore compares September 2026 to October 2025 as one of the adjacent pairs. <strong>Last 4 Months</strong> uses July, August, September and 1–19 October 2026. <strong>H1 YoY Audit</strong> uses April–September 2025, April–September 2026, October 2025 and 1–19 October 2026. Custom periods allow two to six columns in the browser.</p>
      <p>With no period list, the API displays the same four periods as Sep / Oct YoY, fetches August 2026 for growth and uses these four predefined pairs. Template Excel export takes this path, so its growth columns can differ from the browser table.</p>
      <DocumentationTable caption="API default comparison pairs" headers={['Comparison', 'Base', 'Comparison period']}
        rows={defaultComparisons} />
      <p>Comparisons use every included day's sales. A partial October compares its 19-day total with the full base period in the default comparisons.</p>
    </section>

    <section aria-labelledby="matrix-example">
      <h2 id="matrix-example">Worked example</h2>
      <DocumentationTable caption="Illustrative values for one period" headers={['Channel', 'Sale', 'Discount', 'No Bill']} rows={example} />
      <p>Grand Total Discount % = ₹170 ÷ ₹2,100 × 100 = <strong>8.10%</strong>. Grand Total APC = ₹2,100 ÷ 21 = <strong>₹100.00</strong>. If base-period Grand Total Sale was ₹1,750, growth = (₹2,100 − ₹1,750) ÷ ₹1,750 × 100 = <strong>20.00%</strong>.</p>
    </section>

    <section aria-labelledby="matrix-output">
      <h2 id="matrix-output">Charts, Excel and API</h2>
      <ul className="report-methodology-notes">
        <li><strong>Table and filters.</strong> Online and Offline controls hide rows in the view while retaining the full Grand Total. The report header shows totals for the final displayed column and Grand Total Growth from the first comparison pair.</li>
        <li><strong>Charts.</strong> Channel bars use Shop, Resto, Swiggy and Zomato. Each discount-rate segment is channel discount ÷ visible-channel sales × 100. Each APC segment is channel sales ÷ visible-channel bills. These segments are unavailable if the combined denominator is nonpositive. The sales-mix chart is each backend subtotal ÷ Grand Total × 100, so it includes Other Online. It skips periods with nonpositive total sales or a negative subtotal.</li>
        <li><strong>Excel.</strong> Export reruns the outlet and period queries and writes calculated values. It always includes Shop, Resto, Offline, Swiggy, Zomato, Online and Grand Total. Excel stores percentages as decimal fractions and displays two decimal places. If the browser’s POST export fails and falls back to a GET with only the outlet, it uses the default periods and comparison pairs.</li>
        <li><strong>Endpoints.</strong> <code>{api}</code> returns the report and <code>{api}/export</code> returns the workbook. Both accept GET or POST. Pass <code>locationId</code>, <code>periods</code> with <code>key</code>, <code>label</code>, <code>start</code> and <code>end</code>, and optional <code>comparisons</code> with zero-based <code>baseIdx</code> and <code>currIdx</code>. Comparison labels and sublabels are optional. GET encodes the arrays as JSON query parameters. The browser supplies periods and leaves comparison pairing to the API.</li>
      </ul>
    </section>
  </>;
}
