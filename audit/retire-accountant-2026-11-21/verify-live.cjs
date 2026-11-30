// Read-only verification against the user's existing local app and database.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const r = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const env = r('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
const { MongoClient } = r('mongodb');
const jwt = r('jsonwebtoken');
(async () => {
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const mongo = await MongoClient.connect(env.MONGO_URI);
  try {
    const db = mongo.db();
    assert.equal(db.databaseName, 'studio_db');
    assert.equal(await db.collection('users').countDocuments({ $or: [{ roles: 5 }, { role: 5 }] }), 0);
    assert.equal(await db.collection('users').countDocuments({ username: { $in: ['ketoan.maianh', 'demo.accountant'] } }), 0);
    const marker = await db.collection('projectmetadata').findOne({ _id: 'realistic:v1' });
    assert.equal(marker.status, 'completed');
    const admin = await db.collection('users').findOne({ roles: { $in: [0, 1] }, isActive: true });
    const photographer = await db.collection('users').findOne({ roles: 3, isActive: true });
    const request = async (id, endpoint, expected) => {
      const token = jwt.sign({ id: String(id) }, env.JWT_SECRET, { expiresIn: '2m' });
      const response = await fetch(`http://127.0.0.1:5002/api/${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
      });
      assert.equal(response.status, expected, endpoint);
      return { endpoint, status: response.status };
    };
    const checks = [];
    for (const actor of [{ id: admin._id, status: 200 }, { id: photographer._id, status: 403 }, { id: 'db8147f8e2b08754e8977d0f', status: 401 }]) {
      for (const endpoint of ['reports/finance', 'transactions']) checks.push(await request(actor.id, endpoint, actor.status));
    }
    const output = { database: db.databaseName, accountantAccounts: 0, seedStatus: marker.status, checks, verified: true };
    fs.writeFileSync(path.join(__dirname, 'live-verification.json'), JSON.stringify(output, null, 2));
    console.log(JSON.stringify(output));
  } finally { await mongo.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
