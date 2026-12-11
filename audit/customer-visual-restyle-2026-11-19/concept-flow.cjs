// Deeper read-only customer flow audit. Selections stay in the isolated browser draft.
const fs = require('node:fs');
const path = require('node:path');
const { chromium, expect } = require('@playwright/test');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const phase = process.argv[2] || 'after';
const out = path.join(__dirname, phase);
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const db = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = { errors: [], blockedMutations: [], screens: [] };
  try {
    const actor = await db.db().collection('users').findOne({ username: 'mango', isActive: true });
    const token = req('jsonwebtoken').sign({ id: String(actor._id) }, env.JWT_SECRET, { expiresIn: '15m' });
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addInitScript(({ token }) => { localStorage.setItem('token', token); localStorage.setItem('themeMode', 'light'); }, { token });
    await context.route('**/api/**', route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) && !route.request().url().endsWith('/auth/refresh')) {
        results.blockedMutations.push(new URL(route.request().url()).pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => results.errors.push(error.message));
    await page.goto('http://localhost:4001/concept-booking', { waitUntil: 'networkidle' });
    await page.locator('a[href^="/concept-booking/packages/"]').first().click();
    await page.getByRole('button', { name: 'Chọn gói này', exact: true }).click();
    const date = page.locator('.concept-month-grid button[data-date]:not(:disabled)').first();
    await date.waitFor({ state: 'visible', timeout: 90000 });
    await capture('concept-time');
    await date.click();
    await page.locator('.concept-time-buttons button:not(:disabled)').first().click();
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.locator('.cps-card').first()).toBeVisible({ timeout: 60000 });
    async function capture(name) {
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 960 });
        await page.evaluate(async () => {
          for (const i of document.images) i.loading = 'eager';
          await document.fonts.ready;
          document.activeElement?.blur();
          scrollTo(0, 0);
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        await page.screenshot({ path: path.join(out, `${name}-${width}.jpg`), fullPage: true, type: 'jpeg', quality: 80 });
        results.screens.push({ name, width, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
      }
    }
    await capture('concept-photographers');
    await page.locator('.cps-card').first().getByRole('link', { name: /^Xem hồ sơ/ }).click();
    await page.getByRole('button', { name: /^Chọn / }).click();
    await expect(page.locator('.cps-card[data-selected="true"]')).toBeVisible();
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.locator('.concept-preparation')).toBeVisible();
    await capture('concept-preparation');
    const input = page.locator('.concept-preparation input').first();
    expect(await input.evaluate(e => getComputedStyle(e).fontSize)).toBe('16px');
    const contact = page.getByRole('textbox', { name: /Họ.*tên|Tên liên hệ/ }).first();
    if (await contact.count()) {
      await contact.fill('Bản nháp kiểm tra');
      await page.reload({ waitUntil: 'networkidle' });
      await expect(contact).toHaveValue('Bản nháp kiểm tra');
      results.draftReload = 'passed';
    }
    await page.getByRole('textbox', { name: /Họ tên liên hệ/ }).fill('Bản nháp kiểm tra');
    await page.getByRole('textbox', { name: /Số điện thoại/ }).fill('0901234567');
    for (const [name, value] of [['Size người 1', 'M'], ['Chiều cao người 1', '165'], ['Cân nặng người 1', '55']]) {
      await page.getByLabel(name, { exact: true }).fill(value);
    }
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Kiểm tra trước khi đặt cọc' })).toBeVisible();
    await expect(page.getByText('Đang kiểm tra lại lịch trống…', { exact: true })).toBeHidden({ timeout: 90000 });
    await capture('concept-review');
    expect(results.blockedMutations).toEqual([]);
    expect(results.errors).toEqual([]);
    console.log(JSON.stringify(results));
  } finally { fs.writeFileSync(path.join(out, 'concept-flow-results.json'), JSON.stringify(results, null, 2)); await browser.close(); await db.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
