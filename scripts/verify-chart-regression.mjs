/**
 * Regression: phone open on latest, gradual zoom, artifacts with real chart frames.
 */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const puppeteer = require('/tmp/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ART = '/opt/cursor/artifacts/chart-regression-fix';
const sleep = ms => new Promise(r => setTimeout(r, ms));

fs.mkdirSync(ART, { recursive: true });

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';

async function layoutPhoneChartShell(page) {
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.getElementById('landing-page')?.remove();
    document.documentElement.classList.remove('landing-visible');
    document.getElementById('sidebar')?.style.setProperty('display', 'none');
    const wrap = document.getElementById('app-wrapper');
    wrap.style.cssText = 'display:flex!important;flex-direction:column!important;width:420px!important;height:912px!important;overflow:hidden!important;';
    const content = document.querySelector('.content');
    if (content) { content.style.flex = '1'; content.style.minHeight = '0'; }
    const vc = document.getElementById('view-charts');
    vc.style.cssText = 'flex:1;min-height:0;display:flex!important;flex-direction:column;';
  });
}

async function openPhoneBtcDaily(page) {
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle2' });
  await layoutPhoneChartShell(page);
  await page.evaluate(() => {
    if (typeof showApp === 'function') showApp();
    setView('charts');
  });
  await page.evaluate(async () => await window.initMarketChart());
  await page.evaluate(() => {
    document.documentElement.classList.remove('landing-visible');
    const landing = document.getElementById('landing-page');
    if (landing) landing.style.display = 'none';
    const wrap = document.getElementById('app-wrapper');
    if (wrap) { wrap.style.height = '912px'; wrap.style.display = 'flex'; wrap.style.flexDirection = 'column'; }
    const vc = document.getElementById('view-charts');
    if (vc) { vc.style.flex = '1'; vc.style.minHeight = '0'; }
    window.dispatchEvent(new Event('resize'));
  });
  await page.evaluate(() => document.querySelector('.mkt-wl-row')?.click());
  await page.waitForFunction(() => {
    const ext = window.__chartMarket?.getVisibleCandleExtent?.();
    const layer = document.getElementById('mkt-draw-layer');
    return ext && ext.candleCount > 20 && layer && layer.clientWidth > 80;
  }, { timeout: 120000 });
  await page.waitForFunction(() => {
    const ov = document.getElementById('mkt-overlay');
  if (!ov) return true;
  return !ov.offsetParent || getComputedStyle(ov).display === 'none' || ov.textContent === '';
  }, { timeout: 60000 }).catch(() => {});
  await sleep(800);
}

async function snapChart(page, name) {
  await layoutPhoneChartShell(page);
  await sleep(120);
  const clip = await page.evaluate(() => {
    const el = document.getElementById('mkt-chart');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return null;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
  if (clip) {
    await page.screenshot({ path: path.join(ART, name), clip });
    return true;
  }
  await page.screenshot({ path: path.join(ART, name) });
  return false;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  await page.setUserAgent(UA);
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  await openPhoneBtcDaily(page);

  const open = await page.evaluate(() => {
    const ext = window.__chartMarket.getVisibleCandleExtent();
    const r = ext?.range;
    const last = window.__chartMarket.getBarSpreadCheck();
    const header = document.getElementById('mkt-last')?.textContent?.trim();
    const price = ext?.visibleNewest;
    const count = ext?.candleCount;
    const nearLatest = price && count && ext?.newestLoaded && price >= ext.newestLoaded.slice(0, 7);
    return {
      range: r,
      span: r ? r.to - r.from : null,
      visibleOldest: ext?.visibleOldest,
      visibleNewest: ext?.visibleNewest,
      newestLoaded: ext?.newestLoaded,
      oldestLoaded: ext?.oldestLoaded,
      header,
      nearLatest,
      fromGtZero: r ? r.from > 50 : null
    };
  });

  await snapChart(page, '01-open-latest.png');

  const zoomOut = [];
  let prevSpan = open.span;
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => window.__chartMarket.zoomOutRepeated(1));
    await sleep(200);
    try {
      await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
    } catch (_) {}
    await sleep(100);
    const snap = await page.evaluate(() => {
      const r = window.__chartMarket.getVisibleCandleExtent()?.range;
      return r ? { span: r.to - r.from, from: r.from, to: r.to, oldest: window.__chartMarket.getVisibleCandleExtent()?.visibleOldest } : null;
    });
    if (snap && prevSpan != null) zoomOut.push({ step: i + 1, delta: snap.span - prevSpan, ...snap });
    prevSpan = snap?.span ?? prevSpan;
  }

  await snapChart(page, '02-zoomed-out-history.png');

  const zoomIn = [];
  for (let i = 0; i < 6; i++) {
    const before = await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()?.range);
    await page.evaluate(() => {
      const layer = document.getElementById('mkt-draw-layer');
      const r = layer.getBoundingClientRect();
      layer.dispatchEvent(new WheelEvent('wheel', {
        deltaY: -100,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height * 0.45,
        bubbles: true,
        cancelable: true
      }));
    });
    await sleep(150);
    const after = await page.evaluate(() => window.__chartMarket.getVisibleCandleExtent()?.range);
    if (before && after) {
      zoomIn.push({
        step: i + 1,
        spanBefore: before.to - before.from,
        spanAfter: after.to - after.from,
        delta: (after.to - after.from) - (before.to - before.from)
      });
    }
  }

  const back = await page.evaluate(() => {
    const back = document.getElementById('mkt-back');
    const svg = back?.querySelector('svg');
    const br = svg?.getBoundingClientRect();
    const bb = back?.getBoundingClientRect();
    if (!br || !bb) return null;
    return {
      dx: (br.left + br.right) / 2 - (bb.left + bb.right) / 2,
      dy: (br.top + br.bottom) / 2 - (bb.top + bb.bottom) / 2
    };
  });

  const legend = await page.evaluate(() => ({
    collapsed: document.getElementById('mkt-plot-legend')?.classList.contains('is-collapsed'),
    fold: document.getElementById('mkt-legend-fold')?.textContent?.trim(),
    ohlcHidden: getComputedStyle(document.getElementById('mkt-plot-ohlc')).display === 'none'
  }));

  await snapChart(page, '03-after-zoom-in.png');

  await page.evaluate(() => document.getElementById('mkt-float-draw')?.click());
  await sleep(500);
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer.getBoundingClientRect();
    const p0 = { x: r.width * 0.3, y: r.height * 0.4 };
    const p1 = { x: r.width * 0.55, y: r.height * 0.36 };
    const fire = (type, pt) => layer.dispatchEvent(new PointerEvent(type, {
      clientX: r.left + pt.x,
      clientY: r.top + pt.y,
      pointerId: 7,
      bubbles: true,
      pointerType: 'touch',
      button: 0
    }));
    fire('pointerdown', p0);
    fire('pointerup', p0);
    fire('pointerdown', p1);
    fire('pointerup', p1);
  });
  await sleep(400);
  await snapChart(page, '04-channel.png');

  const dock = await page.$('#mkt-float-dock');
  if (dock) {
    try {
      await dock.screenshot({ path: path.join(ART, '05-back-button-dock.png') });
    } catch (_) {}
  }

  const price = await page.evaluate(() => {
    const pr = window.__chartMarket.getCandlePriceRange();
    return { pr, ok: pr && pr.from >= 0 };
  });

  const report = {
    open,
    zoomOut,
    zoomIn,
    back,
    legend,
    price,
    openOk: open.fromGtZero === true || (open.visibleNewest === open.newestLoaded),
    maxZoomOutJump: Math.max(0, ...zoomOut.map(z => Math.abs(z.delta || 0)))
  };
  fs.writeFileSync(path.join(ART, 'report.json'), JSON.stringify(report, null, 2));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(ART, 'index.html'));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
  console.log('artifacts:', ART);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});