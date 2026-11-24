const fs = require('node:fs');
const path = require('node:path');
const normalize = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
const normalizeUnit = value => {
  const unit = String(value || 'NOS').trim().toUpperCase();
  return ({ KGS: 'KG', PCS: 'NOS', PAC: 'NOS' })[unit] || unit;
};
const mappings = new Map();
const conflicts = new Set();
for (const line of fs.readFileSync(path.join(__dirname, 'data/product-report-mapping.tsv'), 'utf8').split(/\r?\n/).slice(1)) {
  if (!line.trim()) continue;
  const [product, productName, unit, quantity, , group, subGroup] = line.split('\t').map(v => v.trim());
  const factor = Number(quantity);
  if (!product || !productName || !unit || !group || !subGroup || !Number.isFinite(factor) || factor <= 0) {
    throw new Error(`Invalid product report mapping: ${product || line}`);
  }
  const key = normalize(product);
  const mapping = { productName, unit: normalizeUnit(unit), factor, group: group.replace(/_1$/, ''), subGroup };
  if (mappings.has(key) && JSON.stringify(mappings.get(key)) !== JSON.stringify(mapping)) conflicts.add(key);
  else mappings.set(key, mapping);
}
for (const key of conflicts) mappings.delete(key);

const quantityFields = ['openingQty', 'purchaseQty', 'transferInQty', 'productionQty',
  'alaCarteSale', 'swiggySale', 'zomatoSale', 'saleChallan', 'transferOutQty',
  'returnQty', 'wastageQty', 'staffQty', 'consumptionQty', 'physicalQty'];
const round = value => Math.round((value + Number.EPSILON) * 1e6) / 1e6;
function consolidateStockRows(rows, groupFilter, search) {
  const consolidated = new Map();
  for (const row of rows) {
    const mapping = mappings.get(normalize(row.rawProductName));
    const identity = mapping || { productName: row.productName, unit: normalizeUnit(row.unit), group: row.group, subGroup: row.subGroup, factor: 1 };
    // Unmapped and ambiguous products keep their own identity.
    const key = mapping ? JSON.stringify([normalize(identity.productName), identity.unit, normalize(identity.group), normalize(identity.subGroup)]) : `product:${row.productId}`;
    if (!consolidated.has(key)) {
      consolidated.set(key, { ...row, ...identity, productId: key, sourceProducts: [], mappingStatus: mapping ? 'mapped' : conflicts.has(normalize(row.rawProductName)) ? 'conflict' : 'unmapped', ...Object.fromEntries(quantityFields.map(field => [field, 0])) });
    }
    const target = consolidated.get(key);
    target.sourceProducts.push({ productId: row.productId, productName: row.rawProductName, conversionQty: identity.factor });
    for (const field of quantityFields) target[field] += (Number(row[field]) || 0) * identity.factor;
  }
  return [...consolidated.values()].map(row => {
    for (const field of quantityFields) row[field] = round(row[field]);
    row.totalQty = round(row.openingQty + row.purchaseQty + row.transferInQty + row.productionQty);
    row.totalSale = round(row.alaCarteSale + row.swiggySale + row.zomatoSale);
    row.totalConsumptionQty = round(row.totalSale + row.saleChallan + row.transferOutQty + row.returnQty + row.wastageQty + row.staffQty + row.consumptionQty);
    row.closingQty = round(row.totalQty - row.totalConsumptionQty);
    row.varianceQty = round(row.physicalQty - row.closingQty);
    row.varianceType = row.varianceQty < 0 ? 'shortage' : row.varianceQty > 0 ? 'surplus' : 'zero';
    delete row.factor;
    return row;
  }).filter(row => (!groupFilter || groupFilter === 'all' || normalize(row.group).includes(normalize(groupFilter))) &&
    (!search || [row.productName, row.group, row.subGroup, ...row.sourceProducts.flatMap(p => [p.productName, p.productId])].some(value => normalize(value).includes(normalize(search)))))
    .sort((a, b) => a.group.localeCompare(b.group) || a.subGroup.localeCompare(b.subGroup) || a.productName.localeCompare(b.productName));
}
function getProductReportMapping(productName) {
  const mapping = mappings.get(normalize(productName));
  return mapping ? { ...mapping } : null;
}
function convertProductQuantity(productName, sourceUnit, quantity) {
  const mapping = getProductReportMapping(productName);
  const unitConflict = mapping && mapping.factor === 1 && normalize(mapping.productName) === normalize(productName) && mapping.unit !== normalizeUnit(sourceUnit);
  const conversionQty = mapping?.factor ?? 1;
  return {
    productName: mapping?.productName || productName,
    conversionQty,
    finalQty: round((Number(quantity) || 0) * conversionQty),
    finalUnit: unitConflict ? normalizeUnit(sourceUnit) : mapping?.unit || normalizeUnit(sourceUnit),
    mappingStatus: unitConflict ? 'unit-conflict' : mapping ? 'mapped' : conflicts.has(normalize(productName)) ? 'conflict' : 'unmapped'
  };
}
module.exports = { consolidateStockRows, getProductReportMapping, convertProductQuantity, mappingConflicts: [...conflicts] };
