# Bikaner Elite — Technical Documentation

**Prepared:** 2 November 2026  
**Source:** Inspection of the local bikenar repository, including README.md, manifests, backend routes/services, frontend components and automated tests.  
**Status:** Documents the current implementation. Deployment recommendations below are proposed operational requirements, not features already implemented. No live database reconciliation or hosted deployment was performed for this document.

## 1. Purpose and scope

Bikaner Elite is a browser-based business intelligence application for a multi-outlet sweets, bakery, restaurant and factory business. It reads RanceLab FusionRetail 8 operational data from Microsoft SQL Server, presents executive dashboards and detailed operational reports, exports spreadsheets, and answers natural-language questions through an AI copilot.

Functional areas include sales KPIs and payment mix, outlet/channel comparisons, year-over-year analysis, product quantity consolidation, purchase and sales ledgers, stock transfers and returns, production, consumption, stock variance, wastage, factory summaries, food costs and aggregator complaints. This repository implements a reporting application; it does not provide a transactional POS workflow or a database provisioning/migration system.

## 2. Architecture

```text
Browser
  React application / Mantine / report components
       |
       | relative /api requests and spreadsheet downloads
       v
Express application (backend/server.js, default port 3001)
       |                         |
       | mssql connection pool   | OpenAI SDK
       v                         v
SQL Server / FR8HODB          AI SQL generation and synthesis
       ^
       |
Parameterized report queries; AI-generated SQL after text validation

Development: Vite port 5174 proxies /api to localhost:3001.
Production: serve frontend/dist and route /api to Express using a reverse proxy.
```

The backend uses CommonJS modules. The frontend uses ES modules and React state/effects. App.jsx owns the report directory, active screen, global outlet/date filters and executive dashboard loading. Individual report components manage report-specific filters and spreadsheet-style interactions. Navigation is state-driven in App.jsx.

Report services combine database queries, transformation/calculation functions and ExcelJS workbook generation. SQL Server is the operational source of truth. Product conversion rules are loaded from a checked-in TSV file when the backend mapping module is loaded. There is no application database layer or ORM in the inspected architecture.

## 3. Technology and repository structure

Versions below are dependency ranges declared in package manifests, rather than an assertion about every installed runtime.

| Layer | Main dependencies |
| --- | --- |
| Frontend | React/react-dom ^19.3.1, Vite ^8.3.4, Mantine ^9.7.4, lucide-react, react-markdown |
| Backend | Express ^4.19.2, mssql ^11.0.1, ExcelJS ^4.4.0, OpenAI ^7.39.0, dotenv, cors |
| Development | nodemon, oxlint, Node built-in test runner |
| Root manifest | mssql ^12.7.10 only; application packages are installed separately |

| Path | Responsibility |
| --- | --- |
| README.md | Functional descriptions, report semantics and reference-workbook caveats |
| backend/server.js | Express initialization, dashboard queries, report routes and response handling |
| backend/db.js | SQL Server configuration and shared connection pool |
| backend/*Service.js | Query, aggregation and Excel export implementations |
| backend/aiService.js | AI prompt/schema context, SQL checks, execution and answer synthesis |
| backend/productReportMapping.js | Product name matching, conversion factors and conflict handling |
| backend/data/product-report-mapping.tsv | Canonical product mapping input |
| backend/data/unmapped-database-products.json | Saved unmapped-product inventory |
| backend/test/*.test.js | Report calculation, validation and spreadsheet tests |
| frontend/src/App.jsx | Dashboard state, report directory and screen selection |
| frontend/src/components | Dashboard charts, report screens and AI copilot |
| frontend/src/hooks/useReportSheetHeight.js | Report sheet sizing |
| frontend/src/main.jsx | Application entry point |
| frontend/vite.config.js | React plugin, development port and API proxy |
| frontend/dist | Existing frontend build output |

A Callinfo APK is present at the repository root; no integration with the dashboard was established during inspection.

## 4. Database integration and data model

Connection settings are read from backend environment variables. A shared connection promise is created on first use and reset after connection failure. Pool configuration is maximum 10 connections, minimum 2 and 30-second idle timeout. Current connection options disable encryption and trust the server certificate.

| Data area | Tables or objects used |
| --- | --- |
| Outlets and products | LocationMaster, ProductMaster, ProductGroupMaster, SubGroupMaster, UnitMaster, DepartmentMaster |
| Sales | SaleHeader, SaleDetail |
| Dashboard facts/payment | DashBoardDailyProductFact, DashBoardDailyPaymentFact, ModeOfPayment |
| Purchases and suppliers | PurchaseHeader, PurchaseDetail, AccountMaster |
| Purchase returns | PurchaseReturnHeader, PurchaseReturnDetail |
| Transfers | StockTransferHeader, StockTransferDetail |
| Stock journals | StockJournalHeader, StockJournalDetail |
| Physical inventory | PhysicalStockHeader, PhysicalStockDetail |
| Challans and sales returns | SaleChallanHeader/Detail, SaleReturnHeader/Detail, CustomerMaster |
| Complaints | AggregatorComplaints |

Header/detail relationships commonly use SerialNumber. ProductID joins product records; LocationID joins outlets. These are query relationships observed in code, not a verified database foreign-key inventory.

Important operational identifiers: Bailey Road 15, Khetan Market 16, Anisabad 17, Saguna More 18, Factory 19, Ara 20, Kankarbagh 21, S K Puri 22 and Retail Store Balupar 23. Journal types are 73 for production, 235 for consumption and 238 for wastage. Factory recycle and waste use stock transfers to warehouses 10 and 11. Verify these identifiers against the target database before deployment.

## 5. Report catalog and API surface

All paths below are relative to /api. Unless noted, routes use GET. Each report slug in the next table has both /reports/{slug} for JSON and /reports/{slug}/export for Excel.

| Report route slug | Purpose and implementation |
| --- | --- |
| channel-matrix | Channel performance/growth; channelMatrixService.js; also supports POST for report and export |
| operational-audit | Operational audit; operationalAuditService.js |
| complaint-summary | Day and month-to-date aggregator complaint summary; complaintReportService.js |
| stock-variance | Inventory movement and physical variance; stockVarianceService.js |
| daily-sales-yoy | Daily sales and bill comparison; dailySalesComparisonService.js |
| product-sales-yoy | Product quantities by channel/day/year; productSalesComparisonService.js |
| wastage-detail | Separate type-238 journal lines; wastageDetailService.js |
| purchase-return-detail | Supplier return ledger; purchaseReturnDetailService.js |
| transfer-out-detail | Sending outlet and optional destination; transferOutDetailService.js |
| transfer-in-detail | Receiving outlet and optional source; transferInDetailService.js |
| sales-detail | Paginated sales ledger and streaming export; salesDetailService.js |
| consumption-detail | Type-235 ledger using wastageDetailService.js |
| production-detail | Type-73 ledger using wastageDetailService.js |
| purchase-detail | Purchase ledger; purchaseDetailService.js |
| sales-challan-detail | Challan ledger; salesChallanDetailService.js |
| sales-return-detail | Sales return ledger; salesReturnDetailService.js |
| opening-stock-detail | Physical count on the selected date; openingStockDetailService.js |
| factory-returns | Outlet-to-factory transfers; factoryReturnService.js |
| outlet-wastage | Outlet wastage groups/subtotals; outletWastageService.js |
| factory-recycle | Factory warehouse recycle/wastage transfers; factoryRecycleService.js |
| factory-summary | Daily and monthly department summary; factorySummaryService.js |
| outlet-summary | Sales, wastage and factory returns by outlet; outletSummaryService.js |
| food-cost | Food/packaging cost equation; foodCostService.js |
| daily-purchase | Daily rate/quantity/amount pivot; dailyPurchaseService.js |
| monthly-purchase | Monthly rate pivot; same service, forces period=month and metric=rate |
| outlet-channel-yoy | Outlet sales, bills and APC by channel; outletChannelComparisonService.js |
| sales-summary-yoy | Growth, contribution and averages; salesSummaryService.js |

Additional endpoints:

- GET /locations: active LocationMaster records.
- GET /date-limits: minimum/maximum SaleHeader voucher dates and bill count.
- GET /overview, /sales-trend, /outlet-comparison, /hourly-sales, /payment-modes, /top-products: dashboard data.
- GET /wastage/overview, /wastage/outlets, /wastage/trend, /wastage/top-products, /wastage/reasons: waste analysis.
- GET /reports/detailed: legacy detailed-report endpoint.
- GET /ai/suggested-questions and POST /ai/chat: copilot.

### Request conventions

Dashboard queries commonly accept startDate, endDate and locationId. Date defaults in server.js are 2026-10-01 through 2026-10-19. A locationId of all generally represents consolidated outlets, but defaults and supported scope differ by report.

Many detail reports accept date=YYYY-MM-DD, mode=day or asOf, locationId, group and search. asOf typically means month start through the selected date. Opening stock is an exact-date snapshot. Transfer reports add a source/destination selector. YoY reports have their own comparison-period options; do not assume detail-ledger mode values apply to them.

Daily sales YoY accepts locationId, date, previousYear and mode. Product YoY additionally supports view, group and search. Daily purchase accepts startDate, endDate, locationId, metric=rate|quantity|amount, group and search, with a maximum 731-day range. Its service defaults to October 2025 through March 2026 and outlet 15; UI defaults can differ.

Example:

```http
GET /api/reports/wastage-detail?locationId=15&date=2026-10-19&mode=asOf&group=all
GET /api/reports/wastage-detail/export?locationId=15&date=2026-10-19&mode=asOf&group=all
```

Response schemas are service-specific. Wastage detail, for example, returns rows, totalEntries, availableGroups, totals, mappedEntries and unresolvedEntries together with period metadata. Totals contain separate purchaseAmount, saleAmount and finalQtyByUnit values. Excel responses use the OpenXML spreadsheet MIME type and an attachment filename. Many routes return {error: message}; AI errors additionally carry success:false. Validation status mapping differs across routes, so clients should inspect HTTP status and body.

## 6. Calculation and reconciliation rules

### Money and quantities

Executive sales overview uses SaleHeader.BillAmount, bill count and average BillAmount. Several detailed/YoY reports use SaleDetail.FinalSaleAmount. These measures should not be assumed identical.

Mapping converts quantity only: finalQty = original quantity × conversion factor. Preserve recorded money, purchase cost and selling rates; do not multiply recorded monetary amounts by quantity conversion factors.

Wastage distinguishes PRateValue (purchase/production cost loss) from SRateValue (retail value). Purchases preserve ItemValue and TaxAmount, with the documented final amount calculated as ItemValue − TaxAmount. Transfers retain PCostAmount. Challans and sales returns retain recorded FinalSaleAmount rather than recomputing quantity × rate. Sales-detail tax treatment depends on whether the recorded source amount includes tax.

### Product mapping

The mapping module normalizes product names by trimming, collapsing whitespace and lowercasing. Unit aliases include KGS→KG and PCS/PAC→NOS. TSV rows require a product, canonical name, unit, positive finite factor, group and subgroup; invalid rows throw during module initialization.

Conflicting duplicate mappings are excluded. Unmapped and conflicting products retain source identity and factor 1. Identity mappings with factor 1 but inconsistent units retain the source unit and receive unit-conflict status. Consolidated stock rows group mapped canonical identity and sum converted movement quantities. Search includes source variants. Restart/reload the backend after mapping changes.

Most quantity reports avoid adding incompatible units together. Some reference-format outlet/factory summaries intentionally sum source quantities; those totals are not converted weight totals.

### Periods and percentages

- Daily YoY aligns day numbers, supports full previous month versus matching days, and clamps leap-year dates.
- Bill counts in detailed comparisons use distinct header serials; APC is aggregate sales divided by aggregate bills.
- Outlet-channel YoY uses the reference formula (current − previous) / current.
- Sales-summary YoY uses conventional growth (current − previous) / previous. Contribution differences are percentage points; APC contribution is an index against weighted overall APC.
- Zero denominators remain blank where the report specifies unavailable ratios.
- Daily-purchase rate cells and Grand Total use maximum PurchaseCost, not an average or sum. Quantity and amount views sum recorded values.
- Food-cost actual = opening + receipts + transfer-in − transfer-out − returns − staff − miscellaneous − wastage − closing. Missing opening/closing counts propagate unavailable actuals.

### Known business assumptions

Factory summary uses an inferred department/warehouse mapping and configurable invoice-versus-transfer basis; workbook-owner confirmation is still required before claiming numerical equivalence. Food-cost miscellaneous is currently unconfigured and adjustment journals 236/237 are excluded. Stock variance currently initializes opening quantity, sale challan and staff quantity to zero in its source-row calculation; interpret its closing and variance figures with that limitation.

README reference reconciliations describe historical snapshots, including missing records after 19 October 2026 and differences from supplied workbooks. They are not current database freshness guarantees. Check /date-limits and report-specific latest-sale disclosures. No sample-value overrides should be introduced to force agreement with a workbook.

## 7. AI copilot implementation

POST /ai/chat accepts message, history, optional apiKey and filters. A successful response contains success, answer, sql, data and rowCount.

1. Build a static schema prompt plus active filters and the last four history messages.
2. Use gpt-4o-mini to generate SQL.
3. Validate that SQL begins with SELECT or WITH, reject a keyword blacklist and reject semicolon-separated multiple statements.
4. Inject TOP 50 for supported simple SELECT forms unless a TOP/OFFSET/FETCH clause is already detected.
5. Execute against the shared SQL pool.
6. On SQL failure, ask the model for one correction, validate it again and retry once.
7. Send up to 15 result rows to the model for a Markdown answer.
8. Return up to 50 rows to the browser.

The validator is text-based. It does not implement a SQL parser or enforce a table allowlist. TOP injection does not establish a universal row cap: existing TOP/OFFSET clauses and WITH queries can bypass injection. Do not describe these checks as a guaranteed read-only security boundary. Use a database principal restricted to the approved reporting objects.

The UI stores a supplied key in browser localStorage under bikaner_openai_key and sends it to the backend. The backend also accepts OPENAI_API_KEY, but the current UI opens the key modal when no browser key is configured. Questions, generated SQL and result samples are sent to OpenAI; a failed query's error is included in correction requests.

## 8. Local setup and configuration

Prerequisites: Node.js/npm compatible with the package requirements, reachable SQL Server, the FusionRetail schema/data and required reporting fact/complaint objects. No Node version pin or database creation scripts were found in the inspected files.

Create backend/.env using deployment-specific values; credentials are intentionally omitted here.

```dotenv
PORT=3001
DB_SERVER=localhost
DB_PORT=1433
DB_NAME=FR8HODB
DB_USER=<reporting-user>
DB_PASSWORD=<secret>
OPENAI_API_KEY=<optional-server-key>
```

Run the backend:

```sh
cd backend
npm install
npm run dev
# Or npm start without automatic reload
```

In a second terminal:

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5174. Vite proxies /api to http://localhost:3001. Root npm installation alone does not install both application packages. For reproducible installations with matching lockfiles, use npm ci within each package.

Build the frontend with npm run build in frontend. npm run preview is available for local build inspection. The inspected Express server does not serve frontend/dist; production hosting needs static-file serving and /api routing. Changing PORT alone does not update the Vite proxy.

## 9. Deployment and operations

Recommended deployment topology: an HTTPS reverse proxy serving frontend/dist and forwarding /api to a supervised Express process on a private network, with SQL Server reachable only from approved hosts.

Before shared production access, supply authentication/authorization, restrict CORS to intended origins, replace privileged/default database credentials, enable trusted TLS to SQL Server and protect AI credentials. The current application installs unrestricted cors(), has no authentication middleware in server.js, uses insecure SQL connection options and returns raw error messages in many responses.

Operational additions to plan include request tracing, health/readiness endpoints, explicit rate/query/resource limits, AI cost controls, graceful shutdown and deployment automation. These were not established as implemented capabilities during this review.

Investigate failures by layer:

| Symptom | Checks |
| --- | --- |
| Empty/stale report | Dates, outlet scope, latest source data, deleted-record rules and required master joins |
| Database connection failure | Host/port, credentials, FR8HODB availability, SQL network/TLS settings |
| Browser API failure | Express process, Vite proxy or production reverse-proxy routing |
| Backend fails after mapping edit | TSV required fields, positive conversion factors and formatting |
| Workbook mismatch | Recorded money versus recomputed values, cutoff periods, channel rules and warehouse assumptions |
| AI failure | Browser/server key configuration, provider access, schema drift and generated SQL error |

## 10. Verification and maintenance

On 2 November 2026, the following command completed successfully against the inspected checkout:

```sh
node --test backend/test/*.test.js
```

**Result: 62 tests passed, 0 failed, 0 skipped.** Tests cover report transformations, input/date validation, conversion behavior, periods, percentages, column layouts, Excel serialization and sales export pagination. This is not evidence of a successful live SQL Server connection or full end-to-end browser behavior. Frontend build/lint and live database reconciliation were not run as part of documentation creation.

To extend a report: update its service query and pure calculation logic, keep source amount semantics explicit, generate Excel from the same filtered report data, register JSON/export routes, add or update its frontend component and directory entry, then test calculations and exported values. Include representative zero-denominator, missing-stock, leap-year, conversion-conflict and all-filtered export cases where applicable.

Maintain the database schema contract, outlet/warehouse constants, product TSV, report formula definitions and AI schema prompt together. Prioritize production access controls and SQL privilege boundaries, then resolve unconfirmed department mappings and incomplete stock-variance inputs before relying on those reports for audited decisions.

## 11. Source index

Primary implementation references: backend/server.js; backend/db.js; backend/aiService.js; backend/productReportMapping.js; backend/data/product-report-mapping.tsv; the report services named in the catalog; frontend/src/App.jsx; frontend/src/components/AICopilotTab.jsx; frontend/vite.config.js; backend/package.json; frontend/package.json; backend/test/*.test.js; README.md.

