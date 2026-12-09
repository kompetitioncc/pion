// Dumps the raw per-frame poses of one analysis (needs ?debug in BASE) for offline tuning.
const { chromium } = require('playwright');
const fs = require('fs');
const [,, video, ex, out] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on('console', (m) => { if (/frames \d+ via/.test(m.text())) console.log(m.text()); });
  await p.addInitScript(() => localStorage.setItem('pion.demo-pro', String(Date.now() + 7 * 864e5)));
  const base = process.env.BASE || 'http://localhost:4173/';
  await p.goto(base + (base.includes('?') ? '&debug' : '?debug'));
  await p.click(`.card:has-text("${ex}") >> nth=0`);
  await p.waitForSelector('#f-h');
  await p.setInputFiles('input[type=file]', video);
  await p.waitForSelector('.score, .err', { timeout: 900000 });
  fs.writeFileSync(out, JSON.stringify(await p.evaluate(() => window.__pion)));
  await b.close();
})();
