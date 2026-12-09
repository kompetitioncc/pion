// Accessibility check (axe-core, WCAG 2.1 A/AA) of every screen, light and dark. Run against `npm run preview`.
const { chromium } = require('playwright');
const axe = require('axe-core');
(async () => {
  const b = await chromium.launch();
  let total = 0;
  for (const scheme of ['light', 'dark']) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    await p.addInitScript(() => localStorage.setItem('pion.demo-pro', String(Date.now() + 7 * 864e5)));
    await p.goto(process.env.BASE || 'http://localhost:4173/');
    await p.waitForSelector('.item');
    const check = async (label) => {
      await p.waitForTimeout(400);
      await p.addScriptTag({ content: axe.source });
      const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] }));
      for (const v of r.violations) {
        total++;
        console.log(`[${scheme}] ${label}: ${v.id} (${v.impact}) ${v.help}`);
        for (const n of v.nodes.slice(0, 4)) console.log('    ', n.target.join(' '), '|', (n.failureSummary || '').split('\n').slice(1, 2).join(' ').slice(0, 160));
      }
    };
    await check('home');
    await p.click('.item'); await p.waitForSelector('.score'); await check('report');
    await p.click('.tab:has-text("Historia")'); await check('history');
    await p.click('.tab:has-text("Plan")'); await check('plan-form');
    await p.click('label.cond:has-text("krzyża")'); await check('plan-form-health');
    await p.click('text=Utwórz plan na 4 tygodnie'); await check('plan');
    await p.click('.tab:has-text("Konto")'); await check('account');
    await p.click('text=Regulamin'); await check('terms');
    await p.click('.tab:has-text("Trening")'); await p.click('text=Postawa ze zdjęć'); await check('posture');
    await p.click('.tab:has-text("Trening")'); await p.click('.card:has-text("Przysiad")'); await check('setup');
    await p.close();
  }
  console.log('violations', total);
  await b.close();
})();
