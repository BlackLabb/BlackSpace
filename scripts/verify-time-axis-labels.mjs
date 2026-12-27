/**
 * Phone BTC daily — time-axis label clips at wheel ~100, full zoom, zoom-in.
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

async function wheelZoomOutOnce(page) {
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : 200;
    const cy = r ? r.top + r.height * 0.45 : 300;
    layer?.dispatchEvent(new WheelEvent('wheel', {
      deltaY: 120, deltaMode: 0, clientX: cx, clientY: cy, bubbles: true, cancelable: true
    }));
  });
}

async function wheelZoomInOnce(page) {
  await page.evaluate(() => {
    const layer = document.getElementById('mkt-draw-layer');
    const r = layer?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : 200;
    const cy = r ? r.top + r.height * 0.45 : 300;
    layer?.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -120, deltaMode: 0, clientX: cx, clientY: cy, bubbles: true, cancelable: true
    }));
  });
}

async function snapTimeAxis(page, name) {
  await layoutPhone(page);
  await sleep(200);
  const clip = await page.evaluate(() => {
    const el = document.getElementById('mkt-chart') || document.getElementById('mkt-canvas');
    const r = el?.getBoundingClientRect();
    if (!r || r.width < 40) return null;
    const h = Math.min(56, r.height * 0.1);
    return { x: r.left, y: r.bottom - h, width: r.width, height: h };
  });
  if (clip) await page.screenshot({ path: path.join(ART, name), clip });
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle2', timeout: 120000 });
  await layoutPhone(page);
  await page.evaluate(() => { showApp(); setView('charts'); });
  await page.evaluate(async () => { await window.initMarketChart(); });
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.mkt-wl-row')];
    const btc = rows.find(r => /BTC|比特/.test(r.textContent || '')) || rows[0];
    btc?.click();
  });
  await page.waitForFunction(() => window.__chartMarket?.getVisibleCandleExtent()?.candleCount > 30, { timeout: 120000 });
  await sleep(2000);

  for (let step = 1; step <= 100; step++) {
    await wheelZoomOutOnce(page);
    if (step % 3 === 0) {
      await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
      await sleep(180);
    } else await sleep(70);
  }
  await page.evaluate(() => window.__chartMarket.syncTimeLabelPadding?.());
  await sleep(600);
  const at100 = await page.evaluate(() => {
    window.__chartMarket.syncTimeLabelPadding?.();
    return window.__chartMarket.probeTimeEdgeYear?.();
  });
  await snapTimeAxis(page, 'time-axis-wheel-100.png');

  for (let step = 101; step <= 220; step++) {
    await wheelZoomOutOnce(page);
    if (step % 3 === 0) {
      await page.evaluate(async () => await window.__chartMarket.loadOlderChartHistoryNow());
      await sleep(180);
    } else await sleep(55);
  }
  await sleep(600);
  const full = await page.evaluate(() => {
    window.__chartMarket.syncTimeLabelPadding?.();
    return window.__chartMarket.probeTimeEdgeYear?.();
  });
  await snapTimeAxis(page, 'time-axis-full-zoom.png');

  for (let i = 0; i < 5; i++) {
    await wheelZoomInOnce(page);
    await sleep(100);
  }
  await sleep(600);
  const zoomIn = await page.evaluate(() => {
    window.__chartMarket.syncTimeLabelPadding?.();
    return window.__chartMarket.probeTimeEdgeYear?.();
  });
  await snapTimeAxis(page, 'time-axis-zoom-in-5.png');

  const report = { at100, full, zoomIn };
  fs.writeFileSync(path.join(ART, 'time-axis-labels.json'), JSON.stringify(report, null, 2));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(ART, 'index.html'));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });