/**
 * Phone verification for Black's four chart items + artifacts.
 * Usage: node scripts/verify-four-chart-items.mjs
 * Requires: local http server on 8765 serving repo root.
 */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const puppeteer = require('/tmp/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ART = '/opt/cursor/artifacts/chart-four-items';
fs.mkdirSync(ART, { recursive: true });

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function prepPhoneChart(page) {
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('bs_mkt_plot_ind_fold', 'expanded');
    showApp();
    setView('charts');
  });
  await page.evaluate(async () => await window.initMarketChart());
  await page.evaluate(() => {
    document.getElementById('landing-page').style.display = 'none';
    document.getElementById('app-wrapper').style.height = '912px';
    document.getElementById('view-charts').style.flex = '1';
    window.dispatchEvent(new Event('resize'));
  });
  await page.evaluate(() => document.querySelector('.mkt-wl-row')?.click());
  await page.waitForFunction(
    () => document.getElementById('mkt-draw-layer')?.getBoundingClientRect().width > 80,
    { timeout: 90000 }
  );
  await sleep(2500);
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    args: ['--no-sandbox', '--font-render-hinting=none']
  });
  const page = await browser.newPage();
  await page.setUserAgent(UA);
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

  await prepPhoneChart(page);

  const zoomOutDeltas = [];
  let prevSpan = await page.evaluate(() => {
    const r = window.__chartMarket.getTimeScaleSnapshot()?.range;
    return r ? r.to - r.from : null;
  });
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => window.__chartMarket.zoomOutRepeated(1));
    await sleep(150);
    const span = await page.evaluate(() => {
      const r = window.__chartMarket.getTimeScaleSnapshot()?.range;
      return r ? r.to - r.from : null;
    });
    if (prevSpan != null && span != null) zoomOutDeltas.push(span - prevSpan);
    prevSpan = span;
  }
  const zoomInDeltas = [];
  for (let i = 0; i < 6; i++) {
    const before = await page.evaluate(() => window.__chartMarket.getTimeScaleSnapshot()?.barSpacing);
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
    await sleep(120);
    const after = await page.evaluate(() => window.__chartMarket.getTimeScaleSnapshot()?.barSpacing);
    if (before != null && after != null) zoomInDeltas.push(after - before);
  }

  const back = await page.evaluate(() => {
    const back = document.getElementById('mkt-back');
    const svg = back?.querySelector('svg');
    const br = svg?.getBoundingClientRect();
    const bb = back?.getBoundingClientRect();
    if (!br || !bb) return null;
    const cxIcon = (br.left + br.right) / 2;
    const cyIcon = (br.top + br.bottom) / 2;
    const cxBtn = (bb.left + bb.right) / 2;
    const cyBtn = (bb.top + bb.bottom) / 2;
    return {
      dx: cxIcon - cxBtn,
      dy: cyIcon - cyBtn,
      ok: Math.abs(cxIcon - cxBtn) < 2.5 && Math.abs(cyIcon - cyBtn) < 2.5
    };
  });

  const legend = await page.evaluate(() => {
    const lg = document.getElementById('mkt-plot-legend');
    const ohlc = document.getElementById('mkt-plot-ohlc');
    const fold = document.getElementById('mkt-legend-fold');
    const chart = document.getElementById('mkt-chart');
    const ohlcR = ohlc?.getBoundingClientRect();
    const chartR = chart?.getBoundingClientRect();
    const foldR = fold?.getBoundingClientRect();
    return {
      collapsed: lg?.classList.contains('is-collapsed'),
      ohlcDisplay: ohlc ? getComputedStyle(ohlc).display : '',
      foldText: fold?.textContent?.trim(),
      ohlcOverflow: ohlcR && chartR ? ohlcR.right > chartR.right - 48 : null,
      foldW: foldR?.width
    };
  });

  await page.evaluate(() => document.getElementById('mkt-float-draw')?.click());
  await sleep(400);
  const channel = await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    if (!layer) return { ok: false, reason: 'no layer' };
    const r = layer.getBoundingClientRect();
    const p0 = { x: r.width * 0.32, y: r.height * 0.42 };
    const p1 = { x: r.width * 0.62, y: r.height * 0.38 };
    const fire = (type, pt, moved) => {
      const base = {
        clientX: r.left + pt.x,
        clientY: r.top + pt.y,
        pointerId: 42,
        bubbles: true,
        pointerType: 'touch',
        button: 0
      };
      layer.dispatchEvent(new PointerEvent(type, type === 'pointermove' && moved
        ? { ...base, clientX: r.left + moved.x, clientY: r.top + moved.y }
        : base));
    };
    fire('pointerdown', p0);
    fire('pointermove', p0, { x: p0.x + 1, y: p0.y });
    fire('pointerup', p0);
    fire('pointerdown', p1);
    fire('pointermove', p1, { x: p1.x + 1, y: p1.y });
    fire('pointerup', p1);
    return { drew: true, paneW: r.width };
  });
  await sleep(500);
  await page.screenshot({ path: path.join(ART, '04-channel-draw.png') });

  const price = await page.evaluate(() => {
    const pr = window.__chartMarket.getCandlePriceRange();
    const ext = window.__chartMarket.getVisibleCandlesPriceExtent();
    return { pr, ext, priceOk: pr && pr.from >= 0 };
  });

  await page.screenshot({ path: path.join(ART, '01-phone-chart-overview.png'), fullPage: false });
  const dock = await page.$('#mkt-float-dock');
  if (dock) {
    try {
      await dock.screenshot({ path: path.join(ART, '02-float-dock-back.png') });
    } catch (_) {}
  }
  const legEl = await page.$('#mkt-plot-legend');
  if (legEl) {
    try {
      await legEl.screenshot({ path: path.join(ART, '03-plot-legend-collapsed.png') });
    } catch (_) {}
  }

  const report = {
    zoom: {
      zoomOutDeltas,
      zoomOutMedian: median(zoomOutDeltas),
      zoomInBarSpacingDeltas: zoomInDeltas,
      zoomInMedian: median(zoomInDeltas)
    },
    price,
    back,
    legend,
    channel
  };
  fs.writeFileSync(path.join(ART, 'report.json'), JSON.stringify(report, null, 2));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(ART, 'index.html'));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
  console.log('artifacts:', ART);
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});