// Screenshots of the real app for the sales page (site/). Uses the built-in sample analysis, so no
// person's footage ends up on the site. Run against `npm run preview`:  node e2e/site-shots.cjs site/img
// English shots for the English site:  UI_LANG=en node e2e/site-shots.cjs site/img/en
const { chromium } = require('playwright');
const out = process.argv[2] || 'site/img';
const EN = process.env.UI_LANG === 'en';
const T = (pl, en) => (EN ? en : pl);
const URL0 = (process.env.BASE || 'http://localhost:4173/') + `?lang=${EN ? 'en' : 'pl'}`;
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  await p.addInitScript(() => localStorage.setItem('pion.demo-pro', String(Date.now() + 7 * 864e5)));
  await p.goto(URL0);
  await p.waitForSelector('.item');
  await p.click('.item');
  await p.waitForSelector('.score');
  await p.waitForTimeout(1200);
  const shot = async (sel, name) => {
    const el = p.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    // a margin around the element, so borders and big numbers are not cut at the edge
    const box = await el.boundingBox();
    const pad = 16, sx = await p.evaluate(() => scrollX), sy = await p.evaluate(() => scrollY);
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: true, clip: { x: box.x + sx - pad, y: box.y + sy - pad, width: box.width + 2 * pad, height: box.height + 2 * pad } });
  };
  await shot('.stage .side', 'score');
  await shot(`section.section:has(h2:has-text("${T('w czasie', 'over time')}"))`, 'timeline');
  await shot('section.section.two > div:first-child', 'velocity');
  await shot(`section.section:has(h2:has-text("${T('Tabela powtórzeń', 'Rep table')}"))`, 'table');
  await p.click('.tab:has-text("Plan")');
  await p.waitForTimeout(400);
  await p.click(`text=${T('Utwórz plan na 4 tygodnie', 'Create a 4-week plan')}`);
  await p.waitForTimeout(600);
  await p.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});
  await shot('.days', 'plan');
  // a phone-sized view of the exercise list
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.goto(URL0);
  await m.waitForSelector('.card');
  await m.waitForTimeout(500);
  await m.screenshot({ path: `${out}/phone-home.png` });
  // WebP copies for the site, encoded by the browser itself (no image library needed)
  const fs = require('fs');
  const enc = await b.newPage();
  for (const f of fs.readdirSync(out).filter((n) => n.endsWith('.png'))) {
    const src = 'data:image/png;base64,' + fs.readFileSync(`${out}/${f}`).toString('base64');
    const webp = await enc.evaluate(async (src) => {
      const im = new Image();
      im.src = src;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      c.getContext('2d').drawImage(im, 0, 0);
      return c.toDataURL('image/webp', 0.86).split(',')[1];
    }, src);
    fs.writeFileSync(`${out}/${f.replace(/\.png$/, '.webp')}`, Buffer.from(webp, 'base64'));
  }
  await b.close();
})();
