/**
 * BTC daily 420x912 — real wheel + touch pinch, full OKX history.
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

async function snapChartCorner(page, name, corner) {
  await layoutPhone(page);
  await sleep(120);
  const clip = await page.evaluate((which) => {
    const el = document.getElementById('mkt-canvas');
    const r = el?.getBoundingClientRect();
    if (!r || r.width < 40) return null;
    const w = Math.min(160, r.width * 0.42);
    const h = Math.min(72, r.height * 0.12);
    if (which === 'left-year') {
      return { x: r.left, y: r.bottom - h, width: w, height: h };
    }
  }, corner);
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

  const wheelMilestones = [20, 25, 30, 50, 55, 75, 80, 100, 102, 106, 110, 120];
  const wheel = [];
  for (let step = 1; step <= 120; step++) {
    await wheelZoomOutOnce(page);
    if (step % 3 === 0) {
      await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
      await sleep(220);
    } else {
      await sleep(90);
    }
    if (wheelMilestones.includes(step)) {
      wheel.push({ step, ...(summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()))) });
    }
  }
  for (let extra = 0; extra < 60; extra++) {
    const ext = await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent());
    if (ext?.visibleOldest && ext.visibleOldest <= '2017-11-01') break;
    await wheelZoomOutOnce(page);
    if (extra % 2 === 0) await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
    await sleep(100);
  }

  await page.evaluate(() => {
    window.__chartMarket.applyPriceFitToVisible?.();
  });
  await sleep(400);
  const fullZoom = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
  const fullPrice = await page.evaluate(() => window.__chartMarket.getCandlePriceRange());
  const fullVol = await page.evaluate(() => window.__chartMarket.getVolumePriceScaleRange());
  await snap(page, '05-btc-full-zoom-out.png');
  await snapChartCorner(page, '05b-left-year-label.png', 'left-year');

  await snap(page, '02-btc-zoomed-historical.png');

  await page.evaluate(() => window.__chartMarket.resetToLatestChartView());
  await sleep(600);

  const pinch = [];
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => window.__chartMarket.simulateFullPinchZoomOut(14));
    await sleep(120);
    const ext = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
    if (ext) pinch.push({ gesture: i + 1, ...ext });
  }

  for (let i = 0; i < 30; i++) {
    await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
    await sleep(120);
    const n = await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()?.candleCount || 0);
    if (n >= 2300) break;
  }
  await page.evaluate(() => {
    window.__chartMarket.setLogicalRange(-23, 420);
    window.__chartMarket.applyPriceFitToVisible();
  });
  await sleep(400);
  const histPrice = await page.evaluate(() => window.__chartMarket.getCandlePriceRange());
  const volScale = await page.evaluate(() => window.__chartMarket.getVolumePriceScaleRange());
  const deepView = summarizeExtents(await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()));
  await snap(page, '02b-btc-deep-history-price.png');

  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => {
      const layer = document.getElementById('mkt-draw-layer');
      const r = layer.getBoundingClientRect();
      layer.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.45, bubbles: true }));
    });
    await sleep(60);
  }

  await page.evaluate(() => {
    const sheet = document.getElementById('mkt-draw-sheet');
    if (sheet && !sheet.hidden) sheet.hidden = true;
    document.querySelectorAll('.mkt-tool[data-draw="channel"]')[0]?.click();
  });
  await sleep(400);
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer.getBoundingClientRect();
    const fire = (t, x, y) => layer.dispatchEvent(new PointerEvent(t, {
      clientX: r.left + x, clientY: r.top + y, pointerId: 11, bubbles: true, pointerType: 'touch', button: 0
    }));
    fire('pointerdown', 100, 200);
    fire('pointermove', 101, 200);
    fire('pointerup', 101, 200);
    fire('pointerdown', 240, 170);
    fire('pointermove', 241, 170);
    fire('pointerup', 241, 170);
  });
  await sleep(600);
  await snap(page, '03-btc-channel-segment.png');

  const dock = await page.evaluate(() => {
    const d = document.getElementById('mkt-float-dock')?.getBoundingClientRect();
    return d ? { x: d.x, y: d.y, w: d.width, h: d.height } : null;
  });
  if (dock) {
    await page.screenshot({
      path: path.join(ART, '04-btc-back-dock.png'),
      clip: { x: dock.x, y: dock.y, width: dock.w, height: dock.h }
    });
  }

  const legend = await page.evaluate(() => ({
    fold: document.getElementById('mkt-legend-fold')?.textContent?.trim(),
    collapsed: document.getElementById('mkt-plot-legend')?.classList.contains('is-collapsed'),
    ohlcOff: getComputedStyle(document.getElementById('mkt-plot-ohlc')).display === 'none'
  }));

  const regressions = [];
  for (let i = 1; i < wheel.length; i++) {
    const a = wheel[i - 1];
    const b = wheel[i];
    if (a.span != null && b.span != null && b.span < a.span - 2) {
      regressions.push({ shrink: true, steps: [a.step, b.step], spanA: a.span, spanB: b.span, oldestA: a.oldest, oldestB: b.oldest });
    }
    const anchored = b.to != null && b.count != null && b.to >= b.count - 12;
    if (anchored && b.newestLoaded && b.newest && b.newest < b.newestLoaded.slice(0, 7)) {
      regressions.push({ lostLatest: true, step: b.step, newest: b.newest, newestLoaded: b.newestLoaded });
    }
    if (a.oldest && b.oldest && b.oldest > a.oldest && b.span != null && a.span != null && b.span < a.span) {
      regressions.push({ oldestJumpForward: true, steps: [a.step, b.step], oldestA: a.oldest, oldestB: b.oldest });
    }
  }

  const report = {
    open,
    openPrice,
    wheel,
    fullZoom,
    fullPrice,
    fullVol,
    histPrice,
    volScale,
    deepView,
    pinch,
    legend,
    regressions,
    priceOk: fullPrice && fullPrice.from >= 0 && (!fullVol || fullVol.from >= 0),
    volOk: !fullVol || fullVol.from >= 0
  };
  fs.writeFileSync(path.join(ART, 'report.json'), JSON.stringify(report, null, 2));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(ART, 'index.html'));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });