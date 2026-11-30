const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const { chromium, expect } = require('@playwright/test');
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const client = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  const result = { deletedReferences: [], errors: [], blockedMutations: [] };
  let browser;
  try {
    const db = client.db();
    const plan = JSON.parse(fs.readFileSync(path.join(__dirname, 'cleanup-plan.json'))).plan;
    const deleted = new Set(Object.values(plan.collections).flat());
    function references(value) {
      if (!value) return false;
      if (typeof value === 'string' || value._bsontype === 'ObjectId') return deleted.has(String(value));
      if (Array.isArray(value)) return value.some(references);
      return typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date) && Object.values(value).some(references);
    }
    for (const { name } of await db.listCollections().toArray()) {
      if (name.endsWith('.chunks') || name.startsWith('system.')) continue;
      for await (const doc of db.collection(name).find({}, { projection: { password: 0, passwordHash: 0 } }))
        if (references(doc)) result.deletedReferences.push({ collection: name, id: String(doc._id) });
    }
    assert.deepEqual(result.deletedReferences, []);
    assert.equal(await db.collection('users').countDocuments({ roles: { $in: [2, 4] } }), 0);
    const admin = await db.collection('users').findOne({ roles: 0, isActive: true });
    const jwt = req('jsonwebtoken');
    const sign = id => jwt.sign({ id: String(id) }, env.JWT_SECRET, { expiresIn: '10m' });
    const token = sign(admin._id);
    const headers = { Authorization: `Bearer ${token}` };
    const coordinators = await fetch('http://localhost:5002/api/users/coordinators', { headers });
    assert.equal(coordinators.status, 200);
    const rows = (await coordinators.json()).data;
    assert.ok(rows.length && rows.every(user => user.roles.some(role => [0, 1].includes(role))));
    result.coordinators = { status: 200, count: rows.length, adminOnly: true };
    result.staleSessions = [];
    for (const id of plan.collections.users) {
      const response = await fetch('http://localhost:5002/api/auth/me', { headers: { Authorization: `Bearer ${sign(id)}` } });
      assert.equal(response.status, 401);
      result.staleSessions.push({ id, status: response.status });
    }
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addInitScript(token => { localStorage.setItem('token', token); localStorage.setItem('themeMode', 'light'); }, token);
    const guard = route => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) && !route.request().url().endsWith('/auth/refresh')) {
        result.blockedMutations.push(new URL(route.request().url()).pathname);
        return route.abort();
      }
      return route.continue();
    };
    await context.route('**/api/**', guard);
    const page = await context.newPage();
    page.on('pageerror', error => result.errors.push(error.message));
    await page.goto('http://localhost:4001/customers/users', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Thêm người dùng', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Sale', { exact: true })).toHaveCount(0);
    await expect(dialog.getByText(/Cộng tác viên/)).toHaveCount(0);
    await expect(dialog.getByRole('checkbox')).toHaveCount(6);
    await page.screenshot({ path: path.join(__dirname, 'users-1440.jpg'), fullPage: true, type: 'jpeg', quality: 75 });
    await page.keyboard.press('Escape');
    await page.goto('http://localhost:4001/schedules', { waitUntil: 'networkidle' });
    await expect(page.locator('main')).not.toContainText(/Người chốt lớp \(Sale\)/);
    result.staffUI = 'account form offers five current roles; schedule uses coordinator data';
    await context.close();
    const guest = await browser.newContext({ viewport: { width: 390, height: 960 } });
    await guest.route('**/api/**', guard);
    const registration = await guest.newPage();
    await registration.goto('http://localhost:4001/staff-register', { waitUntil: 'networkidle' });
    const choices = await registration.getByRole('combobox').getByRole('option').allTextContents();
    assert.deepEqual(choices, ['Thợ chụp ảnh', 'Kế toán']);
    await registration.screenshot({ path: path.join(__dirname, 'register-390.jpg'), fullPage: true, type: 'jpeg', quality: 75 });
    result.registration = choices;
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.blockedMutations, []);
    result.status = 'passed';
    console.log(JSON.stringify(result));
  } finally {
    fs.writeFileSync(path.join(__dirname, 'verification.json'), JSON.stringify(result, null, 2));
    if (browser) await browser.close();
    await client.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
