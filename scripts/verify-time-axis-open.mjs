/**
 * Open-view time axis must show month/day labels (not blank).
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
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
  await page.setViewport({ width: 420, height: 912, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle2', timeout: 120000 });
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
    showApp();
    setView('charts');
  });
  await page.evaluate(async () => { await window.initMarketChart(); });
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.mkt-wl-row')];
    const btc = rows.find(r => /BTC|比特/.test(r.textContent || '')) || rows[0];
    btc?.click();
  });
  await page.waitForFunction(() => window.__chartMarket?.getVisibleCandleExtent()?.candleCount > 30, { timeout: 120000 });
  await sleep(2000);
  const open = await page.evaluate(() => {
    window.__chartMarket.syncTimeLabelPadding?.();
    const ext = window.__chartMarket.getVisibleCandleExtent();
    const probe = window.__chartMarket.probeTimeEdgeYear?.();
    return { span: ext?.range ? ext.range.to - ext.range.from : null, probe };
  });
  await browser.close();
  console.log(JSON.stringify(open, null, 2));
  if (open.probe?.htmlYears) process.exit(2);
  if (!open.span || open.span < 70 || open.span > 85) process.exit(3);
}

main().catch(e => { console.error(e); process.exit(1); });