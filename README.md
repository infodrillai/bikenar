# Bikaner Elite — Executive Sales, POS, Wastage & AI Analytics Dashboard

Interactive real-time executive dashboard, waste management, reporting, and **AI Data Copilot** connected to **RanceLab FusionRetail 8 (`FR8HODB`)** on MS SQL Server (`localhost:1433`).

---

## 🌟 Modules & Features

### 1. Executive Sales Overview
- **5 Core Sales KPIs**: Net Revenue, Invoices/Bills, Average Ticket Value (ATV), Peak Rush Hour, Total Items Sold.
- **Wastage Alert Pill**: Real-time cost loss and ratio percentage vs total revenue.
- **Interactive Sales Trend**: Daily trajectory with toggles for Revenue, Invoices, and Average Bill Size.
- **Outlet Revenue Ranking**: Comparative performance bar chart across all 10 outlets.
- **24-Hour Peak Customer Rush**: Visual histogram (7 AM - 11 PM) highlighting breakfast, lunch, and peak evening rushes.
- **Tender & Payment Split**: Donut visualization for Cash vs UPI/Paytm vs Zomato vs Swiggy vs Credit Card.
- **Top 10 Fast-Moving Products**: Sweets, dairy, bakery, and dine-in items by revenue and quantity.

### 2. Multi-Outlet Benchmarking
- Side-by-side comparison matrix of all 10 retail branches:
  - Factory (`006`), Bailey Road (`002`), Anisabad (`004`), Saguna More (`005`), S K Puri (`009`), Kankarbagh (`008`), Ara (`007`), Khetan Market (`003`), Balupar (`00A`), Root (`001`).
- Track bill throughput, average spend, and percentage share of business.

### 3. 🌿 Wastage & Spoilage Monitoring
- **Direct Loss Tracking**:
  - **Direct Cost Loss (`PRateValue`)**: Raw material and production value lost.
  - **Lost Retail Revenue (`SRateValue`)**: Potential sales forfeited.
  - **Discarded Volume**: Kgs and pieces wasted.
  - **Wastage-to-Sales Ratio (%)**: Performance benchmark vs total revenue (&lt;1% healthy).
- **Branch Wastage Comparison**: Ranking outlets by discard losses (Kankarbagh, Ara, Bailey Road, etc.).
- **Root Cause & Reason Analysis**: Categorizes supervisor notes into Expired, Night Closing, Cold Storage Breakdown, etc.
- **Top Spoiled & Discarded Products**: Highlighting short shelf-life items.
- **One-Click Wastage Audit CSV Export**.

### 4. 🤖 AI Data Copilot (OpenAI Powered)
- **Natural Language to SQL**: Ask business questions in conversational English.
- **Safe Read-Only Execution**: Strict guardrails allowing only `SELECT` statements on authorized operational tables.
- **Executive Summaries**: Synthesizes query output into concise takeaways with Indian Rupee formatting.
- **Transparency**: Collapsible "View Generated SQL" drawer and embedded data tables with CSV download.
- **API Key Configuration**: Enter OpenAI key in the UI modal or via backend `.env`.

### 5. Detailed Reports & CSV Export
- Tabular reports with keyword search and column formatting:
  - **Outlet Sales Summary Report**
  - **Daily Sales Audit Report**
  - **Product Sales Performance Report**
  - **Wastage, Spoilage & Discard Audit Report**
- **One-Click Export to CSV** for Excel / BI analysis.
- Print-friendly layout.

---

## 🚀 Running the Application

### 1. Backend Server (Express + MSSQL)
```bash
cd backend
npm install
npm run dev
# Automatically restarts when backend code or product mappings change.
# For a server without automatic reloads: npm start
# Runs on http://localhost:3001
```

### 2. Frontend Application (Vite + React)
```bash
cd frontend
npm install
npm run dev
# Accessible at http://localhost:5174
```

## Daily Sales & Bills YoY

Open **Daily YoY** or its Reports Directory card. Select an outlet and cutoff date. The report compares the selected calendar month with the same month of the previous year, aligned by day number, for Shop, Resto, Swiggy, Zomato and Total sales and bill counts.

- **Full previous month** reproduces the supplied layout: current month through the cutoff against the full prior-year month.
- **Same days** limits the prior-year period to the matching day, clamped for leap years.
- Sales use `SaleDetail.FinalSaleAmount`; bill counts use distinct `SaleHeader.SerialNumber` per day/channel. Channel classification follows the operational audit.
- Days outside each cutoff show zero. The latest recorded current-period sale is shown so incomplete database coverage is visible.
- Difference means current minus previous. Average per day divides each period by its selected calendar-day count; average bill value divides sales by bill count. Average differences compare the respective averages.
- Excel download, full view, row/column selection, and frozen headers/date columns are available.

Validation: `node --test backend/test/dailySalesComparison.test.js`.

The supplied October reference includes 20–21 October 2026, while the local Bailey Road database checked during implementation ended on 19 October 2026. Some earlier transactions also differ from the reference. This report uses live database values.

## Product Sales Quantity YoY

Open **Product YoY** or its Reports Directory card. The selected date determines the month and prior year. Each row shows quantities (not currency) by Total, Ala Carte, Swiggy and Zomato, with difference/current/prior month blocks followed by paired daily blocks in descending date order. Only valid dates within the two selected months are generated.

The report defaults to Bakery and the full previous month. **Same days** limits the prior year to the matching cutoff. **Consolidated** applies the saved product mapping and conversion quantities to both daily and monthly figures; **Separate** preserves source product quantities and units. Unmapped or conflicting products retain their own rows. Search includes source variant names and IDs and keeps the whole mapped product together. Product names have a tooltip showing source variants and factors.

The spreadsheet retains unsold products, freezes the four identity columns, supports row/column selection and full view, and displays 50 products per page. Excel exports all matching products, including daily columns, independent of the current screen page. Quantities in different units are not summed into a misleading grand total.

Validation: `node --test backend/test/productSalesComparison.test.js`.

## Wastage Detail & Quantity Conversion

Open **Wastage Detail** or its Reports Directory card. Select the outlet, one date, and **Just date** or **As of date** (month start through the selected date). Group and text search filter the ledger; text search includes original/mapped product names, voucher numbers and remarks.

Every `StockJournalDetail` wastage line (`JournalType = 238`) stays separate. Source quantity, unit, purchase cost, `PRateValue` and `SRateValue` are preserved. The saved mapping supplies the reporting product, conversion quantity and final unit; `Final Qty = Qty × Conv Qty`. Unknown/conflicting mappings retain original quantities. Identity mappings with factor 1 and inconsistent source/reporting units retain the source unit and are flagged as unit conflicts. The original mapping file is not modified.

Remarks use nonblank detail remarks, falling back to header narration. The Data helper concatenates the Excel date serial and product group. Final Unit is included explicitly. Cost and sale-value totals are summed; quantities are tracked separately by unit. Excel exports all filtered entries with mapping-conflict notes; the screen uses 50-entry pages, selection, frozen headers, and full view.

Validation: `node --test backend/test/wastageDetail.test.js`.

## Purchase Return Detail & Quantity Conversion

Open **Purchase Returns** or the Reports Directory card. This ledger has supplier, voucher, original product/unit/quantity, purchase cost, recorded return amount (`PurchaseReturnDetail.ItemValue`), mapped product, conversion factor, final quantity/unit and recorded remarks. It shares the minimal ledger UI with Wastage Detail: one date with **Just date / As of date**, outlet/group/search filters, selection, pagination, full view and Excel download of all matching entries.

Suppliers come from `AccountMaster` through the return header's `AccountID`. Deleted headers and detail lines are excluded. Every return line stays separate; amounts are preserved rather than recalculated from converted quantities. Text search includes suppliers. The same unit-conflict handling and product mappings are used as Wastage Detail. Missing comments remain blank when both line remarks and voucher narration are blank.

The local Bailey Road database checked during implementation has two October 2026 purchase-return lines, totalling 57,540. The pasted reference also contains Retail Store Balupar vouchers that are stored in `StockTransferHeader`/`StockTransferDetail`, rather than the purchase-return tables. They are available in the Transfer Out report. Voucher Rkp/26/44 is present with Nasta Box 01 quantity 500, purchase cost 113.40, and amount 56,700; the reference lists a different rate/amount. Live records are displayed without replacing them with sample values.

Validation: `node --test backend/test/purchaseReturnDetail.test.js`.

## Transfer Out Detail & Quantity Conversion

Open **Transfer Out** or its Reports Directory card. The first outlet selector filters `StockTransferHeader.FromLocationID`; **All destinations** or a selected outlet filters `ToLocationID`. One date supports **Just date** and **As of date** (month-to-date). Group and text filters apply to source/mapped product names, both outlets, vouchers and recorded remarks.

Columns match the supplied transfer format: month, date, product classification, source/destination, voucher, original unit/quantity, purchase cost and recorded `PCostAmount`, plus mapped product, conversion factor and final quantity. Final Unit is shown explicitly. Every transfer line stays separate and recorded monetary values remain unchanged. The ledger supports selection, full view, pagination, and Excel export of all filtered records.

The Fresh Paneer Kg voucher Rkp/26/219 on 4 October 2026 matches the sample: Bailey Road to Saguna More, 4 KG at 432, amount 1,728. The local stock-transfer data ends on 19 October, so the 21 October sample is not yet present. Transfers to Retail Store Balupar from the earlier supplier-labelled reference are included as outgoing transfers.

Validation: `node --test backend/test/transferOutDetail.test.js`.

Purchase Detail, Sales Detail and Consumption reports use the shared minimal Excel-style ledger (row/column selection, full view and all-filtered Excel download). Purchase Detail reads non-deleted PurchaseHeader/PurchaseDetail lines with AccountMaster suppliers: Amount = ItemValue, Tax Amt = recorded TaxAmount, Final Amount = Amount − Tax Amt. Quantities use the saved product mapping; money is never scaled by conversion factors. Date mode supports a single day or month-to-date. Consumption reads stock journal type 235 (validated against the supplied vouchers). Sales uses server pagination and streams every filtered line on export, with tax removed only when included in its recorded amount.

Transfer In Detail uses `/api/reports/transfer-in-detail` (and `/export`). `locationId` selects the receiving outlet (`ToLocationID`); optional `fromLocationId` selects the source. It shares transfer calculations and Excel export with Transfer Out, preserving recorded PCostAmount and original group names, including Bakery_1.

Sales Challan Detail reads SaleChallanHeader/SaleChallanDetail and CustomerMaster. Amount is the recorded FinalSaleAmount (including any source tax/adjustments), not recomputed Qty × Rate. Remarks prefer detail remarks, then header remarks/narration. Its date/as-of, outlet, group and search filters also apply to the full Excel export at `/api/reports/sales-challan-detail/export`.

Sales Return Detail reads SaleReturnHeader/SaleReturnDetail and CustomerMaster at `/api/reports/sales-return-detail` and `/export`. It preserves separate voucher lines, source SaleRate and FinalSaleAmount, applying saved conversion factors only to quantities. For Rkp/26/23 the database records Nasta Box SaleRate 162 (sheet 115), while recorded amount 56700 matches the supplied sheet.

Production Detail uses stock journal type 73 at `/api/reports/production-detail` and `/export`, with single-day/month-to-date selection, outlet/group/search filters, original voucher quantities and recorded costs. Saved mappings supply canonical product names and converted quantities. Current Bailey Road production data ends on 19 October 2026; the supplied 21 October voucher is not in this database snapshot.

Opening Stock Detail reads PhysicalStockHeader/PhysicalStockDetail counts on exactly the selected date, rather than summing snapshots month-to-date. Its default 30 September 2026 count supplies October opening balances. All seven supplied Rkp/26/4135 sample lines match recorded quantities and PCostAmount. API and Excel: `/api/reports/opening-stock-detail` and `/export`.

Outlet to Factory Return filters StockTransfer destination to Bikaner Elite Factory (LocationID 19) and excludes factory-to-itself movements. It groups source outlet rows with green subtotals and a yellow grand total, preserving recorded PCostAmount and remarks (blank reasons display No Reason). Quantity totals combine source units as in the reference sheet; they are not converted weight totals. API and Excel: `/api/reports/factory-returns` and `/export`.

Outlet Wastage Report (`/api/reports/outlet-wastage`, `/export`) groups journal type 238 by outlet, with source unit/quantity, recorded SellingRate, PRateValue, SRateValue and remarks. Green outlet subtotals and yellow grand totals sum quantities and both amount columns independently. Three decimal places match the source sheet. Blank remarks show No Reason; existing detail-remark/narration precedence applies.

Factory Recycle & Wastage (`/api/reports/factory-recycle`, `/export`) reads factory-to-factory StockTransfer rows destined for Recycle warehouse 10 or Wastage warehouse 11. Detail warehouse IDs take precedence over header IDs. It preserves source warehouse, destination, unit, quantity, SaleRate, PCostAmount and SRateAmount, with independent destination subtotals and a grand total. This report uses warehouse transfers rather than outlet wastage journal entries.

Factory Daily & Monthly Summary (`/api/reports/factory-summary`, `/export`) accepts one date and derives month-to-date. Configurable basis: invoices only, or invoices plus dispatch/receipt warehouse transfers. Inferred department mapping: First Floor 6; Bakery 12; Dispatch + Second/Third Floor 3,7,8; Packing 4,13; Store 5. Factory location 19 and Retail Store Balupar 23 are included. Unassigned warehouses are disclosed and excluded. Recycle/Wastage transfers use source-department PCostAmount; purchase/sale metrics preserve invoice values and transfer costs/sale values. Ratios use aggregate monthly sales; zero denominators remain blank. Target is 0.50%. Mapping and sale/purchase basis need workbook-owner confirmation before claiming numerical equivalence to the supplied sheet.

Factory Recycle & Wastage now groups month-to-date entries into chronological day sections. Each date repeats column headers and has TTL RECYCLE, TTL WASTAGE and GRAND TTL rows. Columns match the reference: Date, Group, From Warehouse, Product, To Warehouse, Unit, Qty, Sal Rate, SRate Amount, PRate Amount. The UI and Excel show two decimals, while aggregation retains source precision. Verified 5-Dec-2025 and 6-Dec-2025 daily grand totals against the reference.

Outlet Summary (`/api/reports/outlet-summary`, `/export`) reports the six reference outlets with one selected date and month-to-date totals. Sales use SaleDetail.FinalSaleAmount; wastage uses journal type 238 PRateValue; PRR means outlet-to-factory StockTransfer PCostAmount. Daily combined loss = daily wastage + PRR; monthly combined loss = monthly wastage + PRR. Percentages divide by corresponding daily/monthly sales; total percentages are weighted from aggregate values, with blank zero-denominator results. Target 0.50%; UI and Excel match the reference colors and column/footer layout.

Food & Beverage Cost Report (`/api/reports/food-cost`, `/export`) uses the approved product-group/subgroup rules and database amounts, not saved workbook figures. Single date derives month-to-date, previous-month-end opening count, selected-date closing count and elapsed-day averages. Purchases include non-deleted purchase invoices and receipts from Factory/Balupar; other transfers remain separate. Returns include purchase returns and transfers back to Factory/Balupar. Wastage uses journal 238 purchase value. Staff is transfers to warehouse 9; miscellaneous is currently unconfigured and stock adjustment journals 236/237 are excluded, disclosed in report notes. Actual follows the reference: opening + receipts + transfer-in − transfer-out − returns − staff − miscellaneous − wastage − closing. Sales returns are displayed separately. Missing opening/closing counts propagate null actuals. Ideal targets start at 39%, 73.02%, 68.1%, 4.24% and grand 65.88%, editable from the report. Packaging percentages use combined food sales; grand cost adds combined food and packaging costs. Export preserves the workbook’s four columns and section colors. Data may differ from the saved September 2026 workbook; no historical values are overridden to force agreement.

Day to Day Purchase (`/api/reports/daily-purchase`, `/export`) pivots non-deleted PurchaseHeader/PurchaseDetail records into Group, Sub Group, Product, Unit, every date in the selected range, and Grand Total. Defaults October 2025–March 2026 (182 days). Rate view uses maximum recorded PurchaseCost per day and across the period (matching the inferred sample pivot); quantity sums Quantity, amount sums ItemValue. Missing dates remain blank; product/unit pairs remain separate. Supports outlet, group and product search, frozen identity columns, row/column selection, 50-product UI pages and all-filtered export. Ranges are validated and limited to 731 days.

Monthly Purchase Rate (`/api/reports/monthly-purchase`, `/export`) shares purchase data with Day to Day Purchase. It adds Location as the first identity column, groups by product + unit + location, takes MAX PurchaseCost per calendar month and across the range for Grand Total, and defaults to Bikaner Elite Factory over October 2025–March 2026. Selecting All outlets preserves distinct outlet rows. Date boundaries constrain partial-month values. Missing months remain blank; five identity columns are frozen in the UI and Excel download.

Outlet Sales, Bills & APC YoY (`/api/reports/outlet-channel-yoy`, `/export`) compares eight reference outlets by Shop, Resto, Offline, Swiggy, Zomato, Online and Grand Total in three sections. One selected date compares the matching prior-year day; As of date compares month-to-date periods. Factory includes online channels only. Sales are recorded FinalSaleAmount, bills count distinct SaleHeader serials, and APC divides aggregate sales by aggregate bills (including totals). Change percentages deliberately use the reference formula (current − previous) / current, with unavailable zero denominators blank. Verified prior-year 23-Oct-2025 aggregate sales 8478329.688 against the pasted sheet's 8478329.69. Missing current-period records are visibly flagged.

Sales Summary, Growth & Contribution YoY (`/api/reports/sales-summary-yoy`, `/export`) reproduces seven comparison blocks across Sales, Bills, APC and Average Per Day Sale for eight reference outlets. Prior period defaults to the full corresponding month; matching days is selectable. Current period is month-to-date. With explicit user approval, misleading template headings were corrected: Difference is amount/count/APC difference; Growth % is consistently (current − previous) / previous; no target achievement is inferred without target values. Contribution differences use percentage points. Sales and bills contribution divide each outlet by channel totals; APC uses an index against overall weighted APC rather than additive shares. Daily averages use actual period calendar days (full October = 31, not the template's hardcoded 30). Latest current sales date is disclosed. Factory scope remains online-only. Source monthly totals may differ from the saved pasted figures; no overrides are applied.

## User login and report permissions

Create a dedicated SQL Server database, for example `BikenarAuth`, alongside the report database. Create an operator login with schema and data permissions in the auth database only (such as `db_owner` there) and a separate login for the running app. Keep both logins out of the RanceLab database and keep the operator credentials out of the running app.

Add the following to the backend environment using your deployment values. Set secrets through your deployment's secret store or a private local environment file.

```dotenv
AUTH_DB_SERVER=localhost
AUTH_DB_PORT=1433
AUTH_DB_NAME=BikenarAuth
AUTH_DB_USER=bikenar_auth_app
AUTH_DB_PASSWORD=
APP_ORIGIN=http://localhost:5174
```

SQL connections use encryption and verify the server certificate. For a local SQL instance with a self-signed certificate, set `AUTH_DB_TRUST_CERTIFICATE=true` in your local environment.

From `backend`, run `node auth/setup.js setup <username>` with `AUTH_DB_OPERATOR_USER` and `AUTH_DB_OPERATOR_PASSWORD` available to that command. This applies the schema and creates the only super admin. Save the temporary password shown in the terminal and change it at first sign-in. If the password is lost, run `node auth/setup.js recover` with the same operator credentials. Recovery revokes all super admin sessions and prints a new temporary password.

For an existing auth database, run `node auth/setup.js migrate` from `backend` with the same operator credentials before restarting the app. Existing report assignments keep all-outlet access until edited.

After setup or migration, grant the mapped runtime database user the following permissions inside the auth database. Substitute the user name if yours differs.

```sql
GRANT SELECT ON dbo.AuthUsers TO [bikenar_auth_app];
GRANT INSERT ON dbo.AuthUsers TO [bikenar_auth_app];
GRANT UPDATE ON dbo.AuthUsers (PasswordHash, MustChangePassword, IsActive, OutletScope) TO [bikenar_auth_app];
GRANT SELECT, INSERT, DELETE ON dbo.AuthGrants TO [bikenar_auth_app];
GRANT SELECT, INSERT, DELETE ON dbo.AuthSessions TO [bikenar_auth_app];
```

In development, open the Vite URL that matches `APP_ORIGIN`. Production requires `APP_ORIGIN` to contain the exact browser origins allowed to make writes, separated by commas. Configure the auth database and bootstrap the super admin before directing users to the release.

### Docker deployment on 192.168.1.20

Keep the database settings in `backend/.env` and set the allowed origins in the same file.

```dotenv
APP_ORIGIN=https://bikenar.infodrillai.com,http://bikenar.infodrillai.com,http://192.168.1.20:5014,http://localhost:5014,http://localhost:5174
```

From the repository root on the Docker VM, build the image and start the app.

```sh
docker compose up -d --build
docker compose ps
curl -fsS http://192.168.1.20:5014/ -o /dev/null
```

Compose publishes VM port 5014 to the container's port 3001. Express serves both the built frontend and `/api`. On the separate Nginx VM, the HTTPS virtual host for `bikenar.infodrillai.com` should forward both to `http://192.168.1.20:5014`. Use the public HTTPS URL to sign in because production session cookies require HTTPS.

After signing in as the super admin, open **Manage users**. Create a user, select their reports and allowed outlets, and share the one-time-displayed temporary password directly. The user chooses a new password at first sign-in. Use **Edit access** to change a user's reports or outlets. The same outlet list applies across that user's reports and exports. Choosing no outlets blocks report access. **Allow all outlets** grants access across current and future outlets for the assigned reports. For a restricted user, outlet filters accept one or more allowed outlets, and summary totals include only the selected outlets. Factory Daily & Monthly Summary requires both factory locations (19 and 23). Factory Recycle & Wastage requires factory location 19. Transfer reports include the counterparties of transactions recorded against the selected outlet. Deactivating a user or resetting their password ends their existing sessions.
