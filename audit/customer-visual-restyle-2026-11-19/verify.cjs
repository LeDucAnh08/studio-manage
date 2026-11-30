// Read-only checks for customer tabs, filter contrast and Back states on the main app.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const db = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const result = { responsive: [], errors: [], blockedMutations: [], filterContrast: [] };
  try {
    const actor = await db.db().collection('users').findOne({ username: 'mango', isActive: true });
    const token = req('jsonwebtoken').sign({ id: String(actor._id) }, env.JWT_SECRET, { expiresIn: '15m' });
    const context = await browser.newContext({ viewport: { width: 390, height: 960 } });
    await context.addInitScript(token => localStorage.setItem('token', token), token);
    await context.route('**/api/**', route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) && !route.request().url().endsWith('/auth/refresh')) {
        result.blockedMutations.push(new URL(route.request().url()).pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => result.errors.push(error.message));
    for (const route of ['/account/orders?tab=bookings', '/account/bookings/new', '/costumes?receiveDate=2026-12-01&returnDate=2026-12-02']) {
      await page.goto('http://localhost:4001' + route, { waitUntil: 'networkidle' });
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        expect(overflow).toBe(false);
        result.responsive.push({ route, width, overflow });
      }
    }
    for (const selected of [false, true]) {
      const chip = page.locator(`.customer-catalog__kind-options .customer-catalog__choice[aria-pressed="${selected}"]`).first();
      await chip.hover();
      const contrast = await chip.evaluate(e => {
        const style = getComputedStyle(e);
        const rgb = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        const luminance = color => { const [r, g, b] = rgb(color); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const values = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
        return { color: style.color, background: style.backgroundColor, ratio: (values[0] + 0.05) / (values[1] + 0.05) };
      });
      expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
      result.filterContrast.push({ selected, ...contrast });
    }
    await page.setViewportSize({ width: 320, height: 960 });
    await page.goto('http://localhost:4001/account/orders?tab=bookings', { waitUntil: 'networkidle' });
    const tops = await page.getByRole('tablist', { name: 'Loại đơn' }).getByRole('tab').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    await page.getByRole('tab', { name: 'Chụp ảnh', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Thuê trang phục', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/tab=rentals/);
    result.mobileTabs = 'one row; ArrowRight and Enter activate rentals and update URL';
    await page.getByRole('button', { name: /^Thông báo/ }).click();
    const notifications = page.locator('.customer-orders-notifications');
    await expect(notifications).toBeVisible();
    const notificationBounds = await notifications.boundingBox();
    expect(notificationBounds.x).toBeGreaterThanOrEqual(0);
    expect(notificationBounds.x + notificationBounds.width).toBeLessThanOrEqual(320);
    result.mobileNotifications = 'fits 320px viewport';
    await page.keyboard.press('Escape');
    await page.goto('http://localhost:4001/account/bookings/new', { waitUntil: 'networkidle' });
    const back = page.locator('main a.app-back-link, main a.customer-back-link').first();
    if (await back.count()) {
      await expect(back).toHaveCSS('text-decoration-line', 'none');
      await back.hover(); await expect(back).toHaveCSS('text-decoration-line', 'none');
      await back.focus(); await expect(back).toHaveCSS('text-decoration-line', 'none');
      result.back = 'no underline in default, hover and focus';
    }
    expect(result.errors).toEqual([]); expect(result.blockedMutations).toEqual([]);
    result.status = 'passed';
    console.log(JSON.stringify(result));
  } finally { fs.writeFileSync(path.join(__dirname, 'after/verification.json'), JSON.stringify(result, null, 2)); await browser.close(); await db.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
