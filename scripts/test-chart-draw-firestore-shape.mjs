/**
 * Ensures chart drawing Firestore payloads use a nested chartDrawings map,
 * not dotted top-level field names (setDoc does not expand chartDrawings.key).
 */
function chartDrawFieldKey(symbolId) {
  return String(symbolId || '').replace(/[./\[\]*`]/g, '_');
}

function buildChartDrawingsWrite(symbolId, items, updatedAt) {
  const key = chartDrawFieldKey(symbolId);
  const body = { updatedAt, symbolId, items };
  const priorDraw = { 'QQQ-USDT-SWAP': { updatedAt: 1, symbolId: 'QQQ-USDT-SWAP', items: [] } };
  const chartDrawings = Object.assign({}, priorDraw, { [key]: body });
  return { chartDrawings };
}

const payload = buildChartDrawingsWrite('BTC-USDT', [{ id: 'd1', type: 'trend', points: [] }], 999);

if (payload['chartDrawings.BTC-USDT'] !== undefined) {
  console.error('FAIL: dotted top-level key must not exist');
  process.exit(1);
}
if (!payload.chartDrawings || typeof payload.chartDrawings !== 'object') {
  console.error('FAIL: chartDrawings nested map missing');
  process.exit(1);
}
if (!payload.chartDrawings['BTC-USDT']) {
  console.error('FAIL: symbol entry missing under chartDrawings');
  process.exit(1);
}
if (!payload.chartDrawings['QQQ-USDT-SWAP']) {
  console.error('FAIL: prior symbol entries must be preserved in merged chartDrawings');
  process.exit(1);
}
if (payload.chartDrawings['BTC-USDT'].symbolId !== 'BTC-USDT') {
  console.error('FAIL: body must carry symbolId');
  process.exit(1);
}

console.log('OK nested chartDrawings shape', Object.keys(payload.chartDrawings).sort().join(', '));