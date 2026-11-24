const { sql } = require('./db');

function parseReportOutletIds(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parts = String(value).split(',');
  if (parts.length > 1000 || parts.some(part => !/^[1-9]\d{0,4}$/.test(part) || Number(part) > 32767)) {
    return null;
  }
  return [...new Set(parts.map(Number))];
}

function reportOutletIds(value) {
  const ids = parseReportOutletIds(value);
  if (!ids) throw new Error('Invalid outlet selection.');
  return ids;
}

function outletCondition(column, parameter, ids) {
  if (ids.length === 1) return `${column}=@${parameter}`;
  return `${column} IN (${ids.map((_, index) => `@${parameter}${index}`).join(', ')})`;
}

function bindOutlets(request, parameter, ids) {
  ids.forEach((id, index) => request.input(ids.length === 1 ? parameter : parameter + index, sql.SmallInt, id));
  return request;
}

async function outletName(pool, ids, allLabel = 'All Outlets') {
  if (!ids) return allLabel;
  const request = bindOutlets(pool.request(), 'id', ids);
  const { recordset } = await request.query(
    `SELECT LocationName FROM LocationMaster WHERE ${outletCondition('LocationID', 'id', ids)} ORDER BY LocationID`,
  );
  return recordset.map(row => row.LocationName?.trim()).filter(Boolean).join(', ') || `Outlet ${ids.join(', ')}`;
}

module.exports = { parseReportOutletIds, reportOutletIds, outletCondition, bindOutlets, outletName };
