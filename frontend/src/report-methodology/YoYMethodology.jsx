import DocumentationTable from './DocumentationTable';
import MethodologyFlow from './MethodologyFlow';
import { yoyMethodology } from './yoyDocumentationData';

const mappingColumns = [
  ['Product', 'Source product name. Matching ignores case and trims and collapses whitespace.'],
  ['Product Name', 'Canonical reporting product name.'],
  ['Unit', 'Canonical reporting unit. The file’s unit is trimmed and uppercased, with KGS → KG and PCS or PAC → NOS.'],
  ['Conv Qty', 'Positive quantity multiplier for this source variant.'],
  ['Group', 'Reporting group. A trailing _1 is removed.'],
  ['Sub Group', 'Reporting subgroup.'],
];

function ProductMapping() {
  return <section aria-labelledby="yoy-product-mapping">
    <h2 id="yoy-product-mapping">Product identity and conversion</h2>
    <p>Consolidated view reads the saved <code>backend/data/product-report-mapping.tsv</code>. Its unlabeled separator column is skipped. Identical entries for the same source name agree. Conflicting entries leave that product separate with factor 1, as do products with no mapping.</p>
    <DocumentationTable caption="Product mapping fields" headers={['Field', 'Use']} rows={mappingColumns} />
    <p>Mapped products combine only when normalized canonical name, group and subgroup, and the canonical unit, agree. Separate view keeps each source ProductID and its catalog unit after the SQL unit aliases. The product-name tooltip lists the source variants and their factors. Group and search filters apply to the reporting rows after identity resolution. Search also matches source variant names and IDs.</p>
  </section>;
}

export default function YoYMethodology({ id, endpoint }) {
  const docs = yoyMethodology[id];
  const api = `/api/reports/${endpoint}`;
  return <>
    <section aria-labelledby="yoy-retrieval">
      <h2 id="yoy-retrieval">Data retrieval and aggregation</h2>
      <MethodologyFlow steps={docs.retrieval} />
      <p>Both periods begin on day 1 of the selected calendar month in their respective years. The current period includes the cutoff. For a cutoff of 21 October 2026, Full previous month uses 1–31 October 2025 and Same days uses 1–21 October 2025. Same days caps the comparison at its last valid date, so a 29 February cutoff can produce a comparison period ending on 28 February.</p>
      <p>SQL binds four date parameters. The starts are inclusive and each exclusive end is the day after the displayed cutoff. An explicit outlet selection filters <code>SaleHeader.LocationID</code>. For unrestricted users, <strong>All outlets</strong> omits that filter. <strong>All allowed outlets</strong> sends the eligible IDs from the selector.</p>
    </section>

    <section aria-labelledby="yoy-sources">
      <h2 id="yoy-sources">SQL tables and columns</h2>
      <p>Column types are from the local FR8HODB schema. The sales query reads voucher dates and joins lines by bill serial. A separate <code>LocationMaster</code> lookup supplies outlet names, and the shared <code>/api/locations</code> endpoint supplies the active outlet selector.</p>
      {docs.sourceColumns.map(([table, rows]) => <DocumentationTable key={table} caption={<code>{table}</code>}
        headers={['Column', 'SQL type', 'Use in the report']}
        rows={rows.map(([column, type, use]) => [column, <code key={column}>{type}</code>, use])} />)}
      {docs.queries.map(([label, query]) => <details key={label} className="report-methodology-query">
        <summary>{label}</summary>
        <pre tabIndex={0} aria-label={label}><code>{query}</code></pre>
      </details>)}
      <p>For the sales query, multiple outlets use an <code>IN</code> list of bound IDs in place of the single-outlet condition.</p>
    </section>

    <section aria-labelledby="yoy-channels">
      <h2 id="yoy-channels">Channel classification</h2>
      <p>The first matching rule wins.</p>
      <DocumentationTable caption="Channel rules in evaluation order" headers={['Priority', 'SQL condition', 'Channel']}
        rows={docs.channels.map(([priority, rule, label]) => [priority, <code key={priority}>{rule}</code>, label])} />
      <p>{docs.channelNote}</p>
    </section>

    {id === 'product-yoy' && <ProductMapping />}

    <section aria-labelledby="yoy-calculation-flow">
      <h2 id="yoy-calculation-flow">{docs.calculationTitle}</h2>
      <MethodologyFlow steps={docs.calculationFlow} />
      <p>{docs.layout}</p>
      <p>{docs.coverage}</p>
    </section>

    <section aria-labelledby="yoy-formulas">
      <h2 id="yoy-formulas">Report fields and formulas</h2>
      <DocumentationTable caption="Calculations used in this report" headers={['Measure', 'Calculation']} rows={docs.formulaRows} />
    </section>

    <section aria-labelledby="yoy-example">
      <h2 id="yoy-example">Worked example</h2>
      <DocumentationTable caption={docs.exampleCaption} headers={docs.exampleHeaders} rows={docs.exampleRows} />
      <p>{docs.exampleNote}</p>
    </section>

    <section aria-labelledby="yoy-output">
      <h2 id="yoy-output">Charts, Excel and API</h2>
      <ul className="report-methodology-notes">
        {docs.outputs.map(([label, description]) => <li key={label}><strong>{label}.</strong> {description}</li>)}
        <li><strong>Endpoints.</strong> <code>GET {api}</code> returns JSON and <code>GET {api}/export</code> downloads Excel. Both take the same query parameters.</li>
      </ul>
      <DocumentationTable caption="API query parameters" headers={['Parameter', 'Accepted values and behavior']} rows={docs.inputs} />
    </section>
  </>;
}
