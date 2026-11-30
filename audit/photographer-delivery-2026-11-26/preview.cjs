// Local in-memory fixture for reviewing the actual React routes. No external services.
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const id = '000000000000000000f1d371';
const user = { _id: 'photo-qa', username: 'photo.qa', name: 'Thợ ảnh kiểm thử', roles: [3], isActive: true };
const token = 'fixture.' + Buffer.from(JSON.stringify({ exp: 2208988800 })).toString('base64url') + '.fixture';
const time = '2026-11-26T07:20:00Z';
const startAt = '2025-11-19T01:00:00Z';
const endAt = '2025-11-19T05:00:00Z';
const booking = {
  _id: id, status: 'approved', packageName: 'Kỉ yếu trọn gói', className: '12A1', school: 'fqwef',
  members: 30, startAt, endAt, location: 'Sân trường',
};
const makePhotos = (version) => [418, 422, 426].map((number, index) => ({
  id: `photo-${version}-${index}`, name: `DSC_0${number}.jpg`, source: 'drive',
  driveId: `sample-photo-${index}`, sourceVersion: 'demo', folderId: 'folder-preview',
  width: 1200, height: 800, deliveryVersion: version, available: true, selected: false, note: '',
}));
const workflow = {
  bookingId: id, version: 7, lifecycle: 'editing', orderStage: 'editing', quote: null, payments: null,
  resources: null, allowedCostumes: [], members: [],
  assignedPhotographer: { _id: user._id, name: user.name },
  progress: { status: 'editing', deliveryVersion: 0, revisionRequests: [] },
  changeRequest: null, feedback: null, quoteHistory: [], deliveryHistory: [],
  paymentInstructions: null, paymentReady: false, events: [], memberEntry: null,
};
let album = null;
let latestJob = null;
let polls = 0;
const base = '/api/bookings/' + id;
function json(res, data, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ success: status < 400, data, pagination: { total: 1, page: 1, limit: 20 } }));
}
async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
}
const api = http.createServer(async (req, res) => {
  const route = new URL(req.url, 'http://127.0.0.1').pathname;
  if (['/api/auth/login', '/api/auth/refresh', '/api/auth/me'].includes(route)) return json(res, { user, token });
  if (route === '/api/workflows/photographer-orders') return json(res, [{
    _id: id, service: 'yearbook', title: booking.className, packageName: booking.packageName,
    stage: workflow.orderStage, shootDate: startAt, updatedAt: time, role: 'lead',
  }]);
  if (route === base + '/workflow') {
    if (workflow.lifecycle === 'delivered') {
      workflow.lifecycle = 'revision_requested';
      workflow.orderStage = 'editing';
      workflow.version++;
      workflow.progress.revisionRequests = [{
        _id: 'revision', note: 'Nhờ ekip làm sáng ảnh tập thể ở sân trường.',
        at: '2026-11-26T08:05:00Z', deliveryVersion: workflow.progress.deliveryVersion,
      }];
    }
    return json(res, { booking, workflow });
  }
  if (route === base + '/workflow/actions') {
    const data = await body(req);
    if (data.expectedVersion !== workflow.version) return json(res, null, 409);
    workflow.version++;
    if (data.status === 'delivered') {
      if (data.albumVersion !== album.version) return json(res, null, 409);
      const version = workflow.progress.deliveryVersion + 1;
      const edited = album.photos.filter((photo) => photo.deliveryVersion === -1).map((photo) => ({
        ...photo, deliveryVersion: version,
      }));
      const photos = edited.map((photo) => ({ ...photo, id: 'drive-' + photo.id }));
      workflow.lifecycle = 'delivered';
      workflow.orderStage = 'delivered';
      Object.assign(workflow.progress, { status: 'delivered', deliveryVersion: version, photos, deliveredAt: time });
      workflow.deliveryHistory.push({ version, photos, deliveredAt: time });
      Object.assign(album, { version: album.version + 1, workflowVersion: workflow.version, latestDeliveryVersion: version,
        deliveryVersions: [...album.deliveryVersions, version], photos: [...album.photos.filter((photo) => photo.deliveryVersion !== -1), ...edited] });
    } else {
      workflow.lifecycle = 'editing';
      workflow.orderStage = 'editing';
      workflow.progress.status = 'editing';
    }
    return json(res, { booking, workflow });
  }
  if (route === '/api/background-jobs/operations/latest') return json(res, latestJob);
  if (route === '/api/background-jobs/operations/preview-sync') {
    if (++polls === 2) latestJob.status = 'succeeded';
    return json(res, latestJob);
  }
  if (route === base + '/album') return json(res, album);
  if (route.startsWith(base + '/album/photos/')) {
    const index = Number(route.at(-1));
    if (![0, 1, 2].includes(index)) return json(res, null, 404);
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    return res.end(fs.readFileSync(path.join(__dirname, `fixture-photo-${index}.jpg`)));
  }
  if (route === base + '/album/export/names') return json(res, { text: makePhotos(0).map((photo) => photo.name).join('\n') });
  if (route.startsWith(base + '/album/') && req.method === 'POST') {
    const operation = route.slice((base + '/album/').length);
    const data = await body(req);
    if (operation === 'configure') {
      album = {
        version: 1, title: data.title, limit: data.limit, status: 'draft', publicId: 'preview-album',
        coverId: 'sample-photo-0', folders: [{ id: 'folder-preview', name: 'Ảnh chọn', url: data.folders[0] }],
        photos: makePhotos(0), latestDeliveryVersion: 0, deliveryVersions: [], workflowVersion: workflow.version,
      };
      latestJob = { id: 'preview-sync', orderId: id, service: 'yearbook', status: 'pending', message: '' };
      return json(res, { backgroundOperation: latestJob }, 202);
    }
    if (!album || data.expectedVersion !== album.version) return json(res, null, 409);
    album.version++;
    if (operation === 'publish') album.status = 'open';
    if (operation === 'share') {
      album.shared = true;
      const response = { ...album, token: 'preview-link-token' };
      album.status = 'closed';
      album.finalizedAt = '2026-11-23T09:20:00Z';
      album.photos = album.photos.map((photo, index) => ({
        ...photo, selected: true, note: index ? '' : 'Giữ màu áo tự nhiên.',
      }));
      return json(res, response);
    }
    if (operation === 'delivery-sync') album.photos = [...album.photos.filter((photo) => photo.deliveryVersion !== -1), ...makePhotos(-1)];
    return json(res, album);
  }
  return json(res, []);
});
async function main() {
  await new Promise((resolve) => api.listen(5096, '127.0.0.1', resolve));
  const vite = await import('vite');
  process.env.VITE_API_URL = '/api';
  process.env.VITE_CLIENT_PORTAL_ENABLED = 'true';
  const root = path.resolve(__dirname, '../../frontend');
  process.chdir(root);
  const server = await vite.createServer({
    root, configFile: path.join(root, 'vite.config.ts'),
    server: { host: '127.0.0.1', port: 4182, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5096' } },
  });
  await server.listen();
  console.log('Photographer QA preview is ready at http://127.0.0.1:4182');
}
main().catch((error) => { console.error(error); process.exit(1); });
