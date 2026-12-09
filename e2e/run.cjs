// End-to-end: real MediaPipe on a real video in headless Chromium.
const { chromium } = require('playwright');
const [,, video, ex = 'Przysiad', out = '/tmp/shots', w = '1280', h = '860'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || /analysis took|frames \d+/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await p.goto(process.env.BASE || 'http://localhost:4173/');
  await p.waitForSelector('.card');
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/home.png`, fullPage: true });
  if (video) {
    await p.click(`.card:has-text("${ex}")`);
    await p.waitForSelector('#f-h');
    await p.screenshot({ path: `${out}/setup.png`, fullPage: true });
    await p.setInputFiles('input[type=file]', video);
    const t0 = Date.now();
    await p.waitForTimeout(6000);
    await p.screenshot({ path: `${out}/process.png` });
    await p.waitForSelector('.score', { timeout: 600000 });
    console.log('analysis wall time', ((Date.now() - t0) / 1000).toFixed(1), 's');
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/report.png`, fullPage: true });
    const txt = await p.evaluate(() => document.querySelector('.side')?.innerText);
    console.log(txt);
    const findings = await p.evaluate(() => [...document.querySelectorAll('.finding')].map((f) => f.innerText.replace(/\n/g, ' | ')));
    console.log(findings.join('\n'));
    const warn = await p.evaluate(() => [...document.querySelectorAll('.note')].map((f) => f.innerText));
    console.log(warn.join('\n'));
  }
  console.log(errs.join('\n'));
  await b.close();
})();
