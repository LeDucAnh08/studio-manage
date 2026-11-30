const fs = require('node:fs');
const path = require('node:path');
const { chromium, expect } = require('@playwright/test');
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const result = { widths: [], errors: [], blockedMutations: [] };
  try {
    const context = await browser.newContext();
    await context.route('**/api/**', route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
        result.blockedMutations.push(route.request().method());
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => result.errors.push(error.message));
    await page.goto('http://localhost:4001/portfolio', { waitUntil: 'networkidle' });
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      const state = await page.evaluate(width => {
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const image = box('.customer-portfolio__hero-images');
        const stats = box('.customer-portfolio__stats');
        const logo = box('.customer-portfolio__about-logo');
        const mosaic = box('.customer-portfolio__about-mosaic');
        return { width, overflow: document.documentElement.scrollWidth > innerWidth,
          mobilePhotoBeforeStats: width >= 1128 || image.bottom <= stats.top,
          logoWidth: logo.width, logoBelowPhotos: logo.top >= mosaic.bottom,
          photos: document.querySelectorAll('.customer-portfolio__about-mosaic > .customer-image').length,
          stats: document.querySelectorAll('.customer-portfolio__stat').length,
          links: [...document.querySelectorAll('a[href]')].map(e => e.getAttribute('href')),
        };
      }, width);
      expect(state.overflow).toBe(false);
      expect(state.mobilePhotoBeforeStats).toBe(true);
      expect(state.logoBelowPhotos).toBe(true);
      expect(state.logoWidth).toBe(48);
      expect(state.photos).toBe(12);
      expect(state.stats).toBe(4);
      expect(state.links.every(href => ['#main-content', '/portfolio', '/login'].includes(href))).toBe(true);
      result.widths.push(state);
    }
    // Route focus management may already focus main on navigation.
    await page.getByRole('link', { name: 'Bỏ qua điều hướng' }).focus();
    await expect(page.getByRole('link', { name: 'Bỏ qua điều hướng' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    result.keyboard = 'skip link reaches main with visible focus';
    await expect(page.getByText('50K+', { exact: true })).toBeVisible();
    await expect(page.getByText('5+', { exact: true })).toBeVisible();
    await expect(page.getByText('Khách hàng hài lòng · 98%', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: '5 trên 5 sao' })).toHaveCount(3);
    expect(result.errors).toEqual([]);
    expect(result.blockedMutations).toEqual([]);
    result.status = 'passed';
    console.log(JSON.stringify(result));
  } finally {
    fs.writeFileSync(path.join(__dirname, 'after/verification.json'), JSON.stringify(result, null, 2));
    await browser.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
