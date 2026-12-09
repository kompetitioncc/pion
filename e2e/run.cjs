// End-to-end: real MediaPipe on a real video in headless Chromium.
const { chromium } = require('playwright');
const [,, video, ex = 'Przysiad', out = '/tmp/shots', w = '1280', h = '860'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: Number(process.env.DPR || 1) });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error' || /analysis took|frames[: ]/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  // PRO=1 starts the demo Pro trial so Pro exercises and metrics are open
  if (process.env.PRO) await p.addInitScript(() => localStorage.setItem('pion.demo-pro', String(Date.now() + 7 * 864e5)));
  await p.goto(process.env.BASE || 'http://localhost:4173/');
  await p.waitForSelector('.card');
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/home.png`, fullPage: true });
  if (video) {
    await p.click(`.card:has-text("${ex}") >> nth=0`);
    await p.waitForSelector('#f-h');
    await p.screenshot({ path: `${out}/setup.png`, fullPage: true });
    await p.setInputFiles('input[type=file]', video);
    // longer clips open the trim screen first; TRIM="13,43" keeps only that part (seconds)
    await p.waitForSelector('.trim, .screen canvas', { timeout: 30000 });
    if (await p.locator('.trim').count()) {
      await p.waitForFunction(() => Number(document.querySelector('#trim-pos')?.getAttribute('max')) > 1);
      if (process.env.TRIM) {
        const [a, z] = process.env.TRIM.split(',').map(Number);
        await p.locator('#trim-pos').fill(String(z));
        await p.click('text=Koniec tutaj');
        await p.locator('#trim-pos').fill(String(a));
        await p.click('text=Początek tutaj');
        console.log('trim:', await p.locator('.side p', { hasText: /^Fragment/ }).innerText());
      }
      await p.screenshot({ path: `${out}/trim.png` });
      await p.click('button:has-text("Analizuj")');
    }
    const t0 = Date.now();
    await p.waitForTimeout(6000);
    await p.screenshot({ path: `${out}/process.png` });
    await p.waitForSelector('.score, .err', { timeout: 600000 });
    console.log('analysis wall time', ((Date.now() - t0) / 1000).toFixed(1), 's');
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/report.png`, fullPage: true });
    const txt = await p.evaluate(() => document.querySelector('.side')?.innerText);
    console.log(txt);
    const findings = await p.evaluate(() => [...document.querySelectorAll('.finding')].map((f) => f.innerText.replace(/\n/g, ' | ')));
    console.log(findings.join('\n'));
    const warn = await p.evaluate(() => [...document.querySelectorAll('.note')].map((f) => f.innerText));
    console.log(warn.join('\n'));
    // EXPORT=1: burn the lines into an MP4 and keep the file
    if (process.env.EXPORT) {
      const btn = p.locator('button:has-text("Wideo z liniami")');
      if (!(await btn.count())) console.log('export: button hidden (no VideoEncoder or unreliable clip)');
      else {
        const t1 = Date.now();
        const dl = p.waitForEvent('download', { timeout: 600000 });
        await btn.click();
        const got = await Promise.race([dl, p.waitForSelector('.toast', { timeout: 600000 }).then(async (e) => ({ toast: await e.innerText() }))]);
        if (got.toast) console.log('export toast:', got.toast);
        else {
          await got.saveAs(`${out}/export.mp4`);
          console.log('export saved', ((Date.now() - t1) / 1000).toFixed(1), 's');
        }
      }
    }
  }
  console.log(errs.join('\n'));
  await b.close();
})();
