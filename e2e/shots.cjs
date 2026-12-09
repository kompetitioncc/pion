// Screenshots of every screen at laptop and phone widths, light and dark.
const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  for (const [name, vw, vh, scheme] of [['d', 1280, 860, 'light'], ['m', 390, 844, 'light'], ['p', 720, 900, 'dark']]) {
    const p = await b.newPage({ viewport: { width: vw, height: vh }, colorScheme: scheme });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await p.goto('http://localhost:4173/');
    await p.waitForSelector('.item');
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${name}-home.png`, fullPage: true });
    await p.click('.item');
    await p.waitForSelector('.score');
    await p.waitForTimeout(800);
    await p.screenshot({ path: `${out}/${name}-report.png`, fullPage: true });
    await p.click('text=Raport PDF');
    await p.waitForSelector('.sheet');
    await p.screenshot({ path: `${out}/${name}-paywall.png` });
    await p.click('text=Wypróbuj 7 dni za darmo');
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/${name}-report-pro.png`, fullPage: true });
    const dl = p.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await p.click('text=Raport PDF');
    const d = await dl;
    if (d) await d.saveAs(`${out}/${name}-report.pdf`);
    await p.click('.tab:has-text("Historia")');
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/${name}-history.png`, fullPage: true });
    await p.click('.tab:has-text("Konto")');
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/${name}-account.png`, fullPage: true });
    await p.click('.tab:has-text("Trening")');
    await p.click('.card:has-text("Pompka")');
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${out}/${name}-setup.png`, fullPage: true });
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    console.log(name, 'scrollWidth', sw, 'pdf', !!d, errs.join(' | '));
    await p.close();
  }
  await b.close();
})();
