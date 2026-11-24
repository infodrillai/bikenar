const reports = [
  ['matrix', 'Channel Performance & Growth Matrix', 'channel-matrix'],
  ['daily-yoy', 'Daily Sales & Bills YoY', 'daily-sales-yoy'],
  ['product-yoy', 'Product Sales Quantity YoY', 'product-sales-yoy'],
  ['variance', 'Store Stock Audit & Inventory Variance', 'stock-variance'],
  ['audit', 'Store Performance & Operational Audit', 'operational-audit'],
  ['complaints', 'Customer Complaint Audit & Summary', 'complaint-summary'],
  ['sales-detail', 'Sales Detail', 'sales-detail'],
  ['sales-challan', 'Sales Challan', 'sales-challan-detail'],
  ['sales-return', 'Sales Return', 'sales-return-detail'],
  ['purchase-detail', 'Purchases', 'purchase-detail'],
  ['purchase-return', 'Purchase Returns', 'purchase-return-detail'],
  ['opening-stock', 'Opening Stock', 'opening-stock-detail'],
  ['production-detail', 'Production', 'production-detail'],
  ['consumption-detail', 'Consumption', 'consumption-detail'],
  ['wastage-detail', 'Wastage Detail', 'wastage-detail'],
  ['outlet-wastage', 'Outlet Wastage Report', 'outlet-wastage'],
  ['factory-recycle', 'Factory Recycle & Wastage', 'factory-recycle'],
  ['factory-summary', 'Factory Daily & Monthly Summary', 'factory-summary'],
  ['outlet-summary', 'Outlet Summary', 'outlet-summary'],
  ['food-cost', 'Food & Beverage Cost Report', 'food-cost'],
  ['daily-purchase', 'Day to Day Purchase', 'daily-purchase'],
  ['monthly-purchase', 'Monthly Purchase Rate', 'monthly-purchase'],
  ['outlet-channel-yoy', 'Outlet Sales, Bills & APC YoY', 'outlet-channel-yoy'],
  ['sales-summary-yoy', 'Sales Summary, Growth & Contribution YoY', 'sales-summary-yoy'],
  ['transfer-in', 'Transfer In', 'transfer-in-detail'],
  ['transfer-out', 'Transfer Out', 'transfer-out-detail'],
  ['factory-returns', 'Outlet to Factory Return', 'factory-returns'],
];

const catalog = reports.map(([id, title]) => ({ id, title }));
const routes = new Map();
for (const [id, , endpoint] of reports) {
  routes.set(`/reports/${endpoint}`, id);
  routes.set(`/reports/${endpoint}/export`, id);
}

module.exports = { catalog, routes };
