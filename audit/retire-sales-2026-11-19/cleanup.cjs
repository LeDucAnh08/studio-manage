// Explicitly authorized seed cleanup; dry-run by default, bounded to loopback studio_db.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const usernames = ['sale.ngocan', 'sale.tuonglinh', 'ctv.khanhvy'];
const allowed = new Set(['users', 'customers', 'students', 'schedules', 'transactions', 'feedbacks', 'bookings', 'bookingworkflows', 'bookingdeliveries', 'bookingalbums', 'bookingalbumversions', 'emailoutboxes', 'sepayreceipts', 'rentalorders', 'conceptorders']);
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  assert.equal(env.NODE_ENV || 'development', 'development');
  const client = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  try {
    const db = client.db();
    assert.equal(db.databaseName, 'studio_db');
    const users = await db.collection('users').find({ username: { $in: usernames } }).toArray();
    const userIds = users.map(user => String(user._id));
    assert.ok(users.every(user => user.roles.every(role => [2, 4].includes(role))), 'Do not delete an account with an active role');
    const customers = await db.collection('customers').find({ createdBy: { $in: users.map(user => user._id) } }).toArray();
    const seedClassIds = new Set(Array.from({ length: 20 }, (_, i) => crypto.createHash('sha256').update(`studio-manage-graduation-demo:realistic:v1:Customer:class-${String(i + 1).padStart(2, '0')}`).digest('hex').slice(0, 24)));
    assert.ok(customers.every(row => seedClassIds.has(String(row._id))), 'An affected class is not an identified seed class');
    const docs = new Map();
    for (const { name } of await db.listCollections().toArray()) {
      if (name.endsWith('.chunks') || name.startsWith('system.') || name === 'projectmetadata') continue;
      docs.set(name, await db.collection(name).find({}).toArray());
    }
    const selected = new Map([['users', new Set(userIds)], ['customers', new Set(customers.map(row => String(row._id)))]]);
    function references(value, ids) {
      if (!value) return false;
      if (typeof value === 'string' || value._bsontype === 'ObjectId') return ids.has(String(value));
      if (Array.isArray(value)) return value.some(item => references(item, ids));
      return typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date) && Object.values(value).some(item => references(item, ids));
    }
    function add(name, id) {
      if (!selected.has(name)) selected.set(name, new Set());
      const size = selected.get(name).size;
      selected.get(name).add(String(id));
      return selected.get(name).size > size;
    }
    for (let round = 0; round < 20; round++) {
      let changed = false;
      const ids = new Set([...selected.values()].flatMap(set => [...set]));
      for (const [name, rows] of docs) for (const row of rows) {
        if (selected.get(name)?.has(String(row._id)) || !references(row, ids)) continue;
        assert.ok(allowed.has(name) && name !== 'users', `Unexpected dependent collection: ${name}`);
        changed = add(name, row._id) || changed;
      }
      for (const name of ['bookingworkflows', 'schedules']) for (const row of docs.get(name) || []) {
        if (!selected.get(name)?.has(String(row._id))) continue;
        const booking = name === 'bookingworkflows' ? row.booking : row.workflowBooking;
        if (booking) changed = add('bookings', booking) || changed;
      }
      if (!changed) break;
      assert.ok(round < 19, 'Reference traversal did not converge');
    }
    const collections = Object.fromEntries([...selected].filter(([, ids]) => ids.size).map(([name, ids]) => [name, [...ids].sort()]));
    for (const row of docs.get('bookings') || []) if (selected.get('bookings')?.has(String(row._id)))
      assert.ok(row.clientRequestId?.startsWith('realistic-'), 'A dependent booking is not an identified seed booking');
    const allIds = new Set([...selected.values()].flatMap(set => [...set]));
    const metadata = (await db.collection('projectmetadata').find({}).toArray()).filter(row => references(row, allIds));
    assert.ok(metadata.every(row => row._id === 'realistic:v1'), 'Unexpected metadata dependency');
    const plan = { usernames: users.map(user => user.username).sort(), collections, metadata: metadata.map(row => row._id) };
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    const counts = Object.fromEntries(Object.entries(collections).map(([name, ids]) => [name, ids.length]));
    const bookingOwners = (docs.get('bookings') || []).filter(row => selected.get('bookings')?.has(String(row._id))).map(row => (docs.get('users') || []).find(user => String(user._id) === String(row.client))?.username || 'missing');
    const result = { fingerprint, counts, bookingOwners: [...new Set(bookingOwners)], plan };
    if (!process.argv.includes('--apply')) {
      fs.writeFileSync(path.join(__dirname, 'cleanup-plan.json'), JSON.stringify(result, null, 2));
      console.log(JSON.stringify({ fingerprint, counts, bookingOwners: result.bookingOwners }));
      return;
    }
    assert.equal(process.argv[process.argv.indexOf('--expected') + 1], fingerprint, 'Cleanup must match the reviewed dry-run');
    const session = client.startSession();
    const removed = {};
    try {
      await session.withTransaction(async () => {
        for (const [name, ids] of Object.entries(collections)) {
          const result = await db.collection(name).deleteMany({ _id: { $in: ids.map(id => new (req('mongodb').ObjectId)(id)) } }, { session });
          assert.equal(result.deletedCount, ids.length, `Concurrent change in ${name}`);
          removed[name] = result.deletedCount;
        }
        // Keep the completed marker so a future seed run cannot silently restore deleted fixtures.
        function prune(value) {
          if (Array.isArray(value)) return value.filter(item => !references(item, allIds)).map(prune);
          if (value && typeof value === 'object' && !value._bsontype && !(value instanceof Date) && !Buffer.isBuffer(value))
            return Object.fromEntries(Object.entries(value).filter(([, item]) => !(typeof item === 'string' && allIds.has(item))).map(([key, item]) => [key, prune(item)]));
          return value;
        }
        for (const row of metadata) await db.collection('projectmetadata').updateOne({ _id: row._id }, {
          $set: { records: prune(row.records), retiredSalesCleanup: { at: new Date(), counts: removed } },
        }, { session });
        for (const [name, rows] of docs) {
          const expected = rows.filter(row => !selected.get(name)?.has(String(row._id))).map(row => row._id);
          assert.equal(await db.collection(name).countDocuments({ _id: { $in: expected } }, { session }), expected.length, `Unrelated records changed in ${name}`);
        }
      });
    } finally { await session.endSession(); }
    fs.writeFileSync(path.join(__dirname, 'cleanup-result.json'), JSON.stringify({ fingerprint, removed, at: new Date().toISOString() }, null, 2));
    console.log(JSON.stringify({ removed }));
  } finally { await client.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
