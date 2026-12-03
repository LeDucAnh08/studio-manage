// Isolated browser fixtures: no request reaches the configured business database.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');
const root = path.resolve(__dirname, '../..');
const evidence = path.join(root, '.workflow-tools/yearbook-album-feedback');
const at = '2026-12-03T02:00:00Z';
const note = 'Điều chỉnh ánh sáng và giữ màu da tự nhiên cho toàn album.';
const photo = { id: 'edited', source: 'drive', driveId: 'drive-edited', name: 'Lop-12A.jpg', width: 1200, height: 800, folderId: 'folder', deliveryVersion: 1, available: true, selected: false, note: 'Ghi chú từng ảnh cũ' };
function fixture() {
  return {
    booking: { _id: 'album-feedback-test', status: 'approved', packageName: 'Kỉ yếu', className: '12A', members: 30, startAt: at, endAt: at, location: 'Sân trường' },
    workflow: { bookingId: 'album-feedback-test', version: 8, lifecycle: 'delivered', quote: null, payments: null, resources: null, allowedCostumes: [], members: [], changeRequest: null, feedback: null, quoteHistory: [], events: [], memberEntry: null, paymentInstructions: null, paymentReady: false,
      progress: { status: 'delivered', deliveryVersion: 1, revisionRequests: [], deliveredAt: at, photos: [{ ...photo, id: 'drive-edited' }] },
      deliveryHistory: [{ version: 1, deliveredAt: at, photos: [{ ...photo, id: 'drive-edited' }] }],
    },
  };
}
const album = { publicId: 'feedback-album', title: 'Album lớp 12A', version: 4, status: 'closed', limit: 30, canSelect: false, canCommentDelivery: false, folders: [], latestDeliveryVersion: 1, deliveryVersions: [1], photos: [photo] };
async function main() {
  fs.mkdirSync(evidence, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [], actions = [];
  let record = fixture();
  try {
    for (const mobile of [false, true]) {
      record = fixture();
      for (const role of [6, 3]) {
        const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
        const user = { _id: role === 6 ? 'customer' : 'photographer', username: 'browser-fixture', name: role === 6 ? 'Khách kiểm thử' : 'Thợ kiểm thử', roles: [role], isActive: true };
        const token = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ id: user._id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.fixture';
        await context.addInitScript(({ token, user }) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); }, { token, user });
        await context.route('**/api/**', async route => {
          const url = new URL(route.request().url());
          let data = null;
          if (url.pathname.endsWith('/auth/me')) data = { user };
          else if (url.pathname.endsWith('/auth/refresh')) data = { token, user };
          else if (url.pathname.endsWith('/workflow/actions')) {
            const body = route.request().postDataJSON();
            actions.push({ role, mobile, ...body });
            if (role === 6) {
              assert.equal(body.action, 'revision.request'); assert.equal(body.note, note); assert.equal(body.deliveryVersion, 1); assert.equal(body.photoId, undefined);
              record.workflow.lifecycle = 'revision_requested';
              record.workflow.progress.revisionRequests.push({ _id: 'revision', note, deliveryVersion: 1, at });
            } else {
              assert.equal(body.action, 'progress.update'); assert.equal(body.status, 'editing');
              record.workflow.lifecycle = 'editing'; record.workflow.progress.status = 'editing';
            }
            record.workflow.version++; data = record;
          } else if (url.pathname.endsWith('/workflow')) data = record;
          else if (url.pathname.endsWith('/album')) data = album;
          else if (/\/photos\//.test(url.pathname)) {
            await route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jBbcAAAAASUVORK5CYII=', 'base64') }); return;
          } else if (url.pathname.endsWith('/album/photo')) assert.fail('Per-photo feedback must never be submitted');
          else if (/notifications/.test(url.pathname)) data = [];
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
        });
        const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
        const prefix = role === 6 ? '/account/bookings' : '/workflow-bookings';
        await page.goto('http://127.0.0.1:4001' + prefix + '/album-feedback-test/delivery?tab=delivery');
        const suffix = (role === 6 ? 'customer' : 'photographer') + (mobile ? '-mobile' : '-desktop');
        if (role === 6) {
          await expect(page.getByLabel('Nội dung phản hồi')).toBeVisible();
          await expect(page.getByRole('textbox')).toHaveCount(1);
          await page.getByRole('button', { name: 'Xem Lop-12A.jpg' }).click();
          await expect(page.getByLabel('Bạn muốn studio chỉnh gì?')).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Lưu góp ý' })).toHaveCount(0);
          await page.getByRole('button', { name: 'Quay lại album' }).click();
          await page.getByLabel('Nội dung phản hồi').fill(note);
          await page.screenshot({ path: path.join(evidence, suffix + '.png'), fullPage: true });
          await page.getByRole('button', { name: 'Gửi phản hồi', exact: true }).click();
          await expect(page.getByText('Studio đang xử lý phản hồi và chỉnh sửa ảnh.', { exact: false })).toBeVisible();
        } else {
          await expect(page.getByRole('region', { name: 'Phản hồi chung cho toàn album' })).toBeVisible();
          await expect(page.getByText(note, { exact: true })).toBeVisible();
          await expect(page.getByText('Ghi chú từng ảnh cũ')).toHaveCount(0);
          await page.screenshot({ path: path.join(evidence, suffix + '.png'), fullPage: true });
          await page.getByRole('button', { name: 'Chuyển sang hậu kỳ', exact: true }).click();
          await expect(page.getByText('Bản 2 · Bản nháp')).toBeVisible();
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, suffix + ' overflows');
        await context.close();
      }
    }
    assert.deepEqual(errors, []);
    assert.equal(actions.length, 4);
    fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify({ actions, errors, checked: ['customer desktop/mobile', 'photographer desktop/mobile', 'general feedback', 'return to editing', 'no individual feedback', 'no horizontal overflow'] }, null, 2));
    console.log('Passed: customer and photographer album feedback on desktop/mobile.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
