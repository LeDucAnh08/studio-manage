// Real browser + real disposable MySQL. No personal browser profile or real providers.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  { spawn } = require('node:child_process'),
  { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..'),
  r = createRequire(path.join(root, 'backend/package.json')),
  front = createRequire(path.join(root, 'frontend/package.json'));
process.env.TS_NODE_PROJECT = path.join(root, 'backend/tsconfig.json');
r('ts-node/register/transpile-only');
const db = require('../backend/src/mysql/database'),
  { applyFreshSchema } = require('../backend/src/mysql/migrations'),
  { createSqlApp } = require('../backend/src/mysql/app');
const { chromium, expect: baseExpect } = front('@playwright/test'),
  mysql = r('mysql2/promise');
const expect = baseExpect.configure({ timeout: 20000 });
const database = 'studio_mysql_test_' + crypto.randomBytes(8).toString('hex'),
  artifacts = path.join(root, '.workflow-tools/mysql-ui-smoke');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function main() {
  const state = JSON.parse(
    fs.readFileSync(path.join(root, '.workflow-tools/mysql-local/instance.json'), 'utf8'),
  );
  if (state.kind !== 'studio-project-mysql-local' || state.root !== root)
    throw new Error('Unexpected project MySQL instance');
  const ca = fs.readFileSync(path.join(root, '.workflow-tools/mysql-local/data/ca.pem'), 'utf8');
  const connection = await mysql.createConnection({
    host: '127.0.0.1',
    port: state.port,
    user: 'root',
    password: state.rootPassword,
    ssl: { rejectUnauthorized: true, ca },
  });
  let server,
    vite,
    browser,
    created = false,
    page,
    stage = 'schema',
    viteOutput = '';
  const networkErrors = [],
    errors = [];
  fs.mkdirSync(artifacts, { recursive: true });
  try {
    assertDatabase();
    await connection.query(
      'CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci',
    );
    created = true;
    await connection.changeUser({ database });
    await applyFreshSchema(new db.SqlUnit(connection));
    Object.assign(process.env, {
      DB_ENGINE: 'mysql',
      MYSQL_HOST: '127.0.0.1',
      MYSQL_PORT: String(state.port),
      MYSQL_DATABASE: database,
      MYSQL_USER: 'root',
      MYSQL_PASSWORD: state.rootPassword,
      MYSQL_SSL: 'true',
      MYSQL_SSL_CA: ca,
      NODE_ENV: 'test',
      JWT_SECRET: 'mysql-browser-fixture-secret-at-least-32',
      EMAIL_ENABLED: 'false',
      SEPAY_ENABLED: 'true',
      SEPAY_MODE: 'sandbox',
      SEPAY_WEBHOOK_SECRET: 'browser-fixture-webhook-secret-32-characters',
      MYSQL_PAYMENT_TEST_DATABASE: database,
      PAYMENT_BANK_CODE: 'MBBank',
      SEPAY_BANK_GATEWAY: 'MBBank',
      PAYMENT_BANK_NAME: 'Fixture bank',
      PAYMENT_ACCOUNT_NUMBER: '123456789',
      PAYMENT_ACCOUNT_NAME: 'Fixture studio',
      BACKGROUND_JOBS_MODE: 'legacy',
      CLIENT_PORTAL_ENABLED: 'true',
      CLIENT_WORKFLOW_ENABLED: 'true',
      CORS_ORIGIN: 'http://127.0.0.1:4017',
      GOOGLE_DRIVE_API_KEY: '',
      GOOGLE_SHEET_WEBHOOK_URL: '',
      GAS_WEBHOOK_URL: '',
      GAS_WEBHOOK_SECRET: '',
    });
    delete process.env.MYSQL_MAINTENANCE_MODE;
    await db.initializeSql();
    const picture = await r('sharp')({
      create: { width: 8, height: 8, channels: 3, background: { r: 120, g: 160, b: 180 } },
    })
      .webp()
      .toBuffer();
    const app = createSqlApp();
    app.get('/fixture-photo.webp', (_req, res) => res.type('webp').send(picture));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port,
      image = origin + '/fixture-photo.webp',
      password = 'Fixture-password-123';
    const fixture = await db.transaction(async (unit) => {
      const now = new Date(),
        hash = await r('bcryptjs').hash(password, 4),
        users = {};
      for (const [name, role] of [
        ['admin', 0],
        ['photo', 3],
        ['owner', 6],
      ])
        users[name] = await unit.insert('users', {
          username: 'sql_e2e_' + name,
          name: 'SQL E2E ' + name,
          password_hash: hash,
          role_id: role,
          is_active: true,
          created_at: now,
          updated_at: now,
        });
      const concept = await unit.insert('concepts', {
        name: 'Concept kiểm thử MySQL',
        description: 'Nội dung từ database thử nghiệm',
        price: 900000,
        duration_minutes: 60,
        max_people: 1,
        retouch_quota: 10,
        extra_photo_price: 70000,
        costume_count: 0,
        active: true,
        version: 0,
        created_at: now,
        updated_at: now,
      });
      const profile = await unit.insert('photographer_profiles', {
        photographer_id: users.photo,
        published: false,
        revision: 0,
        published_revision: 0,
        created_at: now,
        updated_at: now,
      });
      const content = await unit.insert('photographer_profile_contents', {
        profile_id: profile,
        revision: 0,
        state: 'legacy_published',
        content: JSON.stringify({
          bio: 'Hồ sơ dùng riêng cho kiểm thử',
          tagline: 'Bản công khai E2E',
          portraitUrl: image,
          coverUrl: image,
        }),
        created_at: now,
        updated_at: now,
      });
      await unit.insert('photographer_portfolio_images', {
        content_id: content,
        concept_id: concept,
        url: image,
        caption: 'Ảnh fixture',
        permitted: true,
        position: 0,
      });
      await unit.execute('INSERT INTO photographer_concepts (profile_id,concept_id) VALUES (?,?)', [
        profile,
        concept,
      ]);
      await unit.update('photographer_profiles', 'id', profile, {
        published: true,
        published_content_id: content,
      });
      const type = await unit.insert('costume_types', {
          name: 'Áo dài kiểm thử',
          created_at: now,
          updated_at: now,
        }),
        costume = await unit.insert('costumes', {
          costume_type_id: type,
          name: 'Trang phục E2E',
          gender: 'unisex',
          item_kind: 'clothing',
          is_rental_item: 1,
          rental_price: 150000,
          rental_daily_price: 50000,
          created_at: now,
          updated_at: now,
        });
      await unit.insert('costume_inventory', {
        costume_id: costume,
        size: 'M',
        condition: 'good',
        quantity: 5,
      });
      const pkg = await unit.insert('yearbook_packages', {
        name: 'Gói kỉ yếu E2E',
        price_per_member: 165000,
        deposit_percent: 30,
        deposit_hold_hours: 24,
        duration: 'half_day',
        students_per_crew: 20,
        delivery_days: 7,
        description: 'Gói kiểm thử trên MySQL',
        created_at: now,
        updated_at: now,
      });
      await unit.execute(
        'INSERT INTO yearbook_package_costume_types(package_id,costume_type_id) VALUES (?,?)',
        [pkg, type],
      );
      return { users, concept, profile, costume, pkg };
    });
    stage = 'vite';
    vite = spawn(
      process.execPath,
      [
        path.join(root, 'node_modules/vite/bin/vite.js'),
        '--host',
        '127.0.0.1',
        '--port',
        '4017',
        '--strictPort',
      ],
      {
        cwd: path.join(root, 'frontend'),
        env: { ...process.env, VITE_API_URL: origin + '/api', VITE_CLIENT_PORTAL_ENABLED: 'true' },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    vite.stdout.on('data', (chunk) => {
      viteOutput += chunk;
    });
    vite.stderr.on('data', (chunk) => {
      viteOutput += chunk;
    });
    let ready = false;
    for (let index = 0; index < 100; index++) {
      if (vite.exitCode !== null) throw new Error('Isolated Vite server exited');
      try {
        const response = await fetch('http://127.0.0.1:4017/login');
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {}
      await pause(100);
    }
    if (!ready) throw new Error('Isolated Vite server did not become ready');
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const photographer = await browser.newContext(),
      admin = await browser.newContext();
    const photoPage = await photographer.newPage(),
      adminPage = await admin.newPage();
    page = photoPage;
    for (const current of [photoPage, adminPage]) watch(current);
    function watch(current) {
      current.on('pageerror', (error) => errors.push(error.message));
      current.on('requestfailed', (request) =>
        networkErrors.push({
          path: new URL(request.url()).pathname,
          error: request.failure()?.errorText,
        }),
      );
      current.on('response', (response) => {
        if (response.status() >= 400)
          networkErrors.push({ path: new URL(response.url()).pathname, status: response.status() });
      });
    }
    async function visit(current, url) {
      page = current;
      stage = 'navigate ' + new URL(url).pathname;
      console.log(stage);
      await current.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    }
    async function login(current, name) {
      stage = 'login ' + name;
      console.log(stage);
      await visit(current, 'http://127.0.0.1:4017/login');
      await current.getByLabel('Tên đăng nhập', { exact: true }).fill('sql_e2e_' + name);
      await current.getByLabel('Mật khẩu', { exact: true }).fill(password);
      await current.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await current.waitForURL((url) => url.pathname !== '/login');
    }
    await login(photoPage, 'photo');
    await visit(photoPage, 'http://127.0.0.1:4017/my-portfolio');
    await expect(photoPage.getByLabel('Câu định vị riêng')).toHaveValue('Bản công khai E2E');
    await photoPage.getByLabel('Câu định vị riêng').fill('Bản gửi duyệt E2E');
    await photoPage.getByRole('button', { name: 'Gửi quản trị viên duyệt' }).click();
    await expect(
      photoPage.getByText('Đang chờ quản trị viên duyệt', { exact: true }),
    ).toBeVisible();
    let publicContent = await db.readSql((unit) =>
      unit.one(
        'SELECT c.content FROM photographer_profiles p JOIN photographer_profile_contents c ON c.id=p.published_content_id WHERE p.id=?',
        [fixture.profile],
      ),
    );
    if (db.readJson(publicContent.content, {}).tagline !== 'Bản công khai E2E')
      throw new Error('Submitting changed public content');
    await photoPage.getByLabel('Câu định vị riêng').fill('Bản nháp sau khi gửi');
    await photoPage.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    await expect(
      photoPage.getByText('Đã lưu nháp. Website vẫn giữ bản đã công khai.', { exact: true }),
    ).toBeVisible();
    await photoPage.screenshot({
      path: path.join(artifacts, 'portfolio-pending.png'),
      fullPage: true,
    });
    await login(adminPage, 'admin');
    page = adminPage;
    await visit(adminPage, 'http://127.0.0.1:4017/staff/photographers/' + fixture.users.photo);
    await expect(
      adminPage.getByRole('heading', { name: 'Duyệt portfolio', exact: true }),
    ).toBeVisible();
    await adminPage.getByRole('button', { name: 'Duyệt và công khai', exact: true }).click();
    await expect(
      adminPage.getByText('Đã duyệt và công khai portfolio.', { exact: true }),
    ).toBeVisible();
    publicContent = await db.readSql((unit) =>
      unit.one(
        'SELECT c.content FROM photographer_profiles p JOIN photographer_profile_contents c ON c.id=p.published_content_id WHERE p.id=?',
        [fixture.profile],
      ),
    );
    if (db.readJson(publicContent.content, {}).tagline !== 'Bản gửi duyệt E2E')
      throw new Error('Approval published the mutable draft');
    await photoPage.reload();
    await expect(photoPage.getByLabel('Câu định vị riêng')).toHaveValue('Bản nháp sau khi gửi');
    await visit(adminPage, 'http://127.0.0.1:4017/settings/concepts');
    await expect(adminPage.getByLabel('Giá concept (VND)', { exact: true })).toHaveValue('900000');
    await adminPage.getByLabel('Giá concept (VND)', { exact: true }).fill('950000');
    await adminPage.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(adminPage.getByText('Đã lưu concept.', { exact: true })).toBeVisible();
    const saved = await db.readSql((unit) =>
      unit.one('SELECT price FROM concepts WHERE id=?', [fixture.concept]),
    );
    if (Number(saved.price) !== 950000) throw new Error('Browser price edit did not persist');
    await adminPage.screenshot({
      path: path.join(artifacts, 'concept-editor.png'),
      fullPage: true,
    });
    const customer = await browser.newContext(),
      customerPage = await customer.newPage();
    watch(customerPage);
    await login(customerPage, 'owner');
    page = customerPage;
    const stepDay = (offset) =>
      new Date(Date.now() + offset * 86400000 + 25200000).toISOString().slice(0, 10);
    const auth = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'sql_e2e_admin', password }),
    });
    const adminToken = (await auth.json()).data.token;
    async function api(method, url, body) {
      const response = await fetch(origin + '/api' + url, {
        method,
        headers: {
          Authorization: 'Bearer ' + adminToken,
          'Content-Type': 'application/json',
          'Idempotency-Key': 'browser-' + crypto.randomUUID(),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(method + ' ' + url + ': ' + result.message);
      return result.data;
    }
    async function deposit(id) {
      const request = await db.readSql((u) =>
        u.one(
          "SELECT * FROM payment_requests WHERE order_id=? AND kind='deposit' AND status='pending' ORDER BY id DESC LIMIT 1",
          [id],
        ),
      );
      if (!request) throw new Error('No pending deposit');
      const raw = Buffer.from(
          JSON.stringify({
            id: 100000 + Number(id),
            gateway: 'MBBank',
            accountNumber: '123456789',
            content: request.reference,
            code: request.reference,
            transferAmount: Number(request.amount),
            transferType: 'in',
            transactionDate: new Date(Date.now() + 25200000)
              .toISOString()
              .slice(0, 19)
              .replace('T', ' '),
            referenceCode: 'BROWSER-' + id,
          }),
        ),
        timestamp = String(Math.floor(Date.now() / 1000)),
        signature =
          'sha256=' +
          crypto
            .createHmac('sha256', process.env.SEPAY_WEBHOOK_SECRET)
            .update(timestamp + '.')
            .update(raw)
            .digest('hex');
      const response = await fetch(origin + '/api/payments/sepay/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SePay-Signature': signature,
          'X-SePay-Timestamp': timestamp,
        },
        body: raw,
      });
      if (response.status !== 200) throw new Error('Fixture webhook did not apply');
    }
    await visit(customerPage, 'http://127.0.0.1:4017/costumes');
    await customerPage.getByLabel(/Ngày nhận/).fill(stepDay(10));
    await customerPage.getByLabel(/Ngày trả/).fill(stepDay(12));
    const rentalCard = customerPage
      .getByRole('article')
      .filter({ has: customerPage.getByRole('heading', { name: 'Trang phục E2E', exact: true }) });
    await rentalCard.getByRole('link', { name: /^Chọn mẫu / }).click();
    await customerPage.getByLabel('Kích cỡ 1', { exact: true }).selectOption('M');
    await customerPage.getByLabel('Người liên hệ').fill('Khách thuê E2E');
    await customerPage.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
    await customerPage.getByRole('button', { name: 'Xem lại yêu cầu thuê' }).click();
    const consent = customerPage.getByRole('checkbox');
    await expect(consent).toHaveCount(1);
    await consent.check();
    await customerPage
      .getByRole('button', { name: 'Đặt thuê và thanh toán cọc', exact: true })
      .click();
    await customerPage.waitForURL(/\/account\/rentals\/\d+\?payment=deposit/);
    const rentalId = new URL(customerPage.url()).pathname.split('/').pop();
    await expect(
      customerPage.getByRole('heading', { name: 'Thanh toán tiền cọc', exact: true }),
    ).toBeVisible();
    await customerPage.screenshot({
      path: path.join(artifacts, 'rental-checkout.png'),
      fullPage: true,
    });
    await deposit(rentalId);
    await customerPage.reload();
    await expect(
      customerPage.getByText('Thanh toán cọc thành công', { exact: true }),
    ).toBeVisible();
    await visit(customerPage, 'http://127.0.0.1:4017/account/bookings/new?package=' + fixture.pkg);
    await customerPage.getByRole('button', { name: /Tiếp tục/ }).click();
    await customerPage.getByLabel('Tên lớp / nhóm').fill('Lớp E2E MySQL');
    await customerPage.getByLabel('Trường', { exact: true }).fill('Trường kiểm thử');
    await customerPage.getByLabel('Họ tên người liên hệ').fill('Đại diện lớp E2E');
    await customerPage.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
    await customerPage.getByLabel('Số thành viên dự kiến').fill('1');
    await customerPage.getByLabel('Địa điểm mong muốn').fill('Sân trường');
    await customerPage.getByLabel('Ngày bắt đầu mong muốn', { exact: true }).fill(stepDay(20));
    await customerPage.getByRole('button', { name: /Nhập thông tin học sinh/ }).click();
    await customerPage.locator('#student-0-name').fill('Học sinh E2E');
    await customerPage.getByRole('button', { name: /Xem lại yêu cầu/ }).click();
    await customerPage.getByRole('checkbox', { name: /Tôi đồng ý giá gói/ }).check();
    await customerPage.getByRole('button', { name: 'Gửi yêu cầu tới Yume' }).click();
    await customerPage.waitForURL(/\/account\/bookings\/\d+$/);
    const yearbookId = new URL(customerPage.url()).pathname.split('/').pop();
    let workflow = await api('GET', '/bookings/' + yearbookId + '/workflow');
    await api('POST', '/bookings/' + yearbookId + '/workflow/actions', {
      action: 'photographer.assign',
      expectedVersion: workflow.workflow.version,
      photographerIds: [fixture.users.photo],
    });
    await api('PATCH', '/bookings/' + yearbookId + '/review', {
      status: 'approved',
      note: 'Duyệt trong E2E',
    });
    await deposit(yearbookId);
    await customerPage.reload();
    await expect(customerPage.getByText('Đã chốt lịch', { exact: true }).first()).toBeVisible();
    await customerPage.screenshot({
      path: path.join(artifacts, 'yearbook-confirmed.png'),
      fullPage: true,
    });
    await visit(customerPage, 'http://127.0.0.1:4017/concepts');
    await customerPage
      .getByRole('link', { name: /Xem chi tiết/ })
      .first()
      .click();
    await customerPage.getByRole('button', { name: 'Chọn gói này' }).click();
    await expect(customerPage.getByText('Đang kiểm tra lịch trống…')).toHaveCount(0);
    await customerPage.locator('.concept-month-grid button:not(:disabled)').first().click();
    await customerPage.getByRole('button', { name: /09:00/ }).click();
    await customerPage.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await customerPage.getByRole('link', { name: 'Xem hồ sơ SQL E2E photo', exact: true }).click();
    await customerPage.getByRole('button', { name: 'Chọn SQL E2E photo', exact: true }).click();
    await customerPage.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await customerPage.getByLabel('Họ tên liên hệ').fill('Khách concept E2E');
    await customerPage.getByLabel('Số điện thoại', { exact: true }).fill('0901234567');
    await customerPage.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await customerPage.getByRole('checkbox', { name: /Tôi đồng ý giá gói/ }).check();
    await customerPage.getByRole('button', { name: 'Tiếp theo', exact: true }).click();
    await customerPage.waitForURL(/\/account\/concept-orders\/\d+\?payment=deposit/);
    const conceptId = new URL(customerPage.url()).pathname.split('/').pop();
    await deposit(conceptId);
    await customerPage.reload();
    await expect(
      customerPage.getByText('Thanh toán cọc thành công', { exact: true }),
    ).toBeVisible();
    await customerPage.screenshot({
      path: path.join(artifacts, 'concept-checkout.png'),
      fullPage: true,
    });
    await visit(adminPage, 'http://127.0.0.1:4017/workflow-bookings/' + yearbookId);
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText('Lớp E2E MySQL');
    await expect(adminPage.getByRole('tab')).toHaveCount(6);
    await adminPage.getByRole('tab', { name: 'Học sinh', exact: true }).click();
    await expect(
      adminPage.getByRole('textbox', { name: 'Họ tên học sinh 1', exact: true }),
    ).toHaveValue('Học sinh E2E');
    const linkedClass = await db.readSql((u) =>
      u.one('SELECT class_id FROM yearbook_orders WHERE order_id=?', [yearbookId]),
    );
    if (!linkedClass?.class_id) throw new Error('Confirmed yearbook has no linked class');
    await visit(adminPage, 'http://127.0.0.1:4017/customers/' + linkedClass.class_id);
    await expect(
      adminPage.getByRole('heading', { name: 'Lớp E2E MySQL', exact: true }),
    ).toBeVisible();
    await expect(
      adminPage.getByRole('table', { name: 'Thông tin học sinh của lớp' }),
    ).toContainText('Học sinh E2E');
    await expect(adminPage.getByText('Chính: SQL E2E photo', { exact: true })).toBeVisible();
    await visit(adminPage, 'http://127.0.0.1:4017/rental-orders/' + rentalId);
    await expect(adminPage.getByRole('heading', { level: 1 })).toHaveText('Khách thuê E2E');
    await expect(adminPage.getByRole('tab')).toHaveCount(5);
    await adminPage.getByRole('tab', { name: 'Trang phục', exact: true }).click();
    await expect(
      adminPage.getByRole('listitem').filter({ hasText: /^Trang phục E2E · cỡ M · 1 món/ }),
    ).toBeVisible();
    await visit(adminPage, 'http://127.0.0.1:4017/concept-orders/' + conceptId);
    await expect(adminPage.getByRole('heading', { level: 1 })).toContainText(
      'Concept kiểm thử MySQL',
    );
    await visit(photoPage, 'http://127.0.0.1:4017/schedules');
    await expect(
      photoPage.getByRole('heading', { name: 'Lịch chụp của tôi', exact: true }),
    ).toBeVisible();
    await expect(photoPage.getByRole('gridcell')).toHaveCount(42);
    await expect(photoPage.locator('.pc-event[data-kind="yearbook"]')).toHaveCount(1);
    await expect(photoPage.locator('.pc-event[data-kind="concept"]')).toHaveCount(1);
    await photoPage.screenshot({
      path: path.join(artifacts, 'assigned-calendar.png'),
      fullPage: true,
    });
    const money = await db.readSql((u) =>
      u.one(
        'SELECT (SELECT COUNT(*) FROM payments) AS payments,(SELECT COUNT(*) FROM finance_transactions) AS finance,(SELECT COUNT(*) FROM schedules WHERE order_id=?) AS schedule',
        [yearbookId],
      ),
    );
    if (Number(money.payments) !== 3 || Number(money.finance) !== 3 || Number(money.schedule) !== 1)
      throw new Error('Browser payment/finance/resource invariants failed');
    if (errors.length) throw new Error('Browser runtime errors: ' + errors.join('; '));
    const apiErrors = networkErrors.filter(
      (error) => error.path.startsWith('/api/') && error.error !== 'net::ERR_ABORTED',
    );
    if (apiErrors.length)
      throw new Error('Browser API/network errors: ' + JSON.stringify(apiErrors));
    console.log(
      JSON.stringify({
        passed: true,
        checks: [
          'real SQL login',
          'immutable portfolio submission',
          'private newer draft',
          'admin approval publishes pending snapshot',
          'inline concept price persisted',
          'rental UI booking and provider deposit',
          'yearbook UI booking, approval and automatic schedule',
          'concept UI booking and provider deposit',
          'payment/finance correspondence',
          'three staff order detail views',
          'linked class roster and crew names',
          '42-day assigned photographer calendar',
          'no browser runtime or API errors',
        ],
        screenshots: artifacts,
      }),
    );
  } catch (error) {
    fs.writeFileSync(
      path.join(artifacts, 'diagnostics.json'),
      JSON.stringify(
        { stage, error: error.message, page: page?.url(), errors, networkErrors },
        null,
        2,
      ),
    );
    fs.writeFileSync(path.join(artifacts, 'vite.log'), viteOutput);
    if (page)
      await page
        .screenshot({ path: path.join(artifacts, 'failure.png'), fullPage: true })
        .catch(() => {});
    throw error;
  } finally {
    await browser?.close();
    if (vite && vite.exitCode === null) vite.kill();
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    await db.closeSql();
    if (created) {
      assertDatabase();
      await connection.query('DROP DATABASE `' + database + '`');
    }
    await connection.end();
  }
}
function assertDatabase() {
  if (!/^studio_mysql_test_[a-f0-9]{16}$/.test(database))
    throw new Error('Unsafe test database identity');
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
