// Screenshots of the real app for the sales page (site/). Uses the built-in sample analysis, so no
// person's footage ends up on the site. Run against `npm run preview`:  node e2e/site-shots.cjs site/img
const { chromium } = require('playwright');
const out = process.argv[2] || 'site/img';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  await p.addInitScript(() => localStorage.setItem('pion.demo-pro', String(Date.now() + 7 * 864e5)));
  await p.goto(process.env.BASE || 'http://localhost:4173/');
  await p.waitForSelector('.item');
  await p.click('.item');
  await p.waitForSelector('.score');
  await p.waitForTimeout(1200);
  const shot = async (sel, name) => {
    const el = p.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    await el.screenshot({ path: `${out}/${name}.png` });
  };
  await shot('.stage .side', 'score');
  await shot('section.section:has(h2:has-text("w czasie"))', 'timeline');
  await shot('section.section.two > div:first-child', 'velocity');
  await shot('section.section:has(h2:has-text("Tabela powtórzeń"))', 'table');
  await p.click('.tab:has-text("Plan")');
  await p.waitForTimeout(400);
  await p.click('text=Utwórz plan na 4 tygodnie');
  await p.waitForTimeout(600);
  await shot('.days', 'plan');
  // a phone-sized view of the exercise list
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.goto(process.env.BASE || 'http://localhost:4173/');
  await m.waitForSelector('.card');
  await m.waitForTimeout(500);
  await m.screenshot({ path: `${out}/phone-home.png` });
  await b.close();
})();
