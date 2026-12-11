// Manual-test fixtures for the explicitly selected MySQL instance.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const { createRequire } = require('node:module'),
  root = path.resolve(__dirname, '..'),
  r = createRequire(path.join(root, 'backend/package.json'));
const env = r('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env'), 'utf8'));
Object.assign(process.env, env);
process.env.TS_NODE_PROJECT = path.join(root, 'backend/tsconfig.json');
r('ts-node/register/transpile-only');
const db = require('../backend/src/mysql/database'),
  { privateDirectory } = require('../backend/src/mysql/sourceSnapshot');
const directory = path.join(root, '.workflow-tools/mysql-manual-test');
const readJson = (value, fallback) => db.readJson(value, fallback);
async function audit(name = 'audit-before.json') {
  const report = await db.readSql(async (u) => {
    const tables = await u.rows(
      'SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY TABLE_NAME',
    );
    const counts = await u.rows(
      tables
        .map(({ name }) => `SELECT '${name}' AS name,COUNT(*) AS count FROM ${db.identifier(name)}`)
        .join(' UNION ALL '),
    );
    const yearbook = await u.rows(
      'SELECT y.order_id,o.contact_name,y.class_name,y.members_count,y.intake_status,y.lifecycle,y.progress_status,y.workflow_created_at,y.package_reservation_status,s.start_at,s.end_at,(SELECT COUNT(*) FROM studentYearbook m WHERE m.order_id=o.id) AS students,(SELECT COUNT(*) FROM order_crew c WHERE c.order_id=o.id) AS crew FROM yearbook_orders y JOIN orders o ON o.id=y.order_id LEFT JOIN schedules s ON s.order_id=o.id ORDER BY o.id',
    );
    const concept = await u.rows(
      'SELECT c.order_id,c.status,c.wardrobe_status,c.start_at,c.end_at,a.status AS album_status,(SELECT COUNT(*) FROM deliveries d WHERE d.order_id=c.order_id) AS deliveries FROM concept_orders c LEFT JOIN albums a ON a.order_id=c.order_id ORDER BY c.order_id',
    );
    const rental = await u.rows(
      'SELECT r.order_id,r.status,r.reservation_status,r.auto_checkout,r.checked_out_at,r.returned_at,(SELECT COUNT(*) FROM rental_settlements s WHERE s.order_id=r.order_id) AS settlements FROM rental_orders r ORDER BY r.order_id',
    );
    const portfolios = await u.rows(
      'SELECT state,COUNT(*) AS count FROM photographer_profile_contents GROUP BY state ORDER BY state',
    );
    const requests = await u.rows(
      'SELECT kind,status,(expires_at<=UTC_TIMESTAMP(3)) AS expired,COUNT(*) AS count FROM payment_requests GROUP BY kind,status,expired ORDER BY kind,status',
    );
    const students = await u.one(
      "SELECT COUNT(*) AS total,SUM(height_cm IS NULL) AS missingHeight,SUM(weight_kg IS NULL) AS missingWeight,SUM(COALESCE(shirt_size,'')='') AS missingShirtSize,SUM(COALESCE(pants_size,'')='') AS missingPantsSize FROM studentYearbook",
    );
    const packages = await u.rows('SELECT id,name,details FROM yearbook_packages ORDER BY id');
    const mediaRoot = path.resolve(root, 'backend', env.UPLOAD_DIR || '../.data/package-media'),
      gallery = [];
    for (const pkg of packages)
      for (const image of readJson(pkg.details, {}).gallery || []) {
        const file =
          image.id || String(image.url || '').match(/^\/api\/media\/packages\/([^/]+)$/)?.[1];
        if (file) {
          assert.match(file, /^[a-f0-9-]{36}\.webp$/i);
          gallery.push({
            packageId: String(pkg.id),
            file,
            exists: fs.existsSync(path.join(mediaRoot, file)),
          });
        }
      }
    const albums = await u.rows('SELECT * FROM albums ORDER BY id'),
      folders = await u.rows('SELECT * FROM album_folders ORDER BY id');
    const people = await u.rows(
      'SELECT id,username,name,role_id,is_active FROM users ORDER BY role_id,id',
    );
    return {
      capturedAt: new Date().toISOString(),
      counts,
      yearbook,
      concept,
      rental,
      portfolios,
      requests,
      students,
      gallery,
      albums,
      folders,
      people,
    };
  });
  privateDirectory(directory);
  fs.writeFileSync(path.join(directory, name), JSON.stringify(report, null, 2) + '\n', {
    mode: 0o600,
  });
  console.log(
    JSON.stringify(
      {
        report: path.join(directory, name),
        counts: report.counts,
        yearbook: report.yearbook.map((row) => ({
          id: row.order_id,
          lifecycle: row.lifecycle,
          intake: row.intake_status,
          members: row.members_count,
          students: row.students,
          crew: row.crew,
        })),
        concept: report.concept,
        rental: report.rental,
        portfolios: report.portfolios,
        requests: report.requests,
        students: report.students,
        gallery: {
          references: report.gallery.length,
          missing: report.gallery.filter((row) => !row.exists).length,
        },
      },
      null,
      2,
    ),
  );
  return report;
}
const SEED = 'manual-test:mysql:v1',
  DAY = 86400000,
  HOUR = 3600000;
const { postPayment, createPaymentRequest } = require('../backend/src/mysql/payments');
const { conceptPackageDto, packageDto } = require('../backend/src/mysql/catalog');
const { rentalPolicy, dayString } = require('../backend/src/mysql/rentalStore');
const { loadYearbook } = require('../backend/src/mysql/yearbookStore');
const { replaceYearbookRoster, yearbookClass } = require('../backend/src/mysql/yearbookRoster');
const { deliveryFile, deliveryDirectory } = require('../backend/src/mysql/albumTransport');
const J = JSON.stringify,
  hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const now = () => new Date(),
  date = (offset, hour = 9) =>
    new Date(
      dayString(Date.now() + offset * DAY) + `T${String(hour).padStart(2, '0')}:00:00+07:00`,
    );
let credentials,
  accounts,
  catalog,
  drive,
  photos,
  assets = [];
function privateJson(file, value) {
  privateDirectory(directory);
  fs.writeFileSync(path.join(directory, file), J(value, null, 2) + '\n', { mode: 0o600 });
}
function token(code) {
  return crypto
    .createHmac('sha256', credentials.secret)
    .update(code)
    .digest(code.startsWith('album:') ? 'base64url' : 'hex');
}
function uuid(code) {
  const h = hash(SEED + code);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}.webp`;
}
async function once(key, work) {
  const completed = await db.readSql((u) =>
    u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [SEED + ':' + key]),
  );
  if (completed) return readJson(completed.payload, {});
  return db.transaction(async (u) => {
    // Use the driver's insert identity in this seed tool to avoid a second
    // network round trip for every fixture row. Refuse imprecise numbers.
    u.insert = async (table, row) => {
      const fields = Object.keys(row).filter((key) => row[key] !== undefined);
      const [result] = await db.sqlCommand(u.connection, () =>
        u.connection.execute(
          `INSERT INTO ${db.identifier(table)} (${fields.map(db.identifier).join(',')}) VALUES (${fields.map(() => '?').join(',')})`,
          fields.map((key) => row[key]),
        ),
      );
      assert(
        typeof result.insertId === 'string' || Number.isSafeInteger(result.insertId),
        'Imprecise seed identity',
      );
      if (
        BigInt(result.insertId) === 0n &&
        ['yearbook_orders', 'concept_orders', 'rental_orders'].includes(table)
      )
        return String(row.order_id);
      assert(BigInt(result.insertId) > 0n, 'Seed insert identity missing');
      return String(result.insertId);
    };
    const marker = await u.one('SELECT payload FROM seed_markers WHERE marker_key=? FOR UPDATE', [
      SEED + ':' + key,
    ]);
    if (marker) return readJson(marker.payload, {});
    const payload = await work(u);
    await u.execute('INSERT INTO seed_markers(marker_key,payload,completed_at) VALUES (?,?,?)', [
      SEED + ':' + key,
      J(payload),
      now(),
    ]);
    console.log('Seeded ' + key);
    return payload;
  }, true);
}
async function bulk(u, table, rows) {
  if (!rows.length) return;
  const fields = Object.keys(rows[0]);
  await u.execute(
    `INSERT INTO ${db.identifier(table)} (${fields.map(db.identifier).join(',')}) VALUES ${rows.map(() => `(${fields.map(() => '?').join(',')})`).join(',')}`,
    rows.flatMap((row) => fields.map((key) => row[key])),
  );
}
function copyAsset(source, target) {
  const data = fs.readFileSync(source);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target))
    assert.equal(
      hash(fs.readFileSync(target)),
      hash(data),
      'Seed media path contains different bytes',
    );
  else fs.writeFileSync(target, data, { flag: 'wx', mode: 0o600 });
  assets.push({
    source: path.relative(root, source),
    target: path.relative(root, target),
    sha256: hash(data),
  });
}
async function prepare() {
  privateDirectory(directory);
  const file = path.join(directory, 'credentials.json');
  if (fs.existsSync(file)) credentials = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    assert(
      !(await db.readSql((u) =>
        u.one('SELECT marker_key FROM seed_markers WHERE marker_key=?', [SEED + ':accounts']),
      )),
      'Seed accounts already exist but the private credential file is missing; use account management instead of generating a misleading password.',
    );
    credentials = {
      password: 'MT!' + crypto.randomBytes(15).toString('base64url') + '9a',
      secret: crypto.randomBytes(32).toString('hex'),
    };
    privateJson('credentials.json', credentials);
  }
  photos = fs
    .readdirSync(path.join(root, 'frontend/src/assets/images/customer-portfolio'))
    .filter((name) => name.endsWith('.webp'))
    .sort()
    .map((name) => path.join(root, 'frontend/src/assets/images/customer-portfolio', name));
  assert(photos.length >= 3, 'Existing project sample images required');
  const source = path.join(directory, 'drive-source.json');
  if (!fs.existsSync(source)) {
    const folders = await db.readSql((u) =>
      u.rows('SELECT drive_folder_id,resource_key FROM album_folders ORDER BY id LIMIT 10'),
    );
    const urls = [
      ...new Set(
        folders.map(
          (f) =>
            `https://drive.google.com/drive/folders/${f.drive_folder_id}${f.resource_key ? '?resourcekey=' + encodeURIComponent(f.resource_key) : ''}`,
        ),
      ),
    ];
    const transport = require('../backend/src/mysql/albumTransport');
    const captured = await transport.listDriveFolders(urls);
    assert(
      captured.images.length >= 12,
      'The existing Drive source needs at least 12 readable photos',
    );
    await transport.readDriveImage(captured.images[0], true);
    privateJson('drive-source.json', captured);
  }
  drive = JSON.parse(fs.readFileSync(source, 'utf8'));
  assert(drive.images.length >= 12);
  const passwordHash = await r('bcryptjs').hash(credentials.password, 12);
  accounts = await once('accounts', async (u) => {
    const result = {};
    for (const [key, role, name, active] of [
      ['admin', 1, '[MT] Quản trị kiểm thử', true],
      ['an', 3, '[MT] Thợ An', true],
      ['binh', 3, '[MT] Thợ Bình', true],
      ['yearbook', 6, '[MT] Khách kỉ yếu', true],
      ['concept', 6, '[MT] Khách concept', true],
      ['rental', 6, '[MT] Khách thuê', true],
      ['other', 6, '[MT] Khách kiểm tra quyền', true],
      ['inactive', 6, '[MT] Khách đã khóa', false],
    ]) {
      const username = 'manual.v1.' + key;
      assert(
        !(await u.one('SELECT id FROM users WHERE username=?', [username])),
        'Reserved seed username already exists without its marker',
      );
      const id = await u.insert('users', {
        role_id: role,
        username,
        name,
        password_hash: passwordHash,
        email: null,
        is_active: active,
        created_at: new Date(Date.now() - 40 * DAY),
        updated_at: now(),
      });
      result[key] = { id, username, role, name };
    }
    return result;
  });
  catalog = await db.readSql(async (u) => ({
    concepts: await u.rows(
      'SELECT * FROM concepts WHERE active=1 AND deleted_at IS NULL ORDER BY id',
    ),
    packages: await u.rows('SELECT * FROM yearbook_packages ORDER BY price_per_member,id'),
  }));
  catalog.wardrobe = await once('wardrobe', async (u) => {
    const type = (
      await u.rows(
        'SELECT costume_type_id FROM yearbook_package_costume_types WHERE package_id=? ORDER BY costume_type_id',
        [catalog.packages[0].id],
      )
    )[0];
    assert(type, 'A package costume type is required');
    const result = [];
    for (let i = 0; i < 2; i++) {
      const row = {
        costume_type_id: String(type.costume_type_id),
        name: i ? '[MT] Mẫu ít tồn kho' : '[MT] Trang phục kiểm thử',
        description: 'Dữ liệu seed manual test; không phải sản phẩm thực tế.',
        image_url: '/images/concepts/portrait-artistic.webp',
        gender: 'unisex',
        item_kind: 'clothing',
        is_rental_item: true,
        rental_price: 100000,
        rental_daily_price: 50000,
        rental_security_deposit: 200000,
        created_at: now(),
        updated_at: now(),
      };
      const id = await u.insert('costumes', row);
      await bulk(
        u,
        'costume_inventory',
        ['S', 'M', 'L', 'XL'].map((size) => ({
          costume_id: id,
          size,
          condition: 'good',
          quantity: i ? 1 : 30,
        })),
      );
      result.push({ id, ...row });
    }
    return result;
  });
  catalog.overdue = await once('overdue-wardrobe', async (u) => {
    const { id: ignored, ...row } = catalog.wardrobe[0];
    row.name = '[MT] Trang phục đang thuê quá hạn';
    row.description = '[MT] Tồn 2 bộ đang được thuê quá hạn; thử chặn khả dụng khi chưa trả.';
    row.created_at = now();
    row.updated_at = now();
    const id = await u.insert('costumes', row);
    await u.insert('costume_inventory', {
      costume_id: id,
      size: 'M',
      condition: 'good',
      quantity: 2,
    });
    return { id, ...row };
  });
}
async function event(u, id, service, action, message, at = now()) {
  await u.insert('order_events', {
    order_id: id,
    source: service === 'yearbook' ? 'workflow' : service,
    action,
    message: '[MT] ' + message,
    audience: 'client',
    actor_id: accounts.admin.id,
    occurred_at: at,
  });
}
async function payment(u, id, kind, amount, at) {
  if (amount <= 0) return;
  let requestId;
  if (
    kind === 'balance' &&
    (await u.one('SELECT service_type FROM orders WHERE id=?', [id])).service_type === 'concept'
  ) {
    const request = await createPaymentRequest(u, {
      orderId: id,
      kind,
      amount,
      expiresAt: new Date(Date.now() + DAY),
    });
    requestId = request.id;
    await u.update('payment_requests', 'id', requestId, {
      created_at: new Date(+(at || now()) - HOUR),
      expires_at: new Date(+(at || now()) + HOUR),
    });
  }
  const result = await postPayment(u, {
    orderId: id,
    kind,
    amount,
    method: 'cash',
    reference: `MT${id}${kind.toUpperCase()}`,
    source: 'manual',
    recordedBy: accounts.admin.id,
    requestId,
    receivedAt: at || now(),
  });
  await u.execute(
    'UPDATE finance_transactions SET description=CONCAT(?,description) WHERE payment_id=?',
    ['[MT seed; tiền mặt giả lập] ', result.id],
  );
  return result.id;
}
function members(count) {
  const names = [
    'Nguyễn Minh Anh',
    'Trần Gia Bảo',
    'Lê Ngọc Chi',
    'Phạm Hải Đăng',
    'Hoàng Khánh Hà',
    'Vũ Tuấn Huy',
    'Đặng Mai Linh',
    'Bùi Đức Long',
    'Đỗ Thảo My',
    'Hồ Quang Nam',
    'Ngô Bảo Ngọc',
    'Dương Anh Quân',
  ];
  return Array.from({ length: count }, (_, i) => ({
    name:
      names[i % names.length] + (i >= names.length ? ' ' + (Math.floor(i / names.length) + 1) : ''),
    gender: i % 2 ? 'male' : 'female',
    contact: '090100' + String(i + 1000).padStart(4, '0'),
    height: 155 + (i % 7) * 3,
    weight: 45 + (i % 8) * 3,
    pantsSize: ['S', 'M', 'L'][i % 3],
    shirtSize: ['S', 'M', 'L'][i % 3],
    notes: '[MT] Số đo minh họa để kiểm thử.',
  }));
}
async function repair() {
  await once('gallery', async (u) => {
    const repaired = [],
      mediaRoot = path.resolve(root, 'backend', env.UPLOAD_DIR || '../.data/package-media');
    for (const pkg of catalog.packages)
      for (const image of readJson(pkg.details, {}).gallery || []) {
        const file =
          image.id || String(image.url || '').match(/^\/api\/media\/packages\/([^/]+)$/)?.[1];
        if (!file) continue;
        assert.match(file, /^[a-f0-9-]{36}\.webp$/i);
        const target = path.join(mediaRoot, file);
        if (!fs.existsSync(target)) {
          const source = photos[repaired.length % photos.length];
          copyAsset(source, target);
          repaired.push({
            file,
            source: path.relative(root, source),
            sha256: hash(fs.readFileSync(source)),
          });
        }
      }
    return {
      repaired,
      note: 'Seed illustrations from existing project images; original missing files were not recovered.',
    };
  });
  await once('existing-roster', async (u) => {
    const incomplete = await u.rows(
      "SELECT * FROM studentYearbook WHERE height_cm IS NULL OR weight_kg IS NULL OR COALESCE(shirt_size,'')='' OR COALESCE(pants_size,'')=''",
    );
    for (const row of incomplete)
      await u.update('studentYearbook', 'id', String(row.id), {
        height_cm: row.height_cm || 165,
        weight_kg: row.weight_kg || 55,
        shirt_size: row.shirt_size || 'M',
        pants_size: row.pants_size || 'M',
        notes: (row.notes || '') + ' [MT] Bổ sung số đo seed.',
        updated_at: now(),
      });
    const empty = await u.rows(
      "SELECT y.order_id,y.members_count FROM yearbook_orders y WHERE y.lifecycle='confirmed' AND y.intake_status='approved' AND NOT EXISTS(SELECT 1 FROM studentYearbook s WHERE s.order_id=y.order_id)",
    );
    for (const missing of empty) {
      const row = await loadYearbook(u, String(missing.order_id), true);
      await yearbookClass(u, row);
      await replaceYearbookRoster(u, row, members(missing.members_count), accounts.admin.id);
      await event(
        u,
        row.id,
        'yearbook',
        'manual_seed_roster',
        'Bổ sung danh sách học sinh minh họa còn thiếu. Giữ snapshot tiếp nhận ban đầu.',
      );
    }
    return {
      measurementRows: incomplete.map((row) => String(row.id)),
      filledOrders: empty.map((row) => ({ id: String(row.order_id), members: row.members_count })),
    };
  });
}
async function portfolios() {
  for (const key of ['an', 'binh'])
    await once('portfolio-' + key, async (u) => {
      const owner = accounts[key].id,
        pid = await u.insert('photographer_profiles', {
          photographer_id: owner,
          published: false,
          revision: 3,
          published_revision: 0,
          created_at: now(),
          updated_at: now(),
        });
      await bulk(
        u,
        'photographer_concepts',
        catalog.concepts.map((c) => ({ profile_id: pid, concept_id: c.id })),
      );
      const revisions = [];
      for (const [revision, state] of [
        [1, 'approved'],
        [2, key === 'an' ? 'pending_review' : 'rejected'],
        [3, 'draft'],
      ]) {
        const files = photos.slice(0, 4).map((source, i) => {
          const file = uuid(`portfolio-${key}-${revision}-${i}`);
          copyAsset(
            source,
            path.resolve(
              env.PORTFOLIO_UPLOAD_DIR || path.join(root, '.data/portfolio-media'),
              owner,
              file,
            ),
          );
          return `/api/photographers/${owner}/portfolio-media/${file}`;
        });
        const content = {
          title: `[MT] ${state === 'draft' ? 'Bản nháp mới' : state === 'pending_review' ? 'Bản đang chờ duyệt' : state === 'rejected' ? 'Bản bị từ chối' : 'Bản công khai'} của ${accounts[key].name}`,
          bio: 'Hồ sơ minh họa để kiểm thử quy trình duyệt portfolio. Ảnh sử dụng lại từ tài nguyên demo của dự án.',
          tagline: 'Khoảnh khắc tự nhiên, hướng dẫn rõ ràng',
          story: 'Tôi trao đổi ý tưởng trước buổi chụp và hướng dẫn tạo dáng từng bước.',
          specialty: 'Chân dung, kỉ yếu',
          style: 'Ánh sáng nhẹ, màu ảnh tự nhiên.',
          guidance: 'Chuẩn bị trang phục gọn gàng, trao đổi ý tưởng trước khi chụp.',
          philosophy: 'Giữ nét tự nhiên của người được chụp.',
          approach: ['Trao đổi ý tưởng', 'Hướng dẫn tạo dáng'],
          audience: ['Cá nhân', 'Lớp học'],
          milestones: [],
          portraitUrl: files[0],
          coverUrl: files[1],
        };
        const cid = await u.insert('photographer_profile_contents', {
          profile_id: pid,
          revision,
          state,
          content: J(content),
          submitted_by: state === 'draft' ? null : owner,
          submitted_at: state === 'draft' ? null : now(),
          reviewed_by: ['approved', 'rejected'].includes(state) ? accounts.admin.id : null,
          reviewed_at: ['approved', 'rejected'].includes(state) ? now() : null,
          review_note:
            state === 'rejected'
              ? '[MT] Cần bổ sung mô tả và xác nhận quyền sử dụng ảnh.'
              : state === 'approved'
                ? '[MT] Bản công khai seed đã được duyệt.'
                : null,
          created_at: now(),
          updated_at: now(),
        });
        await bulk(
          u,
          'photographer_portfolio_images',
          files.slice(2).map((url, i) => ({
            content_id: cid,
            concept_id: catalog.concepts[i % catalog.concepts.length].id,
            url,
            caption: '[MT] Ảnh minh họa ' + (i + 1),
            permitted: true,
            position: i,
          })),
        );
        revisions.push({ id: cid, revision, state });
        if (state === 'approved')
          await u.update('photographer_profiles', 'id', pid, {
            published: true,
            published_content_id: cid,
            published_revision: 1,
          });
      }
      return { id: pid, owner, revisions };
    });
  // Existing public snapshots remain intact; append a reviewed seed revision with demo images.
  await once('existing-portfolio-images', async (u) => {
    const rows = await u.rows(
      'SELECT p.*,c.content FROM photographer_profiles p JOIN photographer_profile_contents c ON c.id=p.published_content_id WHERE p.published=1 AND NOT EXISTS(SELECT 1 FROM photographer_portfolio_images i WHERE i.content_id=c.id)',
    );
    const added = [];
    for (const profile of rows) {
      if ([accounts.an.id, accounts.binh.id].includes(String(profile.photographer_id))) continue;
      const concepts = await u.rows(
        'SELECT concept_id FROM photographer_concepts WHERE profile_id=? ORDER BY concept_id',
        [profile.id],
      );
      if (!concepts.length) continue;
      const owner = await u.external('users', String(profile.photographer_id), 'users'),
        revision = Number(profile.revision) + 1;
      const cid = await u.insert('photographer_profile_contents', {
        profile_id: profile.id,
        revision,
        state: 'approved',
        content: J(readJson(profile.content, {})),
        submitted_by: profile.photographer_id,
        submitted_at: now(),
        reviewed_by: accounts.admin.id,
        reviewed_at: now(),
        review_note:
          '[MT] Bổ sung ảnh minh họa seed; giữ nội dung hồ sơ và bản công khai cũ trong lịch sử.',
        created_at: now(),
        updated_at: now(),
      });
      const images = photos.slice(0, 3).map((source, i) => {
        const file = uuid(`existing-${owner}-${i}`);
        copyAsset(
          source,
          path.resolve(
            env.PORTFOLIO_UPLOAD_DIR || path.join(root, '.data/portfolio-media'),
            owner,
            file,
          ),
        );
        return {
          content_id: cid,
          concept_id: concepts[i % concepts.length].concept_id,
          url: `/api/photographers/${owner}/portfolio-media/${file}`,
          caption: '[MT] Ảnh minh họa của dự án',
          permitted: true,
          position: i,
        };
      });
      await bulk(u, 'photographer_portfolio_images', images);
      await u.update('photographer_profiles', 'id', String(profile.id), {
        revision,
        published_content_id: cid,
        published_revision: revision,
        updated_at: now(),
      });
      added.push({
        profileId: String(profile.id),
        previousContentId: String(profile.published_content_id),
        contentId: cid,
      });
    }
    return { added };
  });
}
async function rootOrder(u, code, service, label, created) {
  return u.insert('orders', {
    service_type: service,
    client_id: accounts[service].id,
    creation_key: SEED + ':' + code,
    creation_fingerprint: hash(SEED + code),
    contact_name: `[MT-${code}] ${label}`,
    phone: '0901234567',
    note: '[MT] Dữ liệu seed để manual test. Các khoản thu là tiền mặt minh họa, không phải giao dịch ngân hàng.',
    version: 0,
    created_at: created,
    updated_at: now(),
  });
}
async function reservation(
  u,
  id,
  service,
  start,
  end,
  status,
  expires,
  quantity = 2,
  size = 'M',
  scheduleId = null,
  c = catalog.wardrobe[0],
) {
  await u.insert('costume_reservations', {
    order_id: id,
    schedule_id: scheduleId,
    costume_id: c.id,
    size,
    quantity,
    receive_date: dayString(start),
    return_date: dayString(end),
    phase: service === 'yearbook' ? 'workflow' : service,
    status,
    expires_at: expires || null,
    released_at: status === 'released' ? end : null,
    release_reason: status === 'released' ? '[MT] Kết thúc sử dụng trang phục' : null,
    name_snapshot: c.name,
    type_id_snapshot: c.costume_type_id,
    type_name_snapshot: '[MT] Trang phục gói',
  });
}
async function album(u, id, service, code, status, start, delivered = false, completed = false) {
  const publicId = hash(SEED + ':album:' + code).slice(0, 24),
    secret = token('album:' + code),
    at = new Date(+start + DAY),
    count =
      service === 'concept'
        ? Math.min(drive.images.length, Math.max(12, Number(catalog.concepts[0].retouch_quota) + 2))
        : 12;
  const finalized = delivered,
    aid = await u.insert('albums', {
      order_id: id,
      service_type: service,
      title: `[MT-${code}] Album kiểm thử`,
      public_id: publicId,
      token_hash: hash(secret),
      shared: true,
      share_expires_at: null,
      status,
      version: 1,
      selection_limit: service === 'yearbook' ? 5 : 0,
      selection_round: finalized ? 1 : 0,
      extra_amount: 0,
      delivery_version: delivered ? 1 : 0,
      cover_drive_id: drive.images[0].id,
      skipped: J([]),
      selection_history: J(finalized ? [{ at, round: 1, count: 3 }] : []),
      finalized_at: finalized ? at : null,
      allow_download: delivered,
      created_at: at,
      updated_at: now(),
    });
  await bulk(
    u,
    'album_folders',
    drive.folders.map((f, i) => ({
      album_id: aid,
      drive_folder_id: f.id,
      resource_key: f.resourceKey || null,
      name: f.name || 'Ảnh nguồn seed',
      position: i,
    })),
  );
  await bulk(
    u,
    'album_photos',
    drive.images.slice(0, count).map((image, i) => ({
      album_id: aid,
      version: 0,
      drive_id: image.id,
      drive_metadata: J(image),
      position: i,
      available: true,
      selected: finalized && i < 3,
      note: finalized && i === 0 ? '[MT] Giữ màu da tự nhiên' : null,
      created_at: at,
      updated_at: at,
    })),
  );
  const raw = await u.rows(
    'SELECT * FROM album_photos WHERE album_id=? AND version=0 ORDER BY position',
    [aid],
  );
  if (finalized) {
    const round = await u.insert('album_selection_rounds', {
      album_id: aid,
      round_no: 1,
      extra_amount: 0,
      finalized_at: at,
      snapshot: J({ count: 3 }),
    });
    await bulk(
      u,
      'album_selections',
      raw.slice(0, 3).map((p, i) => ({
        round_id: round,
        photo_id: p.id,
        drive_id_snapshot: p.drive_id,
        name_snapshot: readJson(p.drive_metadata, {}).name,
        note: p.note,
        checksum_snapshot:
          readJson(p.drive_metadata, {}).checksum || readJson(p.drive_metadata, {}).version,
        position: i,
      })),
    );
  }
  const uploads = [];
  if (delivered) {
    const sharp = r('sharp');
    fs.mkdirSync(deliveryDirectory(), { recursive: true });
    const did = await u.insert('deliveries', {
      order_id: id,
      version: 1,
      delivery_url: null,
      delivered_by: accounts.an.id,
      delivered_at: new Date(+start + 2 * DAY),
      accepted_at: completed ? new Date(+start + 3 * DAY) : null,
      source: 'local',
    });
    for (let i = 0; i < 3; i++) {
      const key = hash(SEED + ':delivery:' + code + ':' + i).slice(0, 24),
        image = await sharp(photos[i]).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true }),
        thumbnail = await sharp(photos[i])
          .resize({ width: 640, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();
      for (const [file, bytes] of [
        [deliveryFile(key), image.data],
        [deliveryFile(key, true), thumbnail],
      ]) {
        if (fs.existsSync(file)) assert.equal(hash(fs.readFileSync(file)), hash(bytes));
        else fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
        assets.push({
          source: path.relative(root, photos[i]),
          target: path.relative(root, file),
          sha256: hash(bytes),
        });
      }
      const upload = await u.insert('uploaded_delivery_files', {
        order_id: id,
        original_photo_id: raw[i].id,
        uploaded_by: accounts.an.id,
        upload_key: SEED + ':' + code + ':' + i,
        sha256: hash(image.data),
        name: `MT-${code}-${i + 1}.jpg`,
        width: image.info.width,
        height: image.info.height,
        bytes: image.data.length,
        deleted_at: null,
        created_at: new Date(+start + 2 * DAY),
        updated_at: now(),
      });
      await u.remember('photos', key, 'uploaded_delivery_files', upload);
      await u.insert('delivery_items', {
        delivery_id: did,
        album_photo_id: null,
        uploaded_file_id: upload,
        position: i,
      });
      uploads.push(upload);
    }
  }
  return { id: aid, publicId, uploads, raw: raw.map((p) => String(p.id)) };
}
async function revision(u, id, service, kind, status, upload, at, round = 1) {
  const rid = await u.insert('revision_requests', {
    order_id: id,
    delivery_version: 1,
    kind: service === 'yearbook' ? 'yearbook' : kind,
    round_no: round,
    note: '[MT] Điều chỉnh sáng và màu da, giữ chi tiết khuôn mặt.',
    status,
    amount: kind === 'paid' ? 150000 : 0,
    terms:
      kind === 'paid'
        ? '[MT] Chỉnh sửa bổ sung ngoài hai vòng miễn phí, khách xác nhận trước khi thanh toán.'
        : null,
    payment_request_id: null,
    requested_by: accounts[service].id,
    requested_at: at,
    resolved_at: status === 'resolved' ? new Date(+at + HOUR) : null,
    accepted_at: kind === 'paid' ? at : null,
  });
  await bulk(u, 'revision_items', [
    {
      revision_id: rid,
      album_photo_id: null,
      uploaded_file_id: upload,
      is_general: false,
      note: '[MT] Tăng sáng nhẹ, giữ màu tự nhiên.',
      resolved: status === 'resolved',
      position: 0,
    },
    {
      revision_id: rid,
      album_photo_id: null,
      uploaded_file_id: null,
      is_general: true,
      note: '[MT] Đồng nhất tông màu cả bộ ảnh.',
      resolved: status === 'resolved',
      position: 1,
    },
  ]);
  return rid;
}
async function feedback(u, id, service, classId, at) {
  await u.insert('feedback', {
    order_id: id,
    class_id: classId || null,
    phone: '0901234567',
    crew_rating: 5,
    crew_description: '[MT] Hướng dẫn rõ ràng.',
    album_rating: 4,
    album_description: '[MT] Màu ảnh tự nhiên.',
    rating: 5,
    comment: '[MT] Phản hồi minh họa để test quản lý đánh giá.',
    content: '[MT] Trải nghiệm chụp thuận tiện.',
    suggestion: '[MT] Gửi hướng dẫn chuẩn bị sớm hơn.',
    is_read: false,
    submitted_at: at,
    created_at: at,
    updated_at: at,
  });
}
const ybCases = [
  ['Y01', 'Chờ admin duyệt', 'intake', 12],
  ['Y02', 'Chờ cọc', 'awaiting_deposit', 14],
  ['Y03', 'Đã chốt, mở nhập học sinh', 'confirmed', 16],
  ['Y04', 'Đang trong giờ chụp', 'confirmed', 0],
  ['Y05', 'Hậu kỳ, chọn ảnh', 'editing', -5],
  ['Y06', 'Đã bàn giao, chờ nghiệm thu', 'delivered', -9],
  ['Y07', 'Khách yêu cầu sửa ảnh', 'revision_requested', -12],
  ['Y08', 'Hoàn thành, có đánh giá', 'completed', -18],
  ['Y09', 'Hủy, còn tiền cần hoàn', 'cancelled', -23],
];
async function seedYearbook(spec, code = spec[0]) {
  return once('order-' + code, async (u) => {
    const [, label, life, offset] = spec,
      p = catalog.packages[0],
      view = await packageDto(u, p),
      n = 12,
      confirmed = !['intake', 'awaiting_deposit', 'cancelled'].includes(life),
      post = ['editing', 'delivered', 'revision_requested', 'completed'].includes(life),
      delivered = ['delivered', 'revision_requested', 'completed'].includes(life),
      completed = life === 'completed',
      empty = spec[0] === 'Y03';
    let start = date(offset, 9),
      end = date(offset, 12);
    if (spec[0] === 'Y04') {
      start = new Date(Math.floor(Date.now() / 1800000) * 1800000 - 1800000);
      end = new Date(+start + 4 * HOUR);
    }
    const created = new Date(Math.min(+start - 7 * DAY, Date.now() - 2 * DAY)),
      total = Number(p.price_per_member) * n,
      deposit = Math.ceil((total * Number(p.deposit_percent)) / 100),
      expiry =
        life === 'awaiting_deposit'
          ? new Date(Date.now() + Number(p.deposit_hold_hours) * HOUR)
          : new Date(+created + Number(p.deposit_hold_hours) * HOUR),
      id = await rootOrder(u, code, 'yearbook', label, created),
      snapshot = {
        name: p.name,
        pricePerMember: Number(p.price_per_member),
        duration: p.duration,
        costumeIds: view.costumes.map((c) => c._id),
        crewRatio: p.crew_ratio,
        editingScope: p.editing_scope,
        deliveryDays: p.delivery_days,
        studentsPerCrew: p.students_per_crew,
        description: p.description || '',
      },
      roster = members(n),
      agreement = {
        version: 1,
        total,
        depositRequired: deposit,
        depositPercent: Number(p.deposit_percent),
        holdHours: Number(p.deposit_hold_hours),
        detailsVersion: p.details_version,
        acceptedAt: created,
        terms: ['[MT] Đồng ý thông tin gói và lịch chụp.'],
        editingTerms: ['Hậu kỳ theo gói đã chọn.'],
      };
    const classId = confirmed
      ? await u.insert('classYearbook', {
          class_name: `[MT-${code}] 12A1`,
          school: '[MT] THPT Minh Họa',
          contact_name: `[MT] Đại diện lớp ${code}`,
          contact_phone: '0901234567',
          contact_address: '[MT] Sân trường',
          total: empty ? 0 : n,
          total_male: empty ? 0 : n / 2,
          total_female: empty ? 0 : n / 2,
          notes: 'Dữ liệu manual test',
          created_by: accounts.yearbook.id,
          created_at: created,
          updated_at: now(),
        })
      : null;
    await u.insert('yearbook_orders', {
      order_id: id,
      package_id: p.id,
      class_id: classId,
      package_snapshot: J(snapshot),
      agreement_snapshot: J(agreement),
      intake_students_snapshot: J(empty ? [] : roster),
      members_count: n,
      class_name: `[MT-${code}] 12A1`,
      school: '[MT] THPT Minh Họa',
      requested_start_at: start,
      requested_end_at: end,
      location: '[MT] Sân trường Minh Họa',
      intake_status:
        life === 'intake' ? 'pending' : life === 'cancelled' ? 'cancelled' : 'approved',
      lifecycle: life === 'intake' ? null : life,
      workflow_created_at: life === 'intake' ? null : created,
      workflow_updated_at: life === 'intake' ? null : now(),
      cancelled_at: life === 'cancelled' ? new Date(+created + DAY) : null,
      cancellation_reason:
        life === 'cancelled' ? '[MT] Khách hủy trước buổi chụp, đối soát hoàn cọc.' : null,
      review_note: life === 'intake' ? null : '[MT] Studio đã duyệt gói.',
      reviewed_by: life === 'intake' ? null : accounts.admin.id,
      reviewed_at: life === 'intake' ? null : new Date(+created + HOUR),
      member_entry_token_hash: empty
        ? require('../backend/src/mysql/commands').digest(token('member:' + code))
        : null,
      member_entry_opened: empty,
      member_entry_opened_at: empty ? now() : null,
      member_entry_closed_at: null,
      member_roster_history: J([]),
      progress_status: post ? (delivered ? 'delivered' : 'editing') : 'not_started',
      delivery_version: delivered ? 1 : 0,
      delivery_url: null,
      delivered_at: delivered ? new Date(+start + 2 * DAY) : null,
      accepted_at: completed ? new Date(+start + 3 * DAY) : null,
      accepted_delivery_version: completed ? 1 : null,
      package_reservation_status:
        life === 'intake'
          ? null
          : life === 'cancelled'
            ? 'released'
            : confirmed
              ? 'confirmed'
              : 'held',
      package_reservation_expires_at: life === 'intake' ? null : expiry,
    });
    if (life !== 'intake' && !empty)
      await bulk(
        u,
        'studentYearbook',
        roster.map((member, i) => ({
          order_id: id,
          class_id: classId,
          position: i,
          ...require('../backend/src/mysql/yearbookRoster').normalizeYearbookMember(member),
          created_at: created,
          updated_at: now(),
        })),
      );
    if (life !== 'intake') {
      const quote = await u.insert('quotes', {
        order_id: id,
        version: 1,
        is_current: true,
        currency: 'VND',
        deposit_required: deposit,
        proposed_schedule: J({
          shootDate: dayString(start),
          startTime: new Date(+start + 7 * HOUR).toISOString().slice(11, 16),
          endTime: new Date(+end + 7 * HOUR).toISOString().slice(11, 16),
          location: '[MT] Sân trường Minh Họa',
        }),
        delivery_terms: J({
          targetDays: p.delivery_days || 14,
          targetDate: new Date(+end + (p.delivery_days || 14) * DAY),
        }),
        editing_terms: J(agreement.editingTerms),
        terms: J(agreement.terms),
        proposed_by: accounts.admin.id,
        proposed_at: new Date(+created + HOUR),
        accepted_by: accounts.yearbook.id,
        accepted_at: created,
      });
      await u.insert('quote_lines', {
        quote_id: quote,
        position: 0,
        label: `Gói ${p.name}`,
        quantity: n,
        unit_price: Number(p.price_per_member),
      });
    }
    const team = [accounts.an.id, accounts.binh.id].slice(
      0,
      Math.ceil(n / (p.students_per_crew || 12)),
    );
    assert(
      team.length >= Math.ceil(n / (p.students_per_crew || 12)),
      'More crew needed for selected package',
    );
    if (life === 'awaiting_deposit')
      await require('../backend/src/mysql/yearbookResources').yearbookCrewAvailable(
        u,
        team,
        start,
        end,
        id,
      );
    if (life !== 'intake' && life !== 'cancelled') {
      await bulk(
        u,
        'order_crew',
        team.flatMap((user, i) => [
          {
            order_id: id,
            user_id: user,
            role: i ? 'support' : 'lead',
            phase: 'assigned',
            status: null,
            start_at: null,
            end_at: null,
            expires_at: null,
          },
          {
            order_id: id,
            user_id: user,
            role: confirmed ? (i ? 'support' : 'lead') : 'photographer',
            phase: confirmed ? 'resource' : 'package_hold',
            status: confirmed ? 'confirmed' : 'held',
            start_at: start,
            end_at: end,
            expires_at: expiry,
          },
        ]),
      );
    }
    if (confirmed) {
      const sid = await u.insert('schedules', {
        order_id: id,
        class_id: classId,
        yearbook_package_id: p.id,
        shoot_date: dayString(start),
        start_at: start,
        end_at: end,
        legacy_start_time: new Date(+start + 7 * HOUR).toISOString().slice(11, 16),
        legacy_end_time: new Date(+end + 7 * HOUR).toISOString().slice(11, 16),
        location: '[MT] Sân trường Minh Họa',
        booked_by: accounts.admin.id,
        status: 'confirmed',
        notes: '[MT] Lịch seed',
        created_at: created,
        updated_at: now(),
      });
      await bulk(
        u,
        'schedule_crew',
        team.map((user, i) => ({ schedule_id: sid, user_id: user, role: i ? 'support' : 'lead' })),
      );
      await u.execute('INSERT INTO schedule_costumes(schedule_id,costume_id) VALUES (?,?)', [
        sid,
        catalog.wardrobe[0].id,
      ]);
      await reservation(
        u,
        id,
        'yearbook',
        start,
        end,
        post ? 'released' : 'confirmed',
        null,
        n,
        'M',
        sid,
      );
    }
    if (!['intake', 'awaiting_deposit'].includes(life)) {
      await payment(u, id, 'deposit', deposit, new Date(+created + 2 * HOUR));
      if (post) await payment(u, id, 'balance', total - deposit, new Date(+end + HOUR));
    }
    let a = null;
    if (post) {
      a = await album(
        u,
        id,
        'yearbook',
        code,
        delivered ? 'closed' : 'open',
        start,
        delivered,
        completed,
      );
      if (life === 'revision_requested')
        await revision(
          u,
          id,
          'yearbook',
          'yearbook',
          'requested',
          a.uploads[0],
          new Date(+start + 3 * DAY),
        );
      if (completed) await feedback(u, id, 'yearbook', classId, new Date(+start + 4 * DAY));
    }
    if (life === 'cancelled')
      await u.insert('order_changes', {
        order_id: id,
        kind: 'cancel',
        status: 'applied',
        is_current: true,
        requested: J({ note: '[MT] Khách hủy lịch' }),
        proposed: J({ finalPayable: 0, refundDue: deposit }),
        final_payable: 0,
        refund_due: deposit,
        previous_lifecycle: 'awaiting_deposit',
        terms: J(['[MT] Hoàn lại số tiền đã nhận.']),
        note: '[MT] Chờ admin hoàn tiền',
        requested_by: accounts.yearbook.id,
        proposed_by: accounts.admin.id,
        accepted_by: accounts.yearbook.id,
        requested_at: new Date(+created + DAY),
        proposed_at: new Date(+created + DAY),
        accepted_at: new Date(+created + DAY),
      });
    if (life === 'awaiting_deposit')
      await createPaymentRequest(u, {
        orderId: id,
        kind: 'deposit',
        amount: deposit,
        expiresAt: expiry,
      });
    await event(u, id, 'yearbook', 'manual_seed', label);
    return {
      id,
      code,
      service: 'yearbook',
      label,
      lifecycle: life,
      classId,
      album: a ? { publicId: a.publicId } : null,
      memberEntry: empty,
      createdAt: now().toISOString(),
      expiresAt: life === 'awaiting_deposit' ? expiry.toISOString() : null,
    };
  });
}
const conceptCases = [
  ['C01', 'Chờ cọc concept', 'awaiting_deposit', 20],
  ['C02', 'Chờ chuẩn bị trang phục', 'confirmed', 22],
  ['C03', 'Chụp xong, khách chọn ảnh', 'selecting', -3],
  ['C04', 'Đã giao ảnh, chờ nghiệm thu', 'delivered', -7],
  ['C05', 'Đang sửa miễn phí', 'revising', -10],
  ['C06', 'Yêu cầu sửa có phí', 'paid_revision', -14],
  ['C07', 'Hoàn thành, có đánh giá', 'completed', -17],
  ['C08', 'Hủy, chờ hoàn tiền', 'cancelled', 24],
];
async function seedConcept(spec, code = spec[0]) {
  return once('order-' + code, async (u) => {
    const [, label, state, offset] = spec,
      c =
        state === 'confirmed'
          ? catalog.concepts.find((row) => row.max_people >= 3) || catalog.concepts[0]
          : catalog.concepts[0],
      pkg = await conceptPackageDto(u, c),
      people = state === 'confirmed' ? Math.min(3, c.max_people) : 1,
      start = date(offset, 14),
      end = new Date(+start + c.duration_minutes * 60000),
      created =
        state === 'awaiting_deposit'
          ? now()
          : new Date(Math.min(+start - 7 * DAY, Date.now() - DAY)),
      awaiting = state === 'awaiting_deposit',
      post = !['awaiting_deposit', 'confirmed', 'cancelled'].includes(state),
      delivered = post && state !== 'selecting',
      completed = ['completed', 'paid_revision'].includes(state),
      deposit = Math.ceil(pkg.price * 0.3),
      expiry = awaiting ? new Date(Date.now() + 15 * 60000) : new Date(+created + 15 * 60000),
      id = await rootOrder(u, code, 'concept', label, created),
      snapshot = {
        ...pkg,
        conceptName: c.name,
        deposit,
        policyVersion: 1,
        depositPercent: 30,
        holdMinutes: 15,
        freeFeedbackRounds: 2,
        acceptedAt: created,
      };
    if (awaiting) {
      const resources = require('../backend/src/mysql/conceptOrderStore');
      if (
        !(await resources.studioAvailable(u, start, end, id)) ||
        !(await resources.photographerFree(u, accounts.an.id, start, end, id))
      )
        throw new db.SqlProblem(409, 'The seed slot is occupied; choose another day.');
    }
    await u.insert('concept_orders', {
      order_id: id,
      concept_id: c.id,
      snapshot: J(snapshot),
      people,
      brief: '[MT] Chụp tự nhiên; kiểm tra lưu số đo và ý tưởng qua các bước.',
      reference_links: J([]),
      start_at: start,
      end_at: end,
      original_start_at: start,
      status: awaiting
        ? 'awaiting_deposit'
        : state === 'cancelled'
          ? 'cancelled'
          : state === 'confirmed'
            ? 'confirmed'
            : completed
              ? 'completed'
              : 'shot',
      reservation_status: awaiting ? 'held' : state === 'cancelled' ? 'released' : 'transferred',
      reservation_expires_at: expiry,
      wardrobe_status: post ? 'returned' : 'pending',
      shot_at: post ? end : null,
      reschedule_count: 0,
      refund_due: state === 'cancelled' ? deposit : 0,
      retained: 0,
    });
    await bulk(
      u,
      'concept_participants',
      Array.from({ length: people }, (_, i) => ({
        order_id: id,
        position: i,
        size: ['M', 'L', 'S'][i % 3],
        height_cm: 165 + i * 5,
        weight_kg: 55 + i * 5,
      })),
    );
    await u.insert('order_crew', {
      order_id: id,
      user_id: accounts.an.id,
      role: 'photographer',
      phase: 'assigned',
      start_at: start,
      end_at: end,
      status: awaiting ? 'held' : state === 'cancelled' ? 'released' : 'confirmed',
      expires_at: expiry,
    });
    if (!awaiting) {
      await payment(u, id, 'deposit', deposit, new Date(+created + 5 * 60000));
      if (post) await payment(u, id, 'balance', pkg.price - deposit, end);
    }
    let a = null;
    if (post) {
      a = await album(
        u,
        id,
        'concept',
        code,
        state === 'paid_revision' ? 'completed' : state,
        start,
        delivered,
        completed,
      );
      if (state === 'revising')
        await revision(
          u,
          id,
          'concept',
          'free',
          'requested',
          a.uploads[0],
          new Date(+start + 3 * DAY),
        );
      if (state === 'paid_revision') {
        for (let i = 1; i <= 2; i++)
          await revision(
            u,
            id,
            'concept',
            'free',
            'resolved',
            a.uploads[i - 1],
            new Date(+start + (3 + i) * DAY),
            i,
          );
        const rid = await revision(
            u,
            id,
            'concept',
            'paid',
            'awaiting_payment',
            a.uploads[0],
            now(),
            3,
          ),
          request = await createPaymentRequest(u, {
            orderId: id,
            kind: 'revision',
            amount: 150000,
            expiresAt: new Date(Date.now() + 24 * HOUR),
          });
        await u.update('revision_requests', 'id', rid, { payment_request_id: request.id });
      }
      if (state === 'completed') await feedback(u, id, 'concept', null, new Date(+start + 4 * DAY));
    }
    if (awaiting)
      await createPaymentRequest(u, {
        orderId: id,
        kind: 'deposit',
        amount: deposit,
        expiresAt: expiry,
      });
    await event(u, id, 'concept', 'manual_seed', label);
    return {
      id,
      code,
      service: 'concept',
      label,
      album: a ? { publicId: a.publicId } : null,
      expiresAt: awaiting ? expiry.toISOString() : null,
      createdAt: now().toISOString(),
    };
  });
}
const rentalCases = [
  ['R01', 'Chờ cọc thuê', 'awaiting_deposit', 5],
  ['R02', 'Đã cọc 30%, còn 70%', 'confirmed', 6],
  ['R03', 'Đủ tiền, giao đồ hôm nay', 'ready', 0],
  ['R04', 'Đang thuê, chưa đến hạn', 'checked_out', -1],
  ['R05', 'Đang thuê, quá hạn', 'overdue', -6],
  ['R06', 'Đã trả, chờ xác nhận phụ phí', 'returned', -10],
  ['R07', 'Hoàn thành, có phí hỏng đồ', 'completed', -15],
  ['R08', 'Đơn cũ có cọc đảm bảo, chờ hoàn', 'security', -20],
  ['R09', 'Hết hạn cọc, có tiền về thiếu', 'payment_review', -4],
];
async function seedRental(spec, code = spec[0]) {
  return once('order-' + code, async (u) => {
    const [, label, state, offset] = spec,
      p = rentalPolicy(),
      receive = date(offset),
      returned = date(offset + (state === 'checked_out' ? 4 : 2)),
      created = new Date(Math.min(+receive - 4 * DAY, Date.now() - DAY)),
      awaiting = state === 'awaiting_deposit',
      security = state === 'security',
      done = ['returned', 'completed', 'security'].includes(state),
      out = ['checked_out', 'overdue', ...['returned', 'completed', 'security']].includes(state),
      locked = !awaiting,
      fee = 50000 * 2 * ((+returned - +receive) / DAY + 1),
      deposit = security ? 200000 : Math.ceil(fee * 0.3),
      expiry = awaiting
        ? new Date(Date.now() + p.holdMinutes * 60000)
        : new Date(+created + p.holdMinutes * 60000),
      id = await rootOrder(u, code, 'rental', label, awaiting ? now() : created),
      c = state === 'overdue' ? catalog.overdue : catalog.wardrobe[0],
      status =
        state === 'ready'
          ? 'confirmed'
          : state === 'overdue'
            ? 'checked_out'
            : security
              ? 'returned'
              : state;
    if (awaiting)
      await require('../backend/src/mysql/rentalStore').ensureRentalStock(
        u,
        {
          pricingMode: 'daily',
          turnaroundDays: p.turnaroundDays,
          receiveDate: receive,
          returnDate: returned,
          lines: [{ costumeSqlId: c.id, name: c.name, size: 'M', quantity: 2 }],
        },
        id,
      );
    await u.insert('rental_orders', {
      order_id: id,
      pricing_mode: security ? 'period' : 'daily',
      auto_checkout: !security,
      policy_version: security ? null : p.version,
      payment_locked_at: locked ? new Date(+created + 5 * 60000) : null,
      requested_receive_date: dayString(receive),
      requested_return_date: dayString(returned),
      reservation_status: state === 'payment_review' ? 'expired' : awaiting ? 'held' : 'confirmed',
      reservation_expires_at: expiry,
      status,
      checked_out_at: out ? receive : null,
      returned_at: done ? returned : null,
    });
    const q = await u.insert('quotes', {
      order_id: id,
      version: 1,
      is_current: true,
      currency: 'VND',
      pricing_mode: security ? 'period' : 'daily',
      rental_days: (+returned - +receive) / DAY + 1,
      turnaround_days: security ? 0 : p.turnaroundDays,
      fee,
      deposit_required: deposit,
      deposit_kind: security ? 'security' : 'advance',
      deposit_percent: security ? null : 30,
      receive_date: dayString(receive),
      return_date: dayString(returned),
      terms: J(
        security
          ? ['[MT] Snapshot đơn cũ: tiền thuê cộng cọc đảm bảo, hoàn cọc sau trả.']
          : p.terms,
      ),
      proposed_by: accounts.admin.id,
      proposed_at: awaiting ? now() : created,
      accepted_by: accounts.rental.id,
      accepted_at: awaiting ? now() : created,
    });
    await u.insert('quote_lines', {
      quote_id: q,
      position: 0,
      label: c.name,
      costume_id: c.id,
      size: 'M',
      quantity: 2,
      unit_price: security ? fee / 2 : 50000,
    });
    await u.insert('rental_requested_items', {
      order_id: id,
      costume_id: c.id,
      name_snapshot: c.name,
      size: 'M',
      quantity: 2,
      unit_price: security ? fee / 2 : 50000,
      position: 0,
    });
    await reservation(
      u,
      id,
      'rental',
      receive,
      returned,
      state === 'payment_review' ? 'expired' : awaiting ? 'held' : 'confirmed',
      expiry,
      2,
      'M',
      null,
      c,
    );
    if (locked) {
      await payment(
        u,
        id,
        'deposit',
        state === 'payment_review' ? 10000 : deposit,
        new Date(+created + 5 * 60000),
      );
      if (!['confirmed', 'payment_review'].includes(state))
        await payment(
          u,
          id,
          'balance',
          security ? fee : fee - deposit,
          new Date(+receive - 2 * HOUR),
        );
    }
    if (state === 'confirmed')
      await createPaymentRequest(u, {
        orderId: id,
        kind: 'balance',
        amount: fee - deposit,
        expiresAt: new Date(Date.now() + 24 * HOUR),
      });
    if (done) {
      const damaged = state === 'completed' ? 1 : 0;
      await u.insert('rental_returns', {
        order_id: id,
        costume_id: c.id,
        size: 'M',
        good: 2 - damaged,
        damaged,
        lost: 0,
      });
      if (damaged) {
        await u.execute(
          "UPDATE costume_inventory SET quantity=quantity-1 WHERE costume_id=? AND size='M' AND `condition`='good'",
          [c.id],
        );
        await u.execute(
          "INSERT INTO costume_inventory(costume_id,size,`condition`,quantity) VALUES (?,'M','damaged',1) ON DUPLICATE KEY UPDATE quantity=quantity+1",
          [c.id],
        );
      }
      const extra = state === 'returned' ? 50000 : state === 'completed' ? 100000 : 0,
        settlement = await u.insert('rental_settlements', {
          order_id: id,
          version: 1,
          is_current: true,
          total: fee + extra,
          note: '[MT] ' + (extra ? 'Phí vệ sinh/sửa chữa minh họa.' : 'Đã nhận đủ trang phục.'),
          proposed_at: returned,
          accepted_at: state === 'returned' ? null : new Date(+returned + HOUR),
        });
      if (extra)
        await u.insert('rental_settlement_charges', {
          settlement_id: settlement,
          position: 0,
          label: state === 'completed' ? '[MT] Phí sửa 1 trang phục' : '[MT] Phí vệ sinh bổ sung',
          amount: extra,
        });
      if (state === 'completed')
        await payment(u, id, 'extra', extra, new Date(+returned + 2 * HOUR));
    }
    if (awaiting)
      await createPaymentRequest(u, {
        orderId: id,
        kind: 'deposit',
        amount: deposit,
        expiresAt: expiry,
      });
    await event(u, id, 'rental', 'manual_seed', label);
    return {
      id,
      code,
      service: 'rental',
      label,
      fee,
      deposit,
      expiresAt: awaiting ? expiry.toISOString() : null,
      createdAt: now().toISOString(),
    };
  });
}
async function fixtureRows() {
  return db.readSql(async (u) =>
    (
      await u.rows(
        'SELECT marker_key,payload FROM seed_markers WHERE marker_key LIKE ? ORDER BY marker_key',
        [SEED + ':order-%'],
      )
    ).map((row) => readJson(row.payload, {})),
  );
}
async function guide() {
  const rows = (await fixtureRows()).sort(
      (a, b) => a.code.slice(0, 3).localeCompare(b.code.slice(0, 3)) || Number(b.id) - Number(a.id),
    ),
    lines = [
      '# Bộ dữ liệu manual test MySQL',
      '',
      'Chỉ dùng trên instance MySQL đang được chọn trong backend/.env. Không commit file này.',
      '',
      '## Tài khoản',
      '',
      'Mật khẩu chung cho các tài khoản seed mới: `' + credentials.password + '`',
      '',
      '| Tài khoản | Vai trò |',
      '|---|---|',
      ...Object.values(accounts).map((a) => `| ${a.username} | ${a.role}: ${a.name} |`),
      '',
      'Đăng nhập: http://localhost:4001/login',
      '',
      '## Các tình huống',
      '',
      '| Mã | Tình huống | Khách hàng | Admin |',
      '|---|---|---|---|',
    ];
  for (const s of rows) {
    const base =
        s.service === 'yearbook'
          ? 'bookings'
          : s.service === 'concept'
            ? 'concept-orders'
            : 'rentals',
      staff =
        s.service === 'yearbook'
          ? 'workflow-bookings'
          : s.service === 'concept'
            ? 'concept-orders'
            : 'rental-orders';
    lines.push(
      `| ${s.code} | ${s.label}${s.expiresAt && +new Date(s.expiresAt) <= Date.now() ? ' (QR cũ đã hết hạn; chọn thế hệ mới nhất)' : ''} | http://localhost:4001/account/${base}/${s.id}${s.expiresAt ? '?payment=deposit' : ''} | http://localhost:4001/${staff}/${s.id} |`,
    );
  }
  lines.push(
    '',
    '## Liên kết album / nhập học sinh',
    '',
    'Các liên kết vẫn yêu cầu tài khoản và kiểm tra quyền theo luồng hiện tại.',
  );
  for (const s of rows) {
    if (s.album)
      lines.push(
        `- ${s.code}: http://localhost:4001/${s.service === 'concept' ? 'concept-albums' : 'albums'}/${s.album.publicId}#access=${token('album:' + s.code)}`,
      );
    if (s.memberEntry)
      lines.push(
        `- ${s.code} nhập học sinh: http://localhost:4001/member-intake/${token('member:' + s.code)}`,
      );
    if (s.expiresAt) lines.push(`- ${s.code} hạn QR hiện tại: ${s.expiresAt} (UTC).`);
  }
  const restored = await db.readSql((u) =>
    u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [
      SEED + ':existing-completed-concept-album',
    ]),
  );
  for (const album of readJson(restored?.payload, {}).filled || [])
    lines.push(
      `- Đơn concept cũ ${album.id}, album minh họa đã bổ sung: http://localhost:4001/concept-albums/${album.publicId}#access=${token('album:' + album.code)}`,
    );
  lines.push(
    '',
    '## Lưu ý',
    '',
    '- Tìm `[MT-` trên danh sách để lọc các đơn kiểm thử.',
    '- Trong mỗi nhóm ca cọc, thế hệ mới nhất nằm đầu nhóm. Các QR cũ được giữ để thử hết hạn/đặt lại.',
    '- Thợ An: bản công khai 1, bản chờ duyệt 2, bản nháp mới hơn 3. Duyệt bản 2 phải giữ bản nháp 3.',
    '- Thợ Bình: bản công khai 1, bản sửa bị từ chối 2, bản nháp 3.',
    '- Khách other dùng thử truy cập đơn không thuộc mình; inactive dùng thử đăng nhập tài khoản khóa.',
    '- Các khoản thu seed là tiền mặt minh họa, không phải receipt SePay. Không chuyển tiền thật.',
    '- Các ngày chụp và ngày thuê tính tương đối lúc tạo. Ca Y04 chỉ đang chụp trong cửa sổ lịch thực tế.',
    '- C01/R01 giữ 15 phút theo cấu hình hiện tại; hết hạn chạy `node ops/seed-mysql-manual.cjs refresh-pending` để tạo ca mới. Đơn cũ được giữ lại.',
    '- Chạy lại apply không reset thao tác manual test.',
    '- Ảnh gallery thiếu được thay bằng ảnh minh họa có sẵn của dự án, giữ nguyên URL. Ảnh Drive dùng thư mục thực đã kiểm tra đọc được.',
    '',
  );
  fs.writeFileSync(path.join(directory, 'guide.md'), lines.join('\n'), { mode: 0o600 });
  privateJson('fixtures.json', { generatedAt: now().toISOString(), accounts, scenarios: rows });
}
async function apply() {
  await prepare();
  await repair();
  await repairWorkflowGaps();
  await portfolios();
  for (const spec of ybCases.filter((s) => s[0] !== 'Y02')) await seedYearbook(spec);
  for (const spec of conceptCases.filter((s) => s[0] !== 'C01')) await seedConcept(spec);
  for (const spec of rentalCases.filter((s) => s[0] !== 'R01')) await seedRental(spec);
  await seedYearbook(ybCases[1]);
  await seedConcept(conceptCases[0]);
  await seedRental(rentalCases[0]);
  await normalizeInitialDates();
  await seedFinanceExtras();
  await inventoryAssets();
  const manifestFile = path.join(directory, 'asset-manifest.json');
  const prior = fs.existsSync(manifestFile)
    ? JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    : [];
  privateJson('asset-manifest.json', [
    ...new Map([...prior, ...assets].map((asset) => [asset.target, asset])).values(),
  ]);
  await guide();
  console.log('Manual-test guide: ' + path.join(directory, 'guide.md'));
}
async function normalizeInitialDates() {
  await once('initial-fixture-dates', async (u) => {
    const rows = await u.rows(
      'SELECT id,created_at FROM orders WHERE creation_key LIKE ? AND created_at>UTC_TIMESTAMP(3)',
      [SEED + ':%'],
    );
    for (const row of rows) {
      const created = new Date(Date.now() - DAY),
        paid = new Date(+created + 5 * 60000);
      await u.update('orders', 'id', String(row.id), { created_at: created });
      await u.execute('UPDATE quotes SET proposed_at=?,accepted_at=? WHERE order_id=?', [
        created,
        created,
        row.id,
      ]);
      await u.execute('UPDATE payments SET received_at=? WHERE order_id=?', [paid, row.id]);
      await u.execute(
        'UPDATE finance_transactions SET transaction_at=?,created_at=?,updated_at=? WHERE order_id=? AND payment_id IS NOT NULL',
        [paid, paid, paid, row.id],
      );
      await u.execute(
        'UPDATE rental_orders SET payment_locked_at=?,reservation_expires_at=? WHERE order_id=?',
        [paid, new Date(+created + 15 * 60000), row.id],
      );
    }
    const c = await u.one(
      "SELECT o.id,r.created_at FROM orders o JOIN payment_requests r ON r.order_id=o.id AND r.kind='deposit' WHERE o.creation_key=?",
      [SEED + ':C01'],
    );
    if (c) {
      await u.update('orders', 'id', String(c.id), { created_at: c.created_at });
      const row = await u.one('SELECT snapshot FROM concept_orders WHERE order_id=?', [c.id]),
        snapshot = readJson(row.snapshot, {});
      snapshot.acceptedAt = c.created_at;
      await u.update('concept_orders', 'order_id', String(c.id), { snapshot: J(snapshot) });
    }
    const y = await u.one('SELECT id FROM orders WHERE creation_key=?', [SEED + ':Y02']);
    if (y) {
      await u.update('yearbook_orders', 'order_id', String(y.id), { reviewed_at: now() });
      await u.execute('UPDATE quotes SET proposed_at=? WHERE order_id=?', [now(), y.id]);
    }
    return {
      futureCreatedOrders: rows.map((row) => String(row.id)),
      alignedPendingConcept: c ? String(c.id) : null,
    };
  });
}
async function seedFinanceExtras() {
  await once('finance-and-rental-feedback', async (u) => {
    const completed = readJson(
      (await u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [SEED + ':order-R07']))
        .payload,
      {},
    );
    if (!(await u.one('SELECT id FROM feedback WHERE order_id=?', [completed.id])))
      await feedback(u, completed.id, 'rental', null, date(-11, 10));
    const category = await u.insert('finance_categories', {
      name: '[MT] Chi phí vận hành kiểm thử',
      type: 'expense',
      is_default: false,
      created_by: accounts.admin.id,
      created_at: now(),
      updated_at: now(),
    });
    const expense = await u.insert('finance_transactions', {
      order_id: completed.id,
      payment_id: null,
      class_id: null,
      category_id: category,
      type: 'expense',
      amount: 80000,
      description: '[MT seed] Chi phí sửa trang phục minh họa, không phải khoản hoàn khách.',
      transaction_at: date(-11, 11),
      created_by: accounts.admin.id,
      refund_processed: false,
      payment_source: 'manual',
      provider_receipt_id: null,
      created_at: now(),
      updated_at: now(),
    });
    return { expenseId: expense, rentalOrderId: completed.id };
  });
}
async function inventoryAssets() {
  const sourceByHash = new Map(
    photos.map((file) => [hash(fs.readFileSync(file)), path.relative(root, file)]),
  );
  const record = (file, source) => {
    assert(fs.existsSync(file), 'Referenced seed asset missing');
    const sha256 = hash(fs.readFileSync(file));
    assets.push({
      source:
        source ||
        sourceByHash.get(sha256) ||
        'Seed JPEG/thumbnail converted from project sample image',
      target: path.relative(root, file),
      sha256,
    });
  };
  const gallery = await db.readSql((u) =>
    u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [SEED + ':gallery']),
  );
  for (const image of readJson(gallery?.payload, {}).repaired || [])
    record(
      path.resolve(root, 'backend', env.UPLOAD_DIR || '../.data/package-media', image.file),
      image.source,
    );
  const media = await db.readSql((u) =>
    u.rows(
      "SELECT url FROM photographer_portfolio_images UNION SELECT JSON_UNQUOTE(JSON_EXTRACT(content,'$.portraitUrl')) AS url FROM photographer_profile_contents UNION SELECT JSON_UNQUOTE(JSON_EXTRACT(content,'$.coverUrl')) AS url FROM photographer_profile_contents",
    ),
  );
  for (const { url } of media) {
    const match = String(url || '').match(
      /^\/api\/photographers\/([a-f0-9]{24}|[1-9]\d{0,19})\/portfolio-media\/([a-f0-9-]{36}\.webp)$/,
    );
    if (match)
      record(
        path.resolve(
          env.PORTFOLIO_UPLOAD_DIR || path.join(root, '.data/portfolio-media'),
          match[1],
          match[2],
        ),
      );
  }
  const files = await db.readSql((u) =>
    u.rows(
      "SELECT m.source_id FROM uploaded_delivery_files f JOIN legacy_id_map m ON m.target_table='uploaded_delivery_files' AND m.target_id=f.id AND m.source_path='' WHERE f.upload_key LIKE ? AND f.deleted_at IS NULL",
      [SEED + ':%'],
    ),
  );
  for (const file of files)
    for (const thumbnail of [false, true]) record(deliveryFile(file.source_id, thumbnail));
}
async function repairWorkflowGaps() {
  await once('isolate-initial-overdue-stock', async (u) => {
    const marker = await u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [
      SEED + ':order-R05',
    ]);
    if (!marker) return { skipped: 'Not present yet' };
    const fixture = readJson(marker.payload, {}),
      row = await u.one('SELECT version FROM orders WHERE id=? FOR UPDATE', [fixture.id]);
    if (row.version !== 0) return { skipped: 'Manual progress preserved' };
    const c = catalog.overdue;
    await u.execute(
      'UPDATE rental_requested_items SET costume_id=?,name_snapshot=? WHERE order_id=?',
      [c.id, c.name, fixture.id],
    );
    await u.execute(
      'UPDATE quote_lines l JOIN quotes q ON q.id=l.quote_id SET l.costume_id=?,l.label=? WHERE q.order_id=?',
      [c.id, c.name, fixture.id],
    );
    await u.execute(
      'UPDATE costume_reservations SET costume_id=?,name_snapshot=? WHERE order_id=?',
      [c.id, c.name, fixture.id],
    );
    return { id: fixture.id, costumeId: c.id };
  });
  await sharingContracts();
  await once('initial-live-shoot-window', async (u) => {
    const row = await u.one(
      'SELECT o.id,o.version,y.requested_start_at,y.requested_end_at FROM orders o JOIN yearbook_orders y ON y.order_id=o.id WHERE o.creation_key=? FOR UPDATE',
      [SEED + ':Y04'],
    );
    if (!row || row.version !== 0)
      return { skipped: 'The fixture has already been used or is not present.' };
    const start = new Date(row.requested_start_at),
      end = new Date(+start + 4 * HOUR),
      team = (
        await u.rows("SELECT user_id FROM order_crew WHERE order_id=? AND phase='assigned'", [
          row.id,
        ])
      ).map((person) => String(person.user_id));
    await require('../backend/src/mysql/yearbookResources').yearbookCrewAvailable(
      u,
      team,
      start,
      end,
      String(row.id),
    );
    await u.update('yearbook_orders', 'order_id', String(row.id), { requested_end_at: end });
    await u.execute('UPDATE schedules SET end_at=?,legacy_end_time=? WHERE order_id=?', [
      end,
      new Date(+end + 7 * HOUR).toISOString().slice(11, 16),
      row.id,
    ]);
    await u.execute(
      "UPDATE order_crew SET end_at=? WHERE order_id=? AND phase IN ('resource','package_hold')",
      [end, row.id],
    );
    const quote = await u.one(
        'SELECT id,proposed_schedule FROM quotes WHERE order_id=? AND is_current=1',
        [row.id],
      ),
      schedule = readJson(quote.proposed_schedule, {});
    schedule.endTime = new Date(+end + 7 * HOUR).toISOString().slice(11, 16);
    await u.update('quotes', 'id', String(quote.id), { proposed_schedule: J(schedule) });
    return {
      id: String(row.id),
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      reason: 'Initial seed half-day window; no manual progress was reset.',
    };
  });
  await once('existing-confirmed-deposit', async (u) => {
    const rows = await u.rows(
      "SELECT y.order_id,q.deposit_required,COALESCE((SELECT SUM(IF(p.kind='refund',-p.amount,p.amount)) FROM payments p WHERE p.order_id=y.order_id),0) AS net FROM yearbook_orders y JOIN orders o ON o.id=y.order_id JOIN quotes q ON q.order_id=y.order_id AND q.is_current=1 WHERE y.lifecycle='confirmed' AND y.intake_status='approved' AND (o.creation_key IS NULL OR o.creation_key NOT LIKE ?) AND q.deposit_required>COALESCE((SELECT SUM(IF(p.kind='refund',-p.amount,p.amount)) FROM payments p WHERE p.order_id=y.order_id),0)",
      [SEED + '%'],
    );
    const filled = [];
    for (const row of rows) {
      const amount = Number(row.deposit_required) - Number(row.net);
      await payment(u, String(row.order_id), 'deposit', amount, now());
      await event(
        u,
        String(row.order_id),
        'yearbook',
        'manual_seed_deposit',
        'Bổ sung cọc tiền mặt minh họa còn thiếu của đơn seed đã chốt lịch, giữ nguyên báo giá.',
      );
      filled.push({ id: String(row.order_id), amount });
    }
    return { filled };
  });
  await once('existing-revision-items', async (u) => {
    const rows = await u.rows(
      'SELECT r.* FROM revision_requests r WHERE NOT EXISTS(SELECT 1 FROM revision_items i WHERE i.revision_id=r.id)',
    );
    for (const row of rows)
      await u.insert('revision_items', {
        revision_id: row.id,
        album_photo_id: null,
        uploaded_file_id: null,
        is_general: true,
        note: row.note || '[MT] Góp ý chung: đồng nhất ánh sáng và màu da.',
        resolved: row.status === 'resolved',
        position: 0,
      });
    return { filled: rows.map((row) => String(row.id)) };
  });
  await once('existing-completed-concept-album', async (u) => {
    const rows = await u.rows(
        "SELECT c.* FROM concept_orders c JOIN orders o ON o.id=c.order_id WHERE c.status='completed' AND (o.creation_key IS NULL OR o.creation_key NOT LIKE ?) AND NOT EXISTS(SELECT 1 FROM albums a WHERE a.order_id=c.order_id)",
        [SEED + '%'],
      ),
      filled = [];
    for (const row of rows) {
      const code = 'E' + row.order_id,
        a = await album(
          u,
          String(row.order_id),
          'concept',
          code,
          'completed',
          new Date(row.start_at),
          true,
          true,
        );
      await event(
        u,
        String(row.order_id),
        'concept',
        'manual_seed_delivery',
        'Bổ sung album và ảnh bàn giao minh họa cho đơn seed đã hoàn thành.',
      );
      filled.push({ id: String(row.order_id), code, publicId: a.publicId });
    }
    return { filled };
  });
}
async function sharingContracts() {
  await once('album-payment-gate', async (u) => {
    const rows = await u.rows(
      "SELECT p.* FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.service_type='concept' AND o.creation_key LIKE ? AND p.kind='balance' AND p.source='manual' AND NOT EXISTS(SELECT 1 FROM payment_requests r WHERE r.order_id=o.id AND r.kind='balance' AND r.status='paid')",
      [SEED + ':%'],
    );
    for (const p of rows) {
      const request = await createPaymentRequest(u, {
        orderId: String(p.order_id),
        kind: 'balance',
        amount: Number(p.amount),
        expiresAt: new Date(Date.now() + DAY),
      });
      await u.update('payment_requests', 'id', request.id, {
        status: 'paid',
        created_at: new Date(+new Date(p.received_at) - HOUR),
        expires_at: new Date(+new Date(p.received_at) + HOUR),
      });
      await u.update('payments', 'id', String(p.id), { request_id: request.id });
    }
    return { linkedBalancePayments: rows.map((p) => String(p.id)) };
  });
  await once('shared-token-contract', async (u) => {
    const scenarios = (
      await u.rows('SELECT payload FROM seed_markers WHERE marker_key LIKE ?', [SEED + ':order-%'])
    ).map((row) => readJson(row.payload, {}));
    const extra = await u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [
      SEED + ':existing-completed-concept-album',
    ]);
    const shares = [
      ...scenarios.filter((s) => s.album).map((s) => ({ id: s.id, code: s.code })),
      ...(readJson(extra?.payload, {}).filled || []),
    ];
    for (const share of shares)
      await u.execute('UPDATE albums SET token_hash=? WHERE order_id=?', [
        hash(token('album:' + share.code)),
        share.id,
      ]);
    for (const s of scenarios.filter((s) => s.memberEntry))
      await u.update('yearbook_orders', 'order_id', s.id, {
        member_entry_token_hash: require('../backend/src/mysql/commands').digest(
          token('member:' + s.code),
        ),
      });
    return {
      albumOrders: shares.map((s) => s.id),
      memberOrders: scenarios.filter((s) => s.memberEntry).map((s) => s.id),
    };
  });
}
async function refreshPending() {
  await prepare();
  const rows = await fixtureRows();
  for (const [spec, seed] of [
    [ybCases[1], seedYearbook],
    [conceptCases[0], seedConcept],
    [rentalCases[0], seedRental],
  ]) {
    const previous = rows
      .filter((row) => row.code === spec[0] || row.code.startsWith(spec[0] + 'r'))
      .sort((a, b) => Number(b.id) - Number(a.id))[0];
    if (previous && previous.expiresAt && +new Date(previous.expiresAt) > Date.now()) {
      const active = await db.readSql((u) =>
        u.one(
          "SELECT id FROM payment_requests WHERE order_id=? AND kind='deposit' AND status='pending' AND expires_at>UTC_TIMESTAMP(3)",
          [previous.id],
        ),
      );
      if (active) {
        console.log('Still active ' + previous.code);
        continue;
      }
    }
    const generation =
      rows.filter((row) => row.code === spec[0] || row.code.startsWith(spec[0] + 'r')).length + 1;
    assert(
      spec[3] + 3 * (generation - 1) <= 80,
      'Create a fresh booking through the UI once the fixture horizon is exhausted.',
    );
    const shifted = [...spec];
    shifted[3] += 3 * (generation - 1);
    for (let attempt = 0; ; attempt++) {
      try {
        await seed(shifted, spec[0] + 'r' + generation);
        break;
      } catch (error) {
        if (error.status !== 409 || attempt >= 10) throw error;
        shifted[3]++;
      }
    }
  }
  await guide();
  console.log('Updated private guide; old orders preserved.');
}
async function verify() {
  const report = await db.readSql(async (u) => {
    const rows = (
      await u.rows('SELECT payload FROM seed_markers WHERE marker_key LIKE ?', [SEED + ':order-%'])
    ).map((row) => readJson(row.payload, {}));
    assert(rows.length >= 26, 'The full 26-case set must exist');
    const ids = rows.map((row) => row.id),
      marks = ids.map(() => '?').join(',');
    const issues = await u.rows(
      `SELECT p.id FROM payments p LEFT JOIN finance_transactions t ON t.payment_id=p.id AND t.order_id=p.order_id WHERE p.order_id IN (${marks}) AND (t.id IS NULL OR t.amount<>p.amount OR t.type<>CASE WHEN p.kind='refund' THEN 'expense' ELSE 'income' END OR p.source<>'manual' OR p.recorded_by IS NULL)`,
      ids,
    );
    assert.equal(issues.length, 0, 'Seed payment / finance mismatch');
    const rentals = await u.rows(
      `SELECT q.*,SUM(l.quantity*l.unit_price) AS subtotal FROM quotes q JOIN quote_lines l ON l.quote_id=q.id JOIN orders o ON o.id=q.order_id WHERE o.service_type='rental' AND o.id IN (${marks}) GROUP BY q.id`,
      ids,
    );
    for (const quote of rentals) {
      assert.equal(
        Number(quote.fee),
        Number(quote.subtotal) * (quote.pricing_mode === 'daily' ? quote.rental_days : 1),
        'Rental fee must include all rental days',
      );
      if (quote.deposit_kind === 'advance')
        assert.equal(
          Number(quote.deposit_required),
          Math.ceil(Number(quote.fee) * 0.3),
          'Rental advance must be 30%',
        );
    }
    const roster = await u.rows(
      `SELECT y.order_id,y.members_count,COUNT(s.id) AS n,SUM(s.height_cm IS NULL OR s.weight_kg IS NULL OR COALESCE(s.shirt_size,'')='' OR COALESCE(s.pants_size,'')='') AS missing FROM yearbook_orders y LEFT JOIN studentYearbook s ON s.order_id=y.order_id WHERE y.order_id IN (${marks}) GROUP BY y.order_id`,
      ids,
    );
    for (const row of roster) {
      const seed = rows.find((s) => s.id === String(row.order_id));
      if (seed.code !== 'Y01' && seed.code !== 'Y03') {
        assert.equal(Number(row.n), row.members_count, 'Seed roster incomplete');
        assert.equal(Number(row.missing), 0, 'Seed measurements incomplete');
      }
    }
    const published = await u.rows(
      'SELECT p.id,c.state,c.revision,p.published_revision FROM photographer_profiles p JOIN photographer_profile_contents c ON c.id=p.published_content_id WHERE p.published=1',
    );
    for (const profile of published) {
      assert(['approved', 'legacy_published'].includes(profile.state));
      assert.equal(profile.revision, profile.published_revision);
    }
    const galleries = [];
    for (const p of await u.rows('SELECT details FROM yearbook_packages'))
      for (const image of readJson(p.details, {}).gallery || []) {
        const file =
          image.id ||
          String(image.url || '')
            .split('/')
            .pop();
        if (file) {
          assert.match(file, /^[a-f0-9-]{36}\.webp$/i);
          assert(
            fs.existsSync(
              path.resolve(root, 'backend', env.UPLOAD_DIR || '../.data/package-media', file),
            ),
            'Gallery file missing',
          );
          galleries.push(file);
        }
      }
    const uploads = await u.rows(
      `SELECT f.id,f.sha256,f.bytes,m.source_id FROM uploaded_delivery_files f JOIN legacy_id_map m ON m.target_table='uploaded_delivery_files' AND m.target_id=f.id AND m.source_path='' WHERE f.order_id IN (${marks}) AND f.deleted_at IS NULL`,
      ids,
    );
    for (const upload of uploads) {
      const bytes = fs.readFileSync(deliveryFile(upload.source_id));
      assert.equal(hash(bytes), upload.sha256);
      assert.equal(bytes.length, Number(upload.bytes));
      assert(fs.existsSync(deliveryFile(upload.source_id, true)));
    }
    const wrongItems = await u.rows(
      `SELECT i.id FROM revision_items i JOIN revision_requests r ON r.id=i.revision_id LEFT JOIN uploaded_delivery_files f ON f.id=i.uploaded_file_id WHERE r.order_id IN (${marks}) AND i.uploaded_file_id IS NOT NULL AND (f.id IS NULL OR f.order_id<>r.order_id)`,
      ids,
    );
    assert.equal(wrongItems.length, 0, 'Revision photo belongs to another order');
    const forbidden = await u.one('SELECT COUNT(*) AS n FROM users WHERE role_id IN (2,4,5)');
    assert.equal(Number(forbidden.n), 0, 'Retired roles must stay absent');
    const counts = await u.one(
      `SELECT COUNT(*) AS orders,(SELECT COUNT(*) FROM payments WHERE order_id IN (${marks})) AS payments,(SELECT COUNT(*) FROM deliveries WHERE order_id IN (${marks})) AS deliveries,(SELECT COUNT(*) FROM revision_requests WHERE order_id IN (${marks})) AS revisions,(SELECT COUNT(*) FROM rental_settlements WHERE order_id IN (${marks})) AS settlements FROM orders WHERE id IN (${marks})`,
      [...ids, ...ids, ...ids, ...ids, ...ids],
    );
    return {
      checkedAt: now().toISOString(),
      checks: [
        '26 scenario markers',
        'payments have matching finance records',
        'inclusive rental totals and 30% advance',
        'rosters and measurements',
        'only approved public portfolio revisions',
        'all gallery files exist',
        'delivery bytes, hashes and thumbnails',
        'revision items owned by the order',
        'retired roles absent',
      ],
      counts,
      galleryFiles: galleries.length,
      verifiedDeliveryFiles: uploads.length,
    };
  });
  privateJson('verification.json', report);
  console.log(J(report, null, 2));
}
async function smoke() {
  credentials = JSON.parse(fs.readFileSync(path.join(directory, 'credentials.json'), 'utf8'));
  accounts = await db.readSql(async (u) =>
    readJson(
      (await u.one('SELECT payload FROM seed_markers WHERE marker_key=?', [SEED + ':accounts']))
        .payload,
      {},
    ),
  );
  const rows = await fixtureRows(),
    results = [],
    tokens = {};
  async function request(method, url, who, body, expected = 200, headers = {}) {
    const response = await fetch('http://127.0.0.1:5002' + url, {
      method,
      headers: {
        ...headers,
        ...(who ? { Authorization: 'Bearer ' + tokens[who] } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: J(body) } : {}),
      signal: AbortSignal.timeout(90000),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      expected,
      method +
        ' ' +
        url
          .replace(/token=[^&]+/, 'token=<private>')
          .replace(/member-intake\/[^/?]+/, 'member-intake/<private>') +
        ' ' +
        (data.message || ''),
    );
    results.push({
      method,
      path: url
        .replace(/token=[^&]+/, 'token=<private>')
        .replace(/member-intake\/[^/?]+/, 'member-intake/<private>'),
      actor: who || 'anonymous',
      status: response.status,
    });
    privateJson('api-smoke-progress.json', {
      checkedAt: now().toISOString(),
      passed: results.length,
      results,
    });
    return data.data;
  }
  for (const key of ['admin', 'an', 'binh', 'yearbook', 'concept', 'rental', 'other']) {
    const data = await request('POST', '/api/auth/login', null, {
      username: accounts[key].username,
      password: credentials.password,
    });
    tokens[key] = data.token;
    assert(data.user.roles.includes(accounts[key].role));
  }
  await request(
    'POST',
    '/api/auth/login',
    null,
    { username: accounts.inactive.username, password: credentials.password },
    401,
  );
  const readCase = async (s) => {
    const base =
      s.service === 'yearbook'
        ? 'bookings'
        : s.service === 'concept'
          ? 'concept-orders'
          : 'rentals';
    await request('GET', `/api/${base}/${s.id}`, s.service);
    await request(
      'GET',
      s.service === 'yearbook' ? `/api/bookings/${s.id}/workflow` : `/api/${base}/${s.id}`,
      'admin',
    );
    if (s.album) await request('GET', `/api/${base}/${s.id}/album`, s.service);
  };
  const cases = process.argv.includes('--pending')
    ? ['Y02', 'C01', 'R01'].map(
        (code) =>
          rows
            .filter((row) => row.code === code || row.code.startsWith(code + 'r'))
            .sort((a, b) => Number(b.id) - Number(a.id))[0],
      )
    : rows;
  // Two independent reads at a time keep the local API responsive against Railway.
  for (let index = 0; !process.argv.includes('--links') && index < cases.length; index += 2) {
    await Promise.all(cases.slice(index, index + 2).map(readCase));
    console.log(`API checked ${Math.min(index + 2, cases.length)}/${cases.length} scenarios`);
  }
  for (const service of ['yearbook', 'concept', 'rental']) {
    const s = rows.find((s) => s.service === service),
      base =
        service === 'yearbook' ? 'bookings' : service === 'concept' ? 'concept-orders' : 'rentals';
    await request('GET', `/api/${base}/${s.id}`, 'other', null, 404);
  }
  for (const key of ['an', 'binh'])
    await request('GET', `/api/photographers/${accounts[key].id}/portfolio`, 'other');
  const s = rows.find((s) => s.code === 'C03');
  await request('GET', `/api/public/concept-albums/${s.album.publicId}`, 'other', null, 200, {
    'X-Album-Token': token('album:' + s.code),
  });
  await request('GET', `/api/public/concept-albums/${s.album.publicId}`, null, null, 401, {
    'X-Album-Token': token('album:' + s.code),
  });
  const member = rows.find((s) => s.code === 'Y03');
  await request('GET', `/api/public/member-intake/${token('member:' + member.code)}`, 'yearbook');
  const state = await request('GET', '/api/photographers/me/portfolio', 'an'),
    published = await request('GET', `/api/photographers/${accounts.an.id}/portfolio`, 'other');
  assert.notEqual(
    state.content.title,
    published.title,
    'The newer draft must not replace the public snapshot',
  );
  async function media(url, who, expected = 200, checksum) {
    const response = await fetch('http://127.0.0.1:5002' + url, {
      headers: who ? { Authorization: 'Bearer ' + tokens[who] } : {},
      signal: AbortSignal.timeout(60000),
    });
    assert.equal(response.status, expected, 'Media access ' + url);
    if (expected === 200) {
      assert.match(response.headers.get('content-type') || '', /^image\//);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert(bytes.length > 100);
      if (checksum) assert.equal(hash(bytes), checksum);
    } else await response.arrayBuffer();
    results.push({ method: 'GET', path: url, actor: who || 'anonymous', status: response.status });
  }
  await media(published.portraitUrl, null);
  await media(state.content.portraitUrl, null, 404);
  await media(state.content.portraitUrl, 'an');
  await media(state.content.portraitUrl, 'other', 404);
  const delivered = rows.find((row) => row.code === 'C04'),
    file = await db.readSql((u) =>
      u.one(
        "SELECT f.sha256,m.source_id FROM uploaded_delivery_files f JOIN legacy_id_map m ON m.target_table='uploaded_delivery_files' AND m.target_id=f.id AND m.source_path='' WHERE f.order_id=? ORDER BY f.id LIMIT 1",
        [delivered.id],
      ),
    );
  const imageUrl = `/api/concept-orders/${delivered.id}/delivery/photos/${file.source_id}`;
  await media(imageUrl, 'concept', 200, file.sha256);
  await media(imageUrl, 'other', 404);
  privateJson(
    process.argv.includes('--pending')
      ? 'api-smoke-pending.json'
      : process.argv.includes('--links')
        ? 'api-smoke-links.json'
        : 'api-smoke.json',
    {
      checkedAt: now().toISOString(),
      passed: results.length,
      results,
    },
  );
  console.log('Live API checks passed: ' + results.length);
}
async function main() {
  assert.equal(env.DB_ENGINE, 'mysql', 'The configured application must select MySQL');
  assert.equal(env.EMAIL_ENABLED, 'false', 'Manual seed requires email disabled');
  assert.equal(env.SEPAY_MODE, 'sandbox', 'Keep the selected SePay provider Test mode');
  const identity = await db.initializeSql();
  assert.equal(
    identity.fingerprint,
    env.MYSQL_PRIMARY_FINGERPRINT,
    'MySQL target fingerprint mismatch',
  );
  const command = process.argv[2] || 'audit';
  if (command === 'audit')
    return audit(
      fs.existsSync(path.join(directory, 'audit-before.json'))
        ? 'audit-after.json'
        : 'audit-before.json',
    );
  const removed = await db.readSql((u) =>
    u.one('SELECT marker_key FROM seed_markers WHERE marker_key=?', [SEED + ':removed']),
  );
  if (removed)
    throw new Error('Bộ dữ liệu [MT] đã được xóa theo yêu cầu ngày 09/12/2026; không tự tạo lại hoặc refresh seed.');
  if (command === 'apply') return apply();
  if (command === 'verify') return verify();
  if (command === 'smoke') return smoke();
  if (command === 'refresh-pending') return refreshPending();
  throw new Error('Use audit, apply, verify, smoke or refresh-pending');
}
main()
  .catch((error) => {
    try {
      privateJson('last-error.json', {
        at: now().toISOString(),
        code: error.code,
        message: error.message,
        stack: error.stack,
      });
    } catch {}
    console.error(
      error.code
        ? 'Manual seed failed (' + error.code + '); sensitive values omitted'
        : error.message,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.closeSql();
  });
