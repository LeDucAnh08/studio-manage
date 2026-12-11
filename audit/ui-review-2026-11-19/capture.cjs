// Read-only visual audit of the running application; no booking/payment mutations.
const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const phase = process.argv[2] || 'before';
const out = path.join(__dirname, phase);
const origin = 'http://localhost:4001';
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
    const blockedMutations = [];
    await context.route('**/api/**', route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !['/api/auth/login', '/api/auth/refresh'].includes(pathname)) {
        blockedMutations.push(pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    async function capture(name, route, width = 1440) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.locator('main h1, main h2').first().waitFor({ timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 6000))]));
      await page.evaluate(async () => {
        for (const image of document.images) image.loading = 'eager';
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
          scrollTo(0, y);
          await new Promise(r => setTimeout(r, 100));
        }
        await Promise.race([
          Promise.all([...document.images].filter(image => !image.complete).map(image => new Promise(resolve => { image.onload = image.onerror = resolve; }))),
          new Promise(r => setTimeout(r, 8000)),
        ]);
        scrollTo(0, 0);
      });
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: true });
      const facts = await page.evaluate(() => ({
        title: document.title,
        headings: [...document.querySelectorAll('h1,h2')].map(e => e.textContent.trim()),
        overflow: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll('main p,main label,main button,main th')].filter(e => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.textContent.trim()).slice(0, 12),
      }));
      results.push({ name, width, route: new URL(page.url()).pathname, ...facts });
      fs.writeFileSync(path.join(out, 'capture-results.json'), JSON.stringify(results, null, 2));
    }
    await capture('portfolio', '/portfolio');
    await capture('portfolio', '/portfolio', 390);
    await capture('login', '/login');
    await page.getByLabel('Tên đăng nhập', { exact: true }).fill(process.env.UI_AUDIT_USERNAME || 'superadmin');
    await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.UI_AUDIT_PASSWORD || 'Admin@1234');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    try {
      await page.waitForFunction(() => !location.pathname.includes('login'), undefined, { timeout: 30000 });
    } catch (error) {
      console.log('Login diagnostic:', page.url(), await page.locator('main').innerText());
      throw error;
    }
    for (const [name, route] of [['dashboard', '/'], ['orders', '/workflow-bookings'], ['rentals', '/rental-orders'], ['classes', '/customers'], ['users', '/customers/users']]) {
      await capture(name, route);
      await capture(name, route, 390);
    }
    if (phase === 'after') {
      for (const [name, route] of [['concept-management', '/settings/concepts'], ['wardrobe', '/settings/costumes'], ['schedules', '/schedules']]) {
        await capture(name, route);
        await capture(name, route, 390);
      }
      await page.goto(origin + '/workflow-bookings', { waitUntil: 'networkidle' });
      const orderHref = await page.locator('main a[href^="/workflow-bookings/"]').first().getAttribute('href');
      if (orderHref) {
        await capture('yearbook-detail', orderHref);
        await capture('yearbook-detail', orderHref, 390);
      }
      await page.goto(origin + '/customers', { waitUntil: 'networkidle' });
      const row = page.locator('tbody tr[tabindex="0"]').first();
      await row.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(/\/customers\/[^/]+$/);
      const back = page.getByRole('link', { name: 'Danh sách lớp', exact: true });
      await back.focus();
      if (await back.evaluate(e => getComputedStyle(e).textDecorationLine) !== 'none') throw new Error('Back link underline regression');
      results.push({ keyboardRow: 'passed', backUnderline: 'none' });
      for (const width of [320, 768, 1024, 1920]) await capture('users-responsive', '/customers/users', width);
      const keyboardPage = await context.newPage();
      await keyboardPage.goto(origin + '/customers/users', { waitUntil: 'networkidle' });
      await keyboardPage.keyboard.press('Tab');
      const skip = keyboardPage.getByRole('link', { name: 'Bỏ qua menu, đến nội dung' });
      if (!(await skip.evaluate(e => e === document.activeElement))) throw new Error('Skip link is not the first keyboard stop');
      await keyboardPage.keyboard.press('Enter');
      if (!(await keyboardPage.locator('#staff-main-content').evaluate(e => e === document.activeElement))) throw new Error('Skip link did not focus main');
      await keyboardPage.close();
      await page.setViewportSize({ width: 390, height: 900 });
      const actionSize = await page.locator('.staff-row-action').first().evaluate(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }));
      if (actionSize.width < 44 || actionSize.height < 44) throw new Error('Mobile user action smaller than 44px');
      results.push({ skipLink: 'passed', mobileActionSize: actionSize, blockedMutations });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin + '/customers/users', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Chế độ giao diện' }).click();
    await page.getByRole('menuitemradio', { name: 'Tối', exact: true }).click();
    await capture('users-dark', '/customers/users');
    results.push({ errors });
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
