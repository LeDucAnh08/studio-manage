const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const { MongoClient } = req('mongodb');
function references(value, ids) {
  if (!value) return false;
  if (typeof value === 'string' || value._bsontype === 'ObjectId') return ids.has(String(value));
  if (Array.isArray(value)) return value.some(item => references(item, ids));
  return typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date) && Object.values(value).some(item => references(item, ids));
}
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  assert.equal(env.NODE_ENV || 'development', 'development');
  const client = await MongoClient.connect(env.MONGO_URI);
  try {
    const db = client.db();
    const users = await db.collection('users').find({ $or: [{ roles: 5 }, { role: 5 }] }, { projection: { username: 1, roles: 1, role: 1 } }).toArray();
    const ids = new Set(users.map(row => String(row._id)));
    const linked = {};
    for (const { name } of await db.listCollections().toArray()) {
      if (name.startsWith('system.') || name.endsWith('.chunks')) continue;
      const rows = await db.collection(name).find({}).toArray();
      const affected = rows.filter(row => references(row, ids));
      linked[name] = { total: rows.length, directlyLinked: affected.length };
      if (['rentalorders','transactions','bookingworkflows'].includes(name)) linked[name].origins = affected.map(row=>({id:String(row._id),creationKey:row.creationKey,requestKey:row.clientRequestId,description:row.description,booking:String(row.booking||''),workflowBooking:String(row.workflowBooking||'')}));
      if (name === 'projectmetadata') linked[name].markers = rows.map(row => ({ id: row._id, status: row.status, recordKeys: Object.keys(row.records || {}),serviceKeys:Object.keys(row.records?.services||{}),rentals:row.records?.services?.rentals }));
    }
    const result = { users, collections: linked };
    fs.writeFileSync(path.join(__dirname, 'inspection.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await client.close(); }
}
main().catch(error => { console.error(error.name); process.exitCode = 1; });
