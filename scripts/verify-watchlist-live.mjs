/**
 * Phone watchlist live ticker WS (no full renderLists on tick).
 */
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const puppeteer = require('/tmp/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome-stable',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 2 });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'networkidle0', timeout: 120000 });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('lang', 'zh');
    document.getElementById('landing-page')?.remove();
    document.documentElement.classList.remove('landing-visible');
    localStorage.setItem('bs_mkt_phone_chart', '0');
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => { showApp(); setView('charts'); });
  await page.evaluate(async () => { await window.initMarketChart(); });
  await sleep(2500);
  const listMode = await page.evaluate(() => {
    document.getElementById('view-charts')?.classList.add('is-list');
    document.getElementById('view-charts')?.classList.remove('is-chart');
    return document.getElementById('view-charts')?.classList.contains('is-list');
  });
  await sleep(1500);
  const snap1 = await page.evaluate(() => {
    const wrap = document.querySelector('#mkt-rows [data-wl-key]');
    const nums = wrap?.querySelectorAll('.mkt-wl-metrics .mkt-wl-num');
    return {
      live: window.__chartMarket?.getWatchlistTickerLive?.(),
      key: wrap?.dataset?.wlKey,
      last: nums?.[0]?.textContent
    };
  });
  await sleep(4000);
  const snap2 = await page.evaluate(() => {
    const wrap = document.querySelector('#mkt-rows [data-wl-key]');
    const nums = wrap?.querySelectorAll('.mkt-wl-metrics .mkt-wl-num');
    return { last: nums?.[0]?.textContent };
  });
  await browser.close();
  const out = { listMode, snap1, snap2, wsLive: !!snap1.live };
  console.log(JSON.stringify(out, null, 2));
  if (!snap1.live) process.exit(2);
}

main().catch(e => { console.error(e); process.exit(1); });