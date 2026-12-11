// Final read-only checks on the running main application. Does not submit business forms.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const origin = 'http://localhost:4001';
const out = path.join(__dirname, 'after');
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = { responsive: [], errors: [], blockedMutations: [] };
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
    await context.route('**/api/**', route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !['/api/auth/login', '/api/auth/refresh'].includes(pathname)) {
        results.blockedMutations.push(pathname);
        return route.abort();
      }
      return route.continue();
    });
    const login = await context.newPage();
    await login.goto(origin + '/login');
    await login.getByLabel('Tên đăng nhập', { exact: true }).fill(process.env.UI_AUDIT_USERNAME || 'superadmin');
    await login.getByLabel('Mật khẩu', { exact: true }).fill(process.env.UI_AUDIT_PASSWORD || 'Admin@1234');
    await login.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await login.waitForURL(url => !url.pathname.includes('login'));
    const page = await context.newPage();
    page.on('pageerror', error => results.errors.push(error.message));
    await page.goto(origin + '/customers/users', { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Bỏ qua menu, đến nội dung' });
    results.initialTabTarget = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 80));
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#staff-main-content')).toBeFocused();
    results.skipLink = 'first Tab reaches skip; Enter moves focus to main';
    await page.goto(origin + '/customers?search=&page=1&limit=20', { waitUntil: 'networkidle' });
    await page.locator('tbody tr[tabindex="0"]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/customers\/[^/]+$/);
    const back = page.getByRole('link', { name: 'Danh sách lớp', exact: true });
    for (const state of ['default', 'hover', 'focus']) {
      if (state === 'hover') await back.hover();
      if (state === 'focus') await back.focus();
      await expect(back).toHaveCSS('text-decoration-line', 'none');
    }
    await back.click();
    await expect(page).toHaveURL(/\/customers\?search=&page=1&limit=20$/);
    results.keyboardRowAndContextualBack = 'passed';
    for (const route of ['/customers/users', '/customers', '/portfolio']) {
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(origin + route, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        expect(overflow).toBe(false);
        results.responsive.push({ route, width, overflow });
      }
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(origin + '/customers/users', { waitUntil: 'networkidle' });
    const action = page.locator('.staff-row-action').first();
    await action.scrollIntoViewIfNeeded();
    results.mobileActionSize = await action.evaluate(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }));
    expect(results.mobileActionSize.width).toBeGreaterThanOrEqual(44);
    expect(results.mobileActionSize.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Mở menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Điều hướng nội bộ' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Mở menu' })).toBeFocused();
    results.mobileDrawer = 'passed';
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Chế độ giao diện' }).click();
    await page.getByRole('menuitemradio', { name: 'Tối', exact: true }).click();
    await page.screenshot({ path: path.join(out, 'users-dark-1440.png'), fullPage: true });
    await page.getByRole('button', { name: 'Thêm người dùng' }).click();
    await expect(page.getByRole('dialog', { name: 'Thêm người dùng' })).toBeVisible();
    await page.screenshot({ path: path.join(out, 'user-form-dark.png') });
    await page.keyboard.press('Escape');
    results.userForm = 'opened and cancelled without submit';
    expect(results.errors).toEqual([]);
    expect(results.blockedMutations).toEqual([]);
    results.status = 'passed';
    console.log(JSON.stringify(results));
  } finally {
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
    await browser.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
