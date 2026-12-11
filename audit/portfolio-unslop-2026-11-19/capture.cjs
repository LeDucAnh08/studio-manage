// Unslop audit: public portfolio only. No session or business mutations.
// Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');
async function main() {
  const out = path.join(__dirname, process.argv[2] || 'before');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disk-cache-size=1', '--media-cache-size=1'] });
  const result = { screens: [], errors: [], blockedMutations: [] };
  try {
    const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1440, height: 960 } });
    await context.route('**/api/**', route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
        result.blockedMutations.push(new URL(route.request().url()).pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => result.errors.push(error.message));
    await page.goto('http://localhost:4001/portfolio', { waitUntil: 'networkidle' });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const image of document.images) image.loading = 'eager';
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
          scrollTo(0, y);
          await new Promise(resolve => setTimeout(resolve, 60));
        }
        await Promise.race([Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(resolve => { i.onload = i.onerror = resolve; }))), new Promise(resolve => setTimeout(resolve, 5000))]);
        document.activeElement?.blur();
        scrollTo(0, 0);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.screenshot({ path: path.join(out, `portfolio-${width}.jpg`), fullPage: true, type: 'jpeg', quality: 75 });
      result.screens.push(await page.evaluate(width => ({
        width, route: location.pathname, overflow: document.documentElement.scrollWidth > innerWidth,
        headings: [...document.querySelectorAll('h1,h2')].map(e => ({ text: e.textContent.trim(), size: getComputedStyle(e).fontSize, weight: getComputedStyle(e).fontWeight })),
        sections: [...document.querySelectorAll('.customer-portfolio__band')].map(e => ({ top: Math.round(e.getBoundingClientRect().top + scrollY), height: Math.round(e.getBoundingClientRect().height) })),
        missingImages: [...document.images].filter(e => !e.naturalWidth).length,
        heroImageTop: Math.round(document.querySelector('.customer-portfolio__hero-images').getBoundingClientRect().top),
        logoWidth: Math.round(document.querySelector('.customer-portfolio__about-logo').getBoundingClientRect().width),
        mosaicCount: document.querySelectorAll('.customer-portfolio__about-mosaic > .customer-image').length,
        imageStates: [...document.querySelectorAll('.customer-image')].map(e => e.dataset.status),
      }), width));
    }
    console.log(JSON.stringify(result));
  } finally {
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
    await browser.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
