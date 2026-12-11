// Read-only reference inventory for the three explicitly named seed accounts.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const usernames = ['sale.ngocan', 'sale.tuonglinh', 'ctv.khanhvy'];
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root, 'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const client = await req('mongodb').MongoClient.connect(env.MONGO_URI);
  try {
    const db = client.db();
    const users = await db.collection('users').find({ username: { $in: usernames } }).project({ username: 1, roles: 1 }).toArray();
    const ids = new Set(users.map(user => String(user._id)));
    const report = { users, references: [] };
    function visit(value, field, found) {
      if (!value) return;
      if (value._bsontype === 'ObjectId' || typeof value === 'string') {
        if (ids.has(String(value))) found.push(field);
      } else if (Array.isArray(value)) value.forEach(item => visit(item, `${field}[]`, found));
      else if (typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date))
        for (const [key, item] of Object.entries(value)) visit(item, field ? `${field}.${key}` : key, found);
    }
    for (const { name } of await db.listCollections().toArray()) {
      if (name.endsWith('.chunks') || name.startsWith('system.')) continue;
      for await (const doc of db.collection(name).find({}, { projection: { password: 0, passwordHash: 0 } })) {
        const fields = [];
        visit(doc, '', fields);
        if (fields.length) report.references.push({ collection: name, id: String(doc._id), fields: [...new Set(fields)] });
      }
    }
    fs.writeFileSync(path.join(__dirname, 'inventory.json'), JSON.stringify(report, null, 2));
    const counts = {};
    for (const row of report.references) counts[row.collection] = (counts[row.collection] || 0) + 1;
    console.log(JSON.stringify({ users: users.length, references: counts }));
  } finally { await client.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
