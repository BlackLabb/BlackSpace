/**
 * BTC daily 420x912 — real wheel + CDP two-finger pinch, full OKX history.
 */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const puppeteer = require('/tmp/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ART = '/opt/cursor/artifacts/chart-btc-full-verify';
const sleep = ms => new Promise(r => setTimeout(r, ms));

fs.mkdirSync(ART, { recursive: true });

async function layoutPhone(page) {
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('lang', 'zh');
    document.getElementById('landing-page')?.remove();
    document.documentElement.classList.remove('landing-visible');
    document.getElementById('sidebar')?.style.setProperty('display', 'none');
    const wrap = document.getElementById('app-wrapper');
    wrap.style.cssText = 'display:flex!important;flex-direction:column!important;width:420px!important;height:912px!important;overflow:hidden!important;';
    document.querySelector('.content')?.style.setProperty('flex', '1');
    const vc = document.getElementById('view-charts');
    vc.style.cssText = 'flex:1;min-height:0;display:flex!important;flex-direction:column;';
  });
}

async function snap(page, name) {
  await layoutPhone(page);
  await sleep(150);
  const clip = await page.evaluate(() => {
    const el = document.getElementById('mkt-canvas');
    const r = el?.getBoundingClientRect();
    return r && r.width > 40 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
  });
  if (clip) await page.screenshot({ path: path.join(ART, name), clip });
}

async function snapChartCorner(page, name) {
  await layoutPhone(page);
  await sleep(120);
  const clip = await page.evaluate(() => {
    const el = document.getElementById('mkt-chart') || document.getElementById('mkt-canvas');
    const r = el?.getBoundingClientRect();
    if (!r || r.width < 40) return null;
    const w = Math.min(200, r.width * 0.55);
    const h = Math.min(64, r.height * 0.12);
    return { x: r.left, y: r.bottom - h, width: w, height: h };
  });
  if (clip) await page.screenshot({ path: path.join(ART, name), clip });
}

function summarizeExtents(ext) {
  if (!ext) return null;
  const r = ext.range;
  return {
    span: r ? r.to - r.from : null,
    from: r?.from,
    to: r?.to,
    oldest: ext.visibleOldest,
    newest: ext.visibleNewest,
    count: ext.candleCount,
    newestLoaded: ext.newestLoaded
  };
}

async function wheelZoomInOnce(page) {
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : 200;
    const cy = r ? r.top + r.height * 0.45 : 300;
    layer?.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -120,
      deltaMode: 0,
      clientX: cx,
      clientY: cy,
      bubbles: true,
      cancelable: true
    }));
  });
}

async function wheelZoomOutOnce(page) {
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : 200;
    const cy = r ? r.top + r.height * 0.45 : 300;
    layer?.dispatchEvent(new WheelEvent('wheel', {
      deltaY: 120,
      deltaMode: 0,
      clientX: cx,
      clientY: cy,
      bubbles: true,
      cancelable: true
    }));
  });
}

async function cdpPinchZoomOut(page) {
  const target = await page.evaluate(() => {
    const r = document.getElementById('mkt-draw-layer')?.getBoundingClientRect();
    if (!r) return null;
    return { cx: r.left + r.width / 2, cy: r.top + r.height * 0.45 };
  });
  if (!target) return;
  const client = await page.createCDPSession();
  const mk = (id, x, y) => ({
    x: Math.round(x),
    y: Math.round(y),
    id,
    radiusX: 12,
    radiusY: 12,
    force: 1
  });
  const steps = 14;
  const half0 = 92;
  const half1 = 24;
  for (let s = 0; s <= steps; s++) {
    const half = half0 + (half1 - half0) * (s / steps);
    const type = s === 0 ? 'touchStart' : (s === steps ? 'touchEnd' : 'touchMove');
    const touchPoints = type === 'touchEnd'
      ? []
      : [mk(0, target.cx - half, target.cy), mk(1, target.cx + half, target.cy)];
    await client.send('Input.dispatchTouchEvent', { type, touchPoints });
    await sleep(12);
  }
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle2' });
  await layoutPhone(page);
  await page.evaluate(() => { showApp(); setView('charts'); });
  await page.evaluate(async () => await window.initMarketChart());
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.mkt-wl-row')];
    const btc = rows.find(r => /BTC|比特/.test(r.textContent || '')) || rows[0];
    btc?.click();
  });
  await page.waitForFunction(() => window.__chartMarket?.getVisibleCandleExtent()?.candleCount > 30, { timeout: 120000 });
  await sleep(2000);

  const open = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
  const openPrice = await page.evaluate(() => window.__chartMarket.getCandlePriceRange());
  await snap(page, '01-btc-open-latest.png');

  const wheelMilestones = [20, 100, 101, 102, 106, 110, 116, 117, 120, 180, 220];
  const wheel = [];
  for (let step = 1; step <= 220; step++) {
    await wheelZoomOutOnce(page);
    if (step % 3 === 0) {
      await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
      await sleep(220);
    } else {
      await sleep(85);
    }
    if (wheelMilestones.includes(step)) {
      wheel.push({ step, ...(summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()))) });
    }
  }

  await page.evaluate(() => {
    window.__chartMarket.applyPriceFitToVisible?.();
    window.__chartMarket.syncTimeLabelPadding?.();
  });
  await sleep(400);
  const fullZoom = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
  const fullPrice = await page.evaluate(() => window.__chartMarket.getCandlePriceRange());
  const priceExtent = await page.evaluate(() => window.__chartMarket.getVisibleCandlesPriceExtent?.());
  const layoutLeft = await page.evaluate(() => window.__chartMarket.getLayoutPaddingLeft?.());
  const timeEdgeYear = await page.evaluate(() => window.__chartMarket.probeTimeEdgeYear?.());
  await snap(page, '05-btc-full-zoom-out.png');

  const zoomIn = [];
  for (let i = 0; i < 5; i++) {
    await wheelZoomInOnce(page);
    await sleep(100);
    zoomIn.push({ step: i + 1, ...(summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()))) });
  }

  await page.evaluate(() => window.__chartMarket.resetToLatestChartView());
  await sleep(600);

  const pinch = [];
  for (let i = 0; i < 8; i++) {
    await cdpPinchZoomOut(page);
    await sleep(140);
    const ext = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
    if (ext) pinch.push({ gesture: i + 1, ...ext });
  }

  const regressions = [];
  for (let i = 1; i < wheel.length; i++) {
    const a = wheel[i - 1];
    const b = wheel[i];
    if (a.span != null && b.span != null && b.span < a.span - 2) {
      regressions.push({ shrink: true, steps: [a.step, b.step], spanA: a.span, spanB: b.span, oldestA: a.oldest, oldestB: b.oldest });
    }
    if (a.oldest && b.oldest && b.oldest > a.oldest && b.span != null && a.span != null && b.span <= a.span + 1) {
      regressions.push({ oldestJumpForward: true, steps: [a.step, b.step], oldestA: a.oldest, oldestB: b.oldest });
    }
    if (a.span != null && b.span != null && b.span > a.span + 120 && b.step - a.step <= 1) {
      regressions.push({ spanJump: true, steps: [a.step, b.step], spanA: a.span, spanB: b.span, oldestA: a.oldest, oldestB: b.oldest });
    }
  }
  for (let i = 1; i < zoomIn.length; i++) {
    const a = zoomIn[i - 1];
    const b = zoomIn[i];
    if (a.span != null && b.span != null && b.span > a.span + 4) {
      regressions.push({ zoomInSpanGrow: true, steps: [a.step, b.step], spanA: a.span, spanB: b.span, fromA: a.from, fromB: b.from });
    }
    if (a.from != null && b.from != null && b.from < a.from - 120) {
      regressions.push({ zoomInLeftJump: true, steps: [a.step, b.step], fromA: a.from, fromB: b.from, spanB: b.span });
    }
  }

  const channelEndpointOk = await page.evaluate(() => window.__chartMarket.probeChannelEndpointIndependence?.());

  const report = {
    open,
    openPrice,
    wheel,
    wheel220: wheel.find(w => w.step === 220) || wheel[wheel.length - 1],
    fullZoom,
    fullPrice,
    priceExtent,
    layoutLeftPadding: layoutLeft,
    timeEdgeYear,
    pinch,
    regressions,
    channelEndpointOk,
    zoomIn,
    priceOk: fullPrice && fullPrice.from >= 500,
    priceFloorOk: priceExtent && fullPrice
      && fullPrice.from <= (priceExtent.from + 1) * 1.12
      && fullPrice.from >= 0
      && fullPrice.from < 15000,
    openLatestOk: open && open.span >= 76 && open.span <= 82 && open.newest === open.newestLoaded
  };
  fs.writeFileSync(path.join(ART, 'report.json'), JSON.stringify(report, null, 2));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(ART, 'index.html'));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });