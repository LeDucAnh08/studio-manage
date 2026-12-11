// Isolated payment UI fixtures. Every API response is intercepted; never reaches studio_db.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const phase = process.argv[2] || 'before';
const out = path.join(__dirname, phase);
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const user = { _id: 'ui-payment-customer', username: 'ui.audit', name: 'Khách kiểm thử', roles: [6], isActive: true, emailVerifiedAt: '2026-01-01' };
  const token = 'test.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.test';
  const now = Date.now();
  const deadline = new Date(now + 15 * 60000).toISOString();
  const line = { costumeId: 'costume-1', name: 'Áo dài — mẫu kiểm thử', size: 'M', quantity: 3, unitPrice: 115000 };
  const qr = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="white"/><rect x="20" y="20" width="60" height="60" fill="#222"/><rect x="160" y="20" width="60" height="60" fill="#222"/><rect x="20" y="160" width="60" height="60" fill="#222"/><text x="120" y="125" font-family="sans-serif" font-size="16" text-anchor="middle">QR KIỂM THỬ</text></svg>');
  const order = { _id: 'ui-audit-payment', version: 1, status: 'awaiting_deposit', autoCheckout: true, pricingMode: 'daily', contactName: user.name, phone: '0900000000', note: '', requestedReceiveDate: '2026-12-01', requestedReturnDate: '2026-12-02', requestedLines: [line], quote: { version: 1, pricingMode: 'daily', rentalDays: 2, lines: [line], receiveDate: '2026-12-01', returnDate: '2026-12-02', fee: 690000, deposit: 207000, depositKind: 'advance', depositPercent: 30, terms: [], acceptedAt: new Date(now).toISOString() }, reservation: { status: 'held', expiresAt: deadline }, depositPayment: { provider: 'sepay', mode: 'sandbox', reference: 'RENT_UI_AUDIT_ONLY', bankName: 'Ngân hàng kiểm thử', accountName: 'TÀI KHOẢN KIỂM THỬ', accountNumber: '0000000000', amount: 207000, depositRequired: 207000, expiresAt: deadline, status: 'pending', qrUrl: qr, downloadUrl: qr, demoSimulation: false }, quoteHistory: [], readyForHandover: false, returns: [], change: null, events: [], createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() };
  const results = { fixture: true, errors: [], mutations: [], responsive: [] };
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addInitScript(({ token, user }) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('themeMode', 'light'); }, { token, user });
    await context.route('**/api/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET' && pathname !== '/api/auth/refresh') results.mutations.push(pathname);
      let data = [];
      if (pathname.endsWith('/auth/me')) data = { user };
      else if (pathname.endsWith('/auth/refresh')) data = { user, token };
      else if (pathname === '/api/rentals/ui-audit-payment') data = order;
      return route.fulfill({ status: 200, json: { success: true, data, pagination: { total: 0, page: 1, limit: 20 } } });
    });
    const page = await context.newPage();
    page.on('pageerror', error => results.errors.push(error.message));
    await page.clock.install({ time: now });
    await page.goto('http://localhost:4001/account/rentals/ui-audit-payment?payment=deposit', { waitUntil: 'networkidle' });
    await expect(page.locator('.deposit-checkout')).toBeVisible();
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 960 });
      await page.screenshot({ path: path.join(out, `payment-fixture-${width}.png`), fullPage: true });
      results.responsive.push(await page.evaluate(width => ({ width, overflow: document.documentElement.scrollWidth > innerWidth, copyTargets: [...document.querySelectorAll('.copy-value > button')].map(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height })) }), width));
    }
    const before = await page.locator('.payment-countdown__value').innerText();
    await page.clock.fastForward(2000);
    expect(await page.locator('.payment-countdown__value').innerText()).not.toBe(before);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('.qr-image-frame')).toBeVisible();
    await page.clock.fastForward(16 * 60000);
    await expect(page.locator('.qr-image-frame')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Đặt lại dịch vụ' })).toBeVisible();
    await page.screenshot({ path: path.join(out, 'payment-expired-fixture-320.png'), fullPage: true });
    results.countdownAndExpiry = 'passed: ticks, reload keeps deadline, expired QR hidden';
    expect(results.errors).toEqual([]);
    expect(results.mutations).toEqual([]);
    console.log(JSON.stringify(results));
  } finally {
    fs.writeFileSync(path.join(out, 'payment-results.json'), JSON.stringify(results, null, 2));
    await browser.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
