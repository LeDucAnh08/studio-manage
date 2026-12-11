// Read contracts against the selected runtime. Write-flow tests use disposable MySQL.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { createRequire } = require('node:module'),
  root = path.resolve(__dirname, '..'),
  r = createRequire(path.join(root, 'backend/package.json'));
const env = r('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env'), 'utf8'));
Object.assign(process.env, env);
process.env.TS_NODE_PROJECT = path.join(root, 'backend/tsconfig.json');
r('ts-node/register/transpile-only');
const db = require('../backend/src/mysql/database'),
  { privateDirectory } = require('../backend/src/mysql/sourceSnapshot');
const folder = path.join(root, '.workflow-tools/mysql-api-verification'),
  base = 'http://127.0.0.1:' + (env.PORT || '5002'),
  tokens = {},
  checks = [];
const day = (offset) =>
  new Date(Date.now() + offset * 86400000 + 25200000).toISOString().slice(0, 10);
const save = () =>
  fs.writeFileSync(
    path.join(folder, 'live-api.json'),
    JSON.stringify(
      { checkedAt: new Date().toISOString(), checks, passed: checks.every((c) => c.passed) },
      null,
      2,
    ) + '\n',
    { mode: 0o600 },
  );
async function check(name, url, who = 'admin', expected = 200, inspect) {
  const started = Date.now();
  let status = 0;
  try {
    const response = await fetch(base + url, {
      headers: who ? { Authorization: 'Bearer ' + tokens[who] } : {},
      signal: AbortSignal.timeout(180000),
    });
    status = response.status;
    const body = await response.json();
    assert.equal(status, expected, body.message || name);
    if (inspect) await inspect(body);
    checks.push({
      name,
      path: url,
      actor: who || 'anonymous',
      status,
      elapsedMs: Date.now() - started,
      passed: true,
    });
  } catch (error) {
    checks.push({
      name,
      path: url,
      actor: who || 'anonymous',
      status,
      elapsedMs: Date.now() - started,
      passed: false,
      error:
        error.name === 'AssertionError' ? error.message.slice(0, 300) : error.code || error.name,
    });
  }
  save();
  console.log(JSON.stringify(checks.at(-1)));
  return checks.at(-1).passed;
}
async function main() {
  assert.equal(env.DB_ENGINE, 'mysql');
  assert.equal(env.MONGO_URI, undefined, 'Mongo must remain disabled');
  privateDirectory(folder);
  const identity = await db.initializeSql();
  assert.equal(identity.fingerprint, env.MYSQL_PRIMARY_FINGERPRINT);
  const credentials = JSON.parse(
    fs.readFileSync(path.join(root, '.workflow-tools/mysql-manual-test/credentials.json'), 'utf8'),
  );
  for (const who of ['admin', 'an', 'binh', 'yearbook', 'concept', 'rental', 'other']) {
    const response = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'manual.v1.' + who, password: credentials.password }),
      signal: AbortSignal.timeout(45000),
    });
    assert.equal(response.status, 200, 'Login ' + who);
    tokens[who] = (await response.json()).data.token;
  }
  const source = await db.readSql(async (u) => ({
    concept: await u.one(
      'SELECT id FROM concepts WHERE active=1 AND deleted_at IS NULL ORDER BY id LIMIT 1',
    ),
    package: await u.one('SELECT id FROM yearbook_packages ORDER BY id LIMIT 1'),
    class: await u.one('SELECT id FROM classYearbook ORDER BY id LIMIT 1'),
    schedule: await u.one(
      "SELECT id FROM schedules WHERE order_id IS NOT NULL AND status='confirmed' ORDER BY id LIMIT 1",
    ),
    photo: await u.one('SELECT id FROM users WHERE username=?', ['manual.v1.an']),
  }));
  const discovery = [
    [
      'Concept available slots',
      `/api/concepts/availability?packageId=${source.concept.id}&day=${day(35)}`,
      'concept',
      200,
      (b) => {
        assert(Array.isArray(b.data.slots));
        assert(
          b.data.slots.length > 0,
          'At least one future slot should be available in this seed',
        );
      },
    ],
    [
      'Rental dated catalog',
      `/api/public/costumes?receiveDate=${day(5)}&returnDate=${day(7)}`,
      'rental',
    ],
    [
      'Yearbook crew availability',
      `/api/photographers/availability?startAt=${day(8)}T09:00:00%2B07:00&endAt=${day(8)}T12:00:00%2B07:00`,
      'admin',
    ],
  ];
  if (process.argv.includes('--discovery')) {
    for (const args of discovery) await check(...args);
    return;
  }
  const array = (b) => assert(Array.isArray(b.data), 'Expected array DTO');
  const list = [
    ['Health', '/api/health', null],
    ['Public aggregate', '/api/public/portfolio-stats', null],
    [
      'Roles',
      '/api/roles',
      'admin',
      200,
      (b) => {
        array(b);
        assert.deepEqual(
          b.data.map((r) => Number(r._id)).sort((a, b) => a - b),
          [0, 1, 3, 6],
        );
      },
    ],
    ['Accounts', '/api/users?limit=2'],
    ['Coordinators', '/api/users/coordinators'],
    ['Manage photographers', '/api/users/photographers/manage'],
    ['Costumes', '/api/costumes'],
    ['Costume types', '/api/costume-types'],
    ['Packages', '/api/packages'],
    ['Concept management', '/api/concepts/manage'],
    ['Classes', '/api/customers?limit=2'],
    ['Students', '/api/students?limit=2'],
    ['Schedules', '/api/schedules?limit=2'],
    ['Categories', '/api/categories'],
    ['Transactions', '/api/transactions?limit=2'],
    ['Transaction summary', '/api/transactions/summary'],
    ['Photo feed', '/api/workflows/shoot-orders?limit=2'],
    ['Yearbook feed', '/api/workflows?limit=2'],
    ['Yearbook list', '/api/bookings?limit=2'],
    ['Concept staff feed', '/api/concept-orders/staff?limit=2'],
    ['Rental list', '/api/rentals?limit=2'],
    ['Admin dashboard', '/api/dashboard'],
    ['Finance cash', '/api/reports/finance?view=cash'],
    ['Finance due', '/api/reports/finance?view=due'],
    ['Inventory report', '/api/reports/inventory'],
    ['Feedback', '/api/feedbacks?limit=2'],
    ['Review queue', '/api/photographers/portfolio-reviews'],
    ['Background jobs', '/api/background-jobs/health'],
    ['SePay receipts', '/api/payments/sepay/receipts'],
    ['Personal dashboard', '/api/dashboard/photographer', 'an'],
    ['Assigned photo feed', '/api/workflows/photographer-orders?limit=2', 'an'],
    ['Own portfolio', '/api/photographers/me/portfolio', 'an'],
    ['Own calendar', `/api/schedules/mine/calendar?from=${day(-30)}&to=${day(11)}`, 'an'],
    [
      'Calendar range limit',
      `/api/schedules/mine/calendar?from=${day(-30)}&to=${day(12)}`,
      'an',
      400,
    ],
    [
      'Other photographer calendar blocked',
      `/api/schedules/photographer/${source.photo.id}/calendar?from=${day(-30)}&to=${day(12)}`,
      'binh',
      403,
    ],
    ['Customer yearbook', '/api/bookings?limit=2', 'yearbook'],
    ['Customer workflow', '/api/workflows?limit=2', 'yearbook'],
    ['Customer concepts', '/api/concept-orders?limit=2', 'concept'],
    ['Customer rentals', '/api/rentals?limit=2', 'rental'],
    ['Notifications', '/api/bookings/notifications', 'yearbook'],
    ['Rental policy', '/api/public/rental-policy', 'rental'],
    ['Public packages with session', '/api/public/packages', 'yearbook'],
    ['Public costume types with session', '/api/public/costume-types', 'rental'],
    ['Class roster', `/api/customers/${source.class.id}/students`],
    ['Class schedule', `/api/schedules/customer/${source.class.id}`],
    ['Unauthorized accounts', '/api/users', null, 401],
    ['Anonymous catalog blocked', '/api/public/packages', null, 401],
    ['Anonymous concept discovery blocked', '/api/concepts/availability', null, 401],
    ['Customer staff feed denied', '/api/workflows/shoot-orders', 'other', 403],
    ['Photographer finance denied', '/api/transactions', 'an', 403],
    ['Photographer accounts denied', '/api/users', 'an', 403],
    ['Customer reports denied', '/api/reports/finance', 'other', 403],
    ['Invalid report range', '/api/reports/finance?from=2026-02-30&to=2026-03-01', 'admin', 400],
    ['Invalid order id', '/api/rentals/not-a-valid-id', 'rental', 400],
  ];
  for (let i = 0; i < list.length; i += 2)
    await Promise.all(list.slice(i, i + 2).map((args) => check(...args)));
  for (const args of discovery) await check(...args);
}
main()
  .catch((error) => {
    console.error(error.code || error.name);
    process.exitCode = 1;
  })
  .finally(async () => {
    save();
    console.log(
      JSON.stringify({
        passed: checks.filter((c) => c.passed).length,
        total: checks.length,
        failed: checks
          .filter((c) => !c.passed)
          .map(({ name, status, error }) => ({ name, status, error })),
      }),
    );
    await db.closeSql();
    if (checks.some((c) => !c.passed)) process.exitCode = 1;
  });
