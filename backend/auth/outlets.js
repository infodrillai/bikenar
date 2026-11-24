const { parseReportOutletIds } = require('../reportOutlets');

const factoryOutlets = new Map([['factory-summary', [19, 23]], ['factory-recycle', [19]]]);
const scopedSummaries = new Set(['outlet-summary', 'outlet-channel-yoy', 'sales-summary-yoy']);

function allowsReport(report, outletIds) {
  return outletIds == null || (outletIds.length > 0 &&
    (!factoryOutlets.has(report) || factoryOutlets.get(report).every(id => outletIds.includes(id))));
}

function reportOutletRequestError(req, report) {
  const outletIds = req.session.isSuperAdmin ? null : req.session.outletIds;
  if (!allowsReport(report, outletIds)) return 403;
  if (factoryOutlets.has(report)) return null;

  // Matrix POST handlers read the body. GET and HEAD report handlers read the query.
  const params = req.method === 'POST' ? req.body : req.query;
  const value = params?.locationId;
  if (value === undefined || value === 'all') {
    if (outletIds == null || scopedSummaries.has(report)) return null;
    return 403;
  }
  const selectedIds = parseReportOutletIds(value);
  if (!selectedIds) return outletIds == null ? 400 : 403;
  if (outletIds != null && !selectedIds.every(id => outletIds.includes(id))) return 403;
  return null;
}

function parseOutletIds(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > 1000 ||
      !value.every(id => Number.isInteger(id) && id > 0 && id <= 32767)) return undefined;
  return [...new Set(value)].sort((a, b) => a - b);
}

module.exports = { allowsReport, reportOutletRequestError, parseOutletIds };
