const { chromium } = require('playwright');
const [,, y4m, out] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['camera'] });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4173/');
  await p.click('.card:has-text("Przysiad")');
  await p.click('text=Kamera na żywo');
  await p.waitForSelector('.counter');
  let shot = 0;
  for (let i = 0; i < 40; i++) {
    await p.waitForTimeout(1500);
    const n = await p.textContent('.counter .n');
    if (i === 8) await p.screenshot({ path: `${out}/live.png` });
    if (+n >= 3) break;
  }
  console.log('count', await p.textContent('.counter .n'), await p.textContent('.hud .badge'));
  await p.screenshot({ path: `${out}/live2.png` });
  await p.click('text=Zakończ serię');
  await p.waitForTimeout(1500);
  console.log('after finish has score:', !!(await p.$('.score')), errs.join(' | '));
  await b.close();
})();
