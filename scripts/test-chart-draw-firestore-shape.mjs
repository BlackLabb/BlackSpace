/**
 * Chart drawing cloud write sends one symbol under nested chartDrawings
 * (no dotted top-level keys, no read-merge of the whole map in the client).
 */
function chartDrawFieldKey(symbolId) {
  return String(symbolId || '').replace(/[./\[\]*`]/g, '_');
}

function buildChartDrawingsWrite(symbolId, items, updatedAt) {
  const key = chartDrawFieldKey(symbolId);
  const body = { updatedAt, symbolId, items };
  return { chartDrawings: { [key]: body } };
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
const keys = Object.keys(payload.chartDrawings);
if (keys.length !== 1 || keys[0] !== 'BTC-USDT') {
  console.error('FAIL: write must include only the changed symbol key, got', keys);
  process.exit(1);
}
if (!payload.chartDrawings['BTC-USDT'].symbolId || payload.chartDrawings['BTC-USDT'].updatedAt !== 999) {
  console.error('FAIL: body must carry symbolId and updatedAt');
  process.exit(1);
}
if (!Array.isArray(payload.chartDrawings['BTC-USDT'].items)) {
  console.error('FAIL: body must carry items array');
  process.exit(1);
}

console.log('OK single-symbol nested chartDrawings write', keys[0]);