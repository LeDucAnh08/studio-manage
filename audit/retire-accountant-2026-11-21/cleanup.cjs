// User-authorized removal of the accountant seed and dependent seed aggregates.
// Dry-run is the default. Apply requires the exact fingerprint of a reviewed plan.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const req = require('node:module').createRequire(path.join(root, 'backend/package.json'));
const { MongoClient, ObjectId } = req('mongodb');
const { EJSON } = req('bson');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const digest = row => sha(EJSON.stringify(row, { relaxed: false }));
const id = (model, key) => sha(`studio-manage-graduation-demo:realistic:v1:${model}:${key}`).slice(0, 24);
const allowed = new Set(['users','categories','transactions','bookings','bookingworkflows','schedules','customers','students','rentalorders','feedbacks','bookingdeliveryphotos','bookingalbums','bookingalbumphotos','bookingalbumselections','emailoutboxes','sepayreceipts']);
const childCollections = new Set(['bookingdeliveryphotos','bookingalbums','bookingalbumphotos','bookingalbumselections','emailoutboxes','sepayreceipts']);
function refs(value, ids) {
  if (!value) return false;
  if (typeof value === 'string' || value._bsontype === 'ObjectId') return ids.has(String(value));
  if (Array.isArray(value)) return value.some(item => refs(item, ids));
  return typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date) && Object.values(value).some(item => refs(item, ids));
}
function collectIds(value, out) {
  if (!value) return;
  if (typeof value === 'string' && /^[a-f0-9]{24}$/.test(value)) out.add(value);
  else if (value._bsontype === 'ObjectId') out.add(String(value));
  else if (Array.isArray(value)) value.forEach(item => collectIds(item, out));
  else if (typeof value === 'object' && !(value instanceof Date)) Object.values(value).forEach(item => collectIds(item, out));
}
async function main() {
  const env = req('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env')));
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  assert.equal(env.NODE_ENV || 'development','development');
  const client = await MongoClient.connect(env.MONGO_URI);
  try {
    const db = client.db();
    assert.equal(db.databaseName,'studio_db');
    assert.equal((await db.admin().command({hello:1})).setName,'studio-rs0');
    const marker = await db.collection('projectmetadata').findOne({_id:'realistic:v1'});
    assert.equal(marker.status,'completed');
    const users = await db.collection('users').find({username:{$in:['ketoan.maianh','demo.accountant']}}).toArray();
    assert.ok(users.every(row => row.username==='ketoan.maianh' && String(row._id)===id('User','staff:accountant') && row.roles.length===1 && row.roles[0]===5),'A named account is not the identified accountant seed');
    const docs = new Map();
    for (const {name} of await db.listCollections().toArray()) {
      if (name==='projectmetadata' || name.startsWith('system.') || name.endsWith('.chunks')) continue;
      docs.set(name,await db.collection(name).find({}).toArray());
    }
    const proven = new Set();
    collectIds(marker.records,proven);
    // The rental refresh has an immutable local evidence snapshot, independent of realistic:v1.
    const rentalEvidence=EJSON.parse(fs.readFileSync(path.join(root,'.workflow-tools/rental-reset/pre-display-cleanup-2026-11-18T07-36-33-957Z.ejson'),'utf8'),{relaxed:false});
    const rentalSeeds=new Map(rentalEvidence.filter(row=>/^rental-reset-2026-11-18-4dd2a053-\d$/.test(row.creationKey || '')).map(row=>[String(row._id),row]));
    assert.equal(rentalSeeds.size,6,'Unexpected rental fixture evidence');
    for(const row of docs.get('rentalorders') || []) if(rentalSeeds.has(String(row._id))) {
      assert.equal(row.creationKey,rentalSeeds.get(String(row._id)).creationKey);
      proven.add(String(row._id));
    }
    for(const row of docs.get('transactions') || []) if(rentalSeeds.has(String(row.rentalOrder)) && row.description?.startsWith('[DỮ LIỆU MẪU] ')) proven.add(String(row._id));
    proven.add(id('User','staff:accountant'));
    for (const key of ['deposit','balance','rentalDeposit','rentalBalance','rentalRefund','refund','print','photographer','equipment','transport','maintenance','marketing','office','other']) proven.add(id('Category',`category:${key}`));
    const mango = (docs.get('users') || []).find(row=>row.username==='mango');
    const states = ['intake','quoting','awaiting_deposit','ready_to_confirm','confirmed','shooting','editing','delivered','revision_requested','accepted','completed','change_pending','cancelled','rejected'];
    if (mango) for (const state of states) {
      const mid = (model,key) => sha(`client-photo-states-v1:${mango._id}:${model}:${key}`).slice(0,24);
      for (const model of ['Booking','BookingWorkflow','Customer','Schedule','Feedback']) proven.add(mid(model,state));
      for (const kind of ['deposit','balance']) proven.add(mid('Transaction',`${state}:${kind}`));
      for (let n=0;n<25;n++) proven.add(mid('Student',`${state}:${n}`));
    }
    const selected = new Map([['users',new Set(users.map(row=>String(row._id)))]]);
    function add(name,value,dependent=false) {
      if (!value) return false;
      const valueId=String(value);
      assert.ok(allowed.has(name),`Unexpected dependent collection ${name}`);
      assert.ok(proven.has(valueId) || (dependent && childCollections.has(name)),`Unproven seed/dependency ${name}:${valueId}`);
      if (!selected.has(name)) selected.set(name,new Set());
      const set=selected.get(name), prior=set.size;
      set.add(valueId);
      return set.size!==prior;
    }
    for (let round=0;round<40;round++) {
      let changed=false;
      const ids=new Set([...selected.values()].flatMap(set=>[...set]));
      for (const [name,rows] of docs) for (const row of rows) {
        if (selected.get(name)?.has(String(row._id)) || !refs(row,ids)) continue;
        assert.notEqual(name,'users','Do not cascade into another user');
        changed=add(name,row._id,true)||changed;
      }
      for (const [name,rows] of docs) for (const row of rows) {
        if (!selected.get(name)?.has(String(row._id))) continue;
        const parents=name==='bookingworkflows' ? [['bookings',row.booking],['customers',row.customer],['schedules',row.resources?.schedule]]
          : name==='transactions' ? [['bookings',row.workflowBooking],['rentalorders',row.rentalOrder]]
          : name==='schedules' ? [['bookings',row.workflowBooking],['customers',row.customer]] : [];
        for (const [parent,value] of parents) if(value) changed=add(parent,value)||changed;
      }
      if (!changed) break;
      assert.ok(round<39,'Reference graph did not converge');
    }
    const plan=Object.fromEntries([...selected].filter(([,set])=>set.size).sort(([a],[b])=>a.localeCompare(b)).map(([name,set])=>[name,[...set].sort().map(value=>{
      const row=docs.get(name)?.find(row=>String(row._id)===value);
      assert.ok(row,`Missing selected record ${name}:${value}`);
      return {id:value,hash:digest(row)};
    })]));
    const fingerprint=sha(JSON.stringify(plan));
    const counts=Object.fromEntries(Object.entries(plan).map(([name,rows])=>[name,rows.length]));
    if (!process.argv.includes('--apply')) {
      fs.writeFileSync(path.join(__dirname,'cleanup-plan.json'),JSON.stringify({fingerprint,counts,plan},null,2));
      console.log(JSON.stringify({fingerprint,counts})); return;
    }
    assert.equal(process.argv[process.argv.indexOf('--expected')+1],fingerprint,'Plan changed since dry-run');
    const allIds=new Set([...selected.values()].flatMap(set=>[...set]));
    const backup={marker,collections:Object.fromEntries([...docs].map(([name,rows])=>[name,rows.filter(row=>selected.get(name)?.has(String(row._id)))]).filter(([,rows])=>rows.length))};
    const backupPath=path.join(root,'.workflow-tools','retire-accountant-2026-11-21-backup.ejson');
    fs.mkdirSync(path.dirname(backupPath),{recursive:true});
    assert.ok(!fs.existsSync(backupPath),'Keep the existing backup; do not overwrite it');
    fs.writeFileSync(backupPath,EJSON.stringify(backup,{relaxed:false}));
    function prune(value) {
      if (Array.isArray(value)) return value.filter(item=>!refs(item,allIds)).map(prune);
      if (value && typeof value==='object' && !value._bsontype && !(value instanceof Date) && !Buffer.isBuffer(value))
        return Object.fromEntries(Object.entries(value).filter(([,item])=>!(typeof item==='string' && allIds.has(item))).map(([key,item])=>[key,prune(item)]));
      return value;
    }
    const removed={}; const session=client.startSession();
    try {
      await session.withTransaction(async()=>{
        for (const [name,rows] of Object.entries(plan)) {
          const current=await db.collection(name).find({_id:{$in:rows.map(row=>new ObjectId(row.id))}},{session}).toArray();
          assert.equal(current.length,rows.length);
          for (const row of rows) assert.equal(digest(current.find(doc=>String(doc._id)===row.id)),row.hash,`Concurrent edit ${name}`);
          const deleted=await db.collection(name).deleteMany({_id:{$in:rows.map(row=>new ObjectId(row.id))}},{session});
          assert.equal(deleted.deletedCount,rows.length);
          removed[name]=deleted.deletedCount;
        }
        for (const [name,rows] of docs) {
          const retained=rows.filter(row=>!selected.get(name)?.has(String(row._id)));
          const current=await db.collection(name).find({_id:{$in:retained.map(row=>row._id)}},{session}).toArray();
          assert.equal(current.length,retained.length,`Unrelated removal ${name}`);
          for (const row of retained) assert.equal(digest(current.find(doc=>String(doc._id)===String(row._id))),digest(row),`Unrelated change ${name}`);
        }
        await db.collection('projectmetadata').updateOne({_id:'realistic:v1',status:'completed'},{$set:{records:prune(marker.records),retiredAccountantCleanup:{at:new Date(),fingerprint,counts:removed}}},{session});
      });
    } finally {await session.endSession();}
    assert.equal(await db.collection('users').countDocuments({roles:5}),0);
    const finalMarker=await db.collection('projectmetadata').findOne({_id:'realistic:v1'});
    assert.equal(finalMarker.status,'completed');
    for (const [name] of docs) assert.equal((await db.collection(name).find({}).toArray()).filter(row=>refs(row,allIds)).length,0,`Dangling reference ${name}`);
    fs.writeFileSync(path.join(__dirname,'cleanup-result.json'),JSON.stringify({fingerprint,removed,verified:true,at:new Date().toISOString()},null,2));
    console.log(JSON.stringify({removed,verified:true}));
  } finally {await client.close();}
}
main().catch(error=>{ console.error(error.message); process.exitCode=1; });
