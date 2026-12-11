// Read-only UI audit using an existing local customer. No business form submissions.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const phase = process.argv[2] || 'before';
const out = path.join(__dirname, phase);
const origin = 'http://localhost:4001';
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const db = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = { screenshots: [], errors: [], blockedMutations: [] };
  try {
    const conceptFixture = process.argv.includes('--concept-fixture');
    const actor = await db.db().collection('users').findOne({ username: 'mango', isActive: true });
    assert.ok(actor?.roles.includes(6), 'Existing audit customer must be active');
    const token = req('jsonwebtoken').sign({ id: String(actor._id) }, env.JWT_SECRET, { expiresIn: '25m' });
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, colorScheme: 'light' });
    await context.addInitScript(({ token, user }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('themeMode', 'light');
    }, { token, user: { _id: String(actor._id), username: actor.username, name: actor.name, roles: actor.roles } });
    await context.route('**/api/**', route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && pathname !== '/api/auth/refresh') {
        results.blockedMutations.push({ method: request.method(), path: pathname });
        return route.abort();
      }
      return route.continue();
    });
    if (conceptFixture) {
      // The local DB contains no concept orders. This GET-only browser fixture
      // uses a real catalog image without inserting or changing any DB record.
      const pkg = await db.db().collection('conceptpackages').findOne({ active: true, imageUrl: { $exists: true, $ne: '' } });
      assert.ok(pkg, 'Existing concept package with an image is required');
      const concept = await db.db().collection('concepts').findOne({ _id: pkg.concept });
      const data = ['deposited', 'handing_over', 'completed'].map((orderStage, index) => ({
        _id: `visual-fixture-${index}`, status: ['confirmed', 'shot', 'completed'][index], orderStage,
        contactName: 'Khách kiểm tra giao diện', people: 1,
        snapshot: { ...pkg, conceptName: concept?.name || 'Chụp concept' },
        startAt: '2026-12-01T07:00:00Z', endAt: '2026-12-01T08:00:00Z',
        netReceived: Math.ceil(pkg.price * 0.3), refundDue: 0,
        payments: [{ kind: 'deposit', amount: Math.ceil(pkg.price * 0.3), at: '2026-11-19T07:00:00Z' }], events: [],
      }));
      await context.route('**/api/concept-orders?*', route => route.fulfill({ json: {
        data: new URL(route.request().url()).searchParams.get('status') === 'awaiting_deposit' ? [] : data,
        pagination: { total: 3 },
      } }));
      results.fixture = 'GET-only browser response, real package photography, no database changes';
    }
    const page = await context.newPage();
    page.on('pageerror', error => results.errors.push(error.message));
    async function shot(name, width = 1440) {
      await page.setViewportSize({ width, height: 960 });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const image of document.images) image.loading = 'eager';
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
          scrollTo(0, y);
          await new Promise(resolve => setTimeout(resolve, 60));
        }
        await Promise.race([Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(resolve => { i.onload = i.onerror = resolve; }))), new Promise(resolve => setTimeout(resolve, 5000))]);
        scrollTo(0, 0);
      });
      await page.screenshot({ path: path.join(out, `${name}-${width}.jpg`), fullPage: true, type: 'jpeg', quality: 80 });
      results.screenshots.push(await page.evaluate(({ name, width }) => ({ name, width, route: location.pathname + location.search, overflow: document.documentElement.scrollWidth > innerWidth, headings: [...document.querySelectorAll('h1,h2')].map(e => e.textContent.trim()) }), { name, width }));
      fs.writeFileSync(path.join(out, conceptFixture ? 'concept-fixture-results.json' : 'results.json'), JSON.stringify(results, null, 2));
    }
    async function capture(name, route) {
      await page.goto(origin + route, { waitUntil: 'networkidle' });
      assert.notEqual(new URL(page.url()).pathname, '/login', 'A protected screenshot requires the active customer session');
      if (route.startsWith('/account/orders')) {
        await page.locator('button[aria-label="Tải lại đơn"]:not(:disabled)').waitFor({ timeout: 60000 });
        await page.locator('.customer-orders-preview[aria-busy="true"]').waitFor({ state: 'hidden', timeout: 60000 });
      }
      await shot(name); await shot(name, 390);
    }
    const profiles = [];
    for (const tab of conceptFixture ? ['concepts'] : ['bookings', 'concepts', 'rentals']) {
      await capture(`orders-${tab}${conceptFixture ? '-fixture' : ''}`, `/account/orders?tab=${tab}`);
      const links = await page.locator('main a[href]').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
      const profile = links.find(href => /^\/account\/(bookings|concept-orders|rentals)\/[^/?]+(?:\?|$)/.test(href) && !href.includes('/new'));
      if (profile) profiles.push([tab, profile]);
    }
    if (process.argv.includes('--orders-only')) return;
    for (const [service, href] of profiles) await capture(`profile-${service}`, href);
    for (const [name, route] of [['yearbook-start', '/account/bookings/new'], ['concept-catalog', '/concept-booking'], ['rental-catalog', '/costumes'], ['pricing', '/pricing'], ['profile', '/account/profile']]) await capture(name, route);
    await page.goto(origin + '/concept-booking', { waitUntil: 'networkidle' });
    const packageLink = page.locator('a[href^="/concept-booking/packages/"]').first();
    const packageHref = await packageLink.getAttribute('href');
    if (packageHref) {
      await capture('concept-package', packageHref);
      await page.getByRole('button', { name: 'Chọn gói này', exact: true }).click();
      await shot('concept-time'); await shot('concept-time', 390);
      await page.setViewportSize({ width: 1440, height: 960 });
      const date = page.locator('.concept-month-grid button[data-date]:not(:disabled)').first();
      if (await date.count()) {
        await date.click();
        const slot = page.locator('.concept-time-buttons button:not(:disabled)').first();
        if (await slot.count()) {
          await slot.click();
          await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
          await shot('concept-photographers'); await shot('concept-photographers', 390);
        }
      }
    }
  } finally {
    fs.writeFileSync(path.join(out, process.argv.includes('--concept-fixture') ? 'concept-fixture-results.json' : 'results.json'), JSON.stringify(results, null, 2));
    await browser.close(); await db.close();
  }
  console.log(JSON.stringify({ screenshots: results.screenshots.length, errors: results.errors, blockedMutations: results.blockedMutations }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
