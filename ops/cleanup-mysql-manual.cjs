// Explicit removal of the manual-test seed on the selected MySQL instance.
// Audit is read-only; backups contain private data and stay outside Git.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {createRequire} = require('node:module');
const root = path.resolve(__dirname,'..');
const requireBackend = createRequire(path.join(root,'backend/package.json'));
const env = requireBackend('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env'),'utf8'));
assert.equal(env.DB_ENGINE,'mysql');
assert.equal(env.EMAIL_ENABLED,'false');
Object.assign(process.env,env,{TS_NODE_PROJECT:path.join(root,'backend/tsconfig.json')});
requireBackend('ts-node/register/transpile-only');
const db = require('../backend/src/mysql/database');
const {privateDirectory} = require('../backend/src/mysql/sourceSnapshot');
const SEED = 'manual-test:mysql:v1';
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const cleanupRoot = path.join(root,'.workflow-tools/mysql-mt-cleanup');
let directory = path.join(cleanupRoot,stamp);
function save(name,value) {
  privateDirectory(directory);
  fs.writeFileSync(path.join(directory,name),JSON.stringify(value,null,2)+'\n',{mode:0o600});
}
async function snapshot(unit,identity) {
  const tables = await unit.rows('SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema=DATABASE() AND TABLE_TYPE=\'BASE TABLE\' ORDER BY TABLE_NAME');
  const columns = await unit.rows('SELECT TABLE_NAME AS table_name,COLUMN_NAME AS name,COLUMN_KEY AS column_key,EXTRA AS extra,DATA_TYPE AS data_type FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION');
  const foreignKeys = await unit.rows('SELECT TABLE_NAME AS child,COLUMN_NAME AS column_name,REFERENCED_TABLE_NAME AS parent,REFERENCED_COLUMN_NAME AS parent_column,CONSTRAINT_NAME AS constraint_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION');
  const data = {},schema = {};
  for (const {name} of tables) {
    data[name] = await unit.rows('SELECT * FROM '+db.identifier(name));
    schema[name] = (await unit.rows('SHOW CREATE TABLE '+db.identifier(name)))[0]['Create Table'];
  }
  return {capturedAt:new Date().toISOString(),identity:identity || db.sqlIdentity(),columns,foreignKeys,schema,data};
}
async function dataSnapshot(unit,base) {
  const data={};
  for(const table of Object.keys(base.data))data[table]=await unit.rows('SELECT * FROM '+db.identifier(table));
  return {...base,capturedAt:new Date().toISOString(),data};
}
function taggedRows(snap) {
  const tagged = {};
  for (const [table,rows] of Object.entries(snap.data)) {
    const matches = rows.map(row=>({
      id:row.id || row.order_id || row.marker_key || '',
      columns:Object.entries(row).filter(([,value])=>/\[MT(?:[-;\]\s])|manual\.v1\.|manual-test:mysql:v1/i.test(typeof value==='string'?value:value && typeof value==='object'?JSON.stringify(value):'')).map(([key])=>key),
    })).filter(row=>row.columns.length);
    if(matches.length) tagged[table] = matches;
  }
  return tagged;
}
const copy = value => JSON.parse(JSON.stringify(value));
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function primaryKeys(snap,table) {
  const keys = snap.columns.filter(c=>c.table_name===table && c.column_key==='PRI').map(c=>c.name).sort();
  assert(keys.length,'Primary key required: '+table);
  return keys;
}
function rowKey(snap,table,row) {return JSON.stringify(primaryKeys(snap,table).map(key=>String(row[key])));}
function constraints(snap) {
  const groups = new Map();
  for (const fk of snap.foreignKeys) {
    const key = fk.child+':'+fk.constraint_name;
    if (!groups.has(key)) groups.set(key,{child:fk.child,parent:fk.parent,columns:[]});
    groups.get(key).columns.push([fk.column_name,fk.parent_column]);
  }
  return [...groups.values()];
}
function refers(fk,child,parent) {
  return fk.columns.every(([column,target])=>child[column]!==null && child[column]!==undefined && String(child[column])===String(parent[target]));
}
function buildPlan(input) {
  const snap = copy(input),selected={},updates=[];
  const marker = suffix => db.readJson(snap.data.seed_markers.find(row=>row.marker_key===SEED+':'+suffix)?.payload,{});
  assert(!snap.data.seed_markers.some(row=>row.marker_key===SEED+':removed'),'Manual-test seed was already removed');
  function has(table,row) {return selected[table]?.has(rowKey(snap,table,row)) || false;}
  function add(table,predicate) {
    if(!selected[table])selected[table]=new Set();
    let count=0;
    for(const row of snap.data[table] || [])if(predicate(row) && !has(table,row)) {
      selected[table].add(rowKey(snap,table,row));count++;
    }
    return count;
  }
  function update(table,row,values,reason) {
    assert(row,'Missing original row: '+table);
    const before=copy(row);Object.assign(row,values);
    updates.push({table,key:rowKey(snap,table,row),before,values,reason});
  }
  const accountIds = new Set(Object.values(marker('accounts')).map(account=>String(account.id)));
  assert.equal(accountIds.size,8,'Expected exact manual-test account marker');
  add('users',row=>accountIds.has(String(row.id)));
  for(const row of snap.data.users.filter(row=>has('users',row)))assert.match(row.username,/^manual\.v1\./);
  add('orders',row=>String(row.creation_key||'').startsWith(SEED+':') || accountIds.has(String(row.client_id)));
  // Retain an unrelated expired/unpaid order; remove only its reference to a test
  // photographer. Active or paid non-test orders are blockers, never auto-deleted.
  add('order_crew',row=>{
    if(!accountIds.has(String(row.user_id)))return false;
    const order=snap.data.orders.find(order=>String(order.id)===String(row.order_id));
    if(has('orders',order))return true;
    const concept=snap.data.concept_orders.find(order=>String(order.order_id)===String(row.order_id));
    return concept && ['expired','cancelled'].includes(concept.status)
      && !snap.data.payments.some(payment=>String(payment.order_id)===String(row.order_id))
      && !snap.data.schedules.some(schedule=>String(schedule.order_id)===String(row.order_id));
  });
  add('costumes',row=>/^\[MT\]/.test(row.name));
  const wardrobeIds = new Set([...marker('wardrobe').map(row=>String(row.id)),String(marker('overdue-wardrobe').id)]);
  for(const row of snap.data.costumes.filter(row=>has('costumes',row)))assert(wardrobeIds.has(String(row.id)),'Unknown MT costume requires inspection');
  add('classYearbook',row=>/^\[MT-/.test(row.class_name));
  add('photographer_profiles',row=>accountIds.has(String(row.photographer_id)));
  for(const row of snap.data.photographer_profiles.filter(row=>has('photographer_profiles',row)))
    update('photographer_profiles',row,{published_content_id:null,published:false},'Break owned profile/content cycle before deletion');
  for(const entry of marker('existing-portfolio-images').added || []) {
    const profile=snap.data.photographer_profiles.find(row=>String(row.id)===String(entry.profileId));
    const previous=snap.data.photographer_profile_contents.find(row=>String(row.id)===String(entry.previousContentId));
    assert.equal(String(profile.published_content_id),String(entry.contentId),'Public portfolio changed since manual seed');
    assert(previous && String(previous.profile_id)===String(profile.id));
    assert.equal(profile.revision,profile.published_revision,'A newer owner draft needs preservation');
    update('photographer_profiles',profile,{published_content_id:String(previous.id),published_revision:previous.revision,revision:previous.revision},'Restore exact pre-seed public revision');
    add('photographer_profile_contents',row=>String(row.id)===String(entry.contentId));
  }
  for(const entry of marker('existing-completed-concept-album').filled || []) {
    const album=snap.data.albums.find(row=>row.public_id===entry.publicId && String(row.order_id)===String(entry.id));
    assert(album && /^\[MT-/.test(album.title),'Seed album provenance mismatch');
    add('albums',row=>row===album);
    add('deliveries',row=>String(row.order_id)===String(entry.id) && accountIds.has(String(row.delivered_by)));
  }
  add('uploaded_delivery_files',row=>String(row.upload_key||'').startsWith(SEED+':'));
  add('order_events',row=>/^manual_seed/.test(row.action));
  add('payments',row=>accountIds.has(String(row.recorded_by)) && /^MT\d+(DEPOSIT|BALANCE|REFUND)$/.test(row.reference || ''));
  for(const entry of marker('existing-roster').filledOrders || []) {
    add('studentYearbook',row=>String(row.order_id)===String(entry.id) && row.notes==='[MT] Số đo minh họa để kiểm thử.');
    const order=snap.data.yearbook_orders.find(row=>String(row.order_id)===String(entry.id));
    const history=db.readJson(order.member_roster_history,[]);
    update('yearbook_orders',order,{member_roster_history:history.filter(item=>!accountIds.has(String(item.changedBy)))},'Remove seed-only roster history from retained order');
  }
  const {readSnapshot}=require('../backend/src/mysql/sourceSnapshot');
  const sourceFile=path.join(root,'.workflow-tools/mysql-refactor/snapshot-2fb2c448f6909b63.json');
  const imported=snap.data.seed_markers.find(row=>row.marker_key.startsWith('codex:mysql:import:'));
  const {snapshot:source}=readSnapshot(sourceFile,db.readJson(imported.payload,{}).snapshotSha256);
  for(const id of marker('existing-roster').measurementRows || []) {
    const row=snap.data.studentYearbook.find(row=>String(row.id)===String(id));
    assert(row.notes?.endsWith(' [MT] Bổ sung số đo seed.'),'Seed measurement note changed');
    const alias=snap.data.legacy_id_map.find(m=>m.target_table==='studentYearbook' && String(m.target_id)===String(id) && m.source_collection==='bookingworkflows' && m.source_path.startsWith('members:'));
    const workflow=source.collections.bookingworkflows.find(w=>String(w._id)===alias.source_id);
    const original=workflow.members.find(member=>String(member._id)===alias.source_path.slice('members:'.length));
    assert(original,'Original member missing from verified import snapshot');
    const changedAt=+new Date(row.updated_at),seedAt=+new Date(snap.data.seed_markers.find(m=>m.marker_key===SEED+':existing-roster').completed_at);
    assert(changedAt<=seedAt,'Member was edited after seed; do not overwrite those changes');
    update('studentYearbook',row,{
      height_cm:original.height ?? null,weight_kg:original.weight ?? null,
      pants_size:original.pantsSize ?? null,shirt_size:original.shirtSize ?? null,
      notes:original.notes ?? null,
    },'Restore only seed-modified measurement fields from verified original snapshot');
  }
  const owned={
    orders:new Set(['albums','background_operations','command_receipts','concept_orders','costume_reservations','deliveries','email_outbox','feedback','finance_transactions','order_changes','order_crew','order_events','payment_requests','payments','quotes','rental_orders','revision_requests','schedules','sepay_receipts','uploaded_delivery_files','yearbook_orders']),
    yearbook_orders:new Set(['studentYearbook']),concept_orders:new Set(['concept_participants']),
    rental_orders:new Set(['rental_requested_items','rental_returns','rental_settlements']),
    classYearbook:new Set(['studentYearbook','schedules']),costumes:new Set(['costume_inventory']),
    photographer_profiles:new Set(['photographer_profile_contents','photographer_concepts']),
    photographer_profile_contents:new Set(['photographer_portfolio_images']),
    albums:new Set(['album_photos','album_folders','album_selection_rounds']),
    album_selection_rounds:new Set(['album_selections']),
    deliveries:new Set(['delivery_items']),quotes:new Set(['quote_lines']),
    rental_settlements:new Set(['rental_settlement_charges']),
    revision_requests:new Set(['revision_items']),schedules:new Set(['schedule_costumes','schedule_crew']),
    payments:new Set(['finance_transactions']),users:new Set(['photographer_unavailability','email_outbox']),
  };
  const fks=constraints(snap);
  for(let changed=1;changed;) {
    changed=0;
    for(const fk of fks)if(owned[fk.parent]?.has(fk.child)) {
      const parents=snap.data[fk.parent].filter(row=>has(fk.parent,row));
      changed+=add(fk.child,row=>parents.some(parent=>refers(fk,row,parent)));
    }
  }
  for(const category of snap.data.finance_categories.filter(row=>accountIds.has(String(row.created_by)))) {
    const referenced=snap.data.finance_transactions.filter(row=>String(row.category_id)===String(category.id));
    if(referenced.every(row=>has('finance_transactions',row)))add('finance_categories',row=>row===category);
    else update('finance_categories',category,{created_by:null},'Preserve category reused by retained business records');
  }
  add('legacy_id_map',row=>{
    const target=snap.data[row.target_table]?.find(target=>primaryKeys(snap,row.target_table).length===1 && String(target[primaryKeys(snap,row.target_table)[0]])===String(row.target_id));
    return target && has(row.target_table,target);
  });
  const blockers=[];
  for(const fk of fks) {
    const parents=snap.data[fk.parent].filter(row=>has(fk.parent,row));
    for(const child of snap.data[fk.child].filter(row=>!has(fk.child,row)))if(parents.some(parent=>refers(fk,child,parent)))
      blockers.push({table:fk.child,key:rowKey(snap,fk.child,child),parent:fk.parent,columns:fk.columns});
  }
  const remaining=copy(snap);
  for(const [table,rows] of Object.entries(remaining.data))remaining.data[table]=rows.filter(row=>!has(table,row));
  const residual=taggedRows(remaining);delete residual.seed_markers;
  const pending=new Set(Object.entries(selected).filter(([,keys])=>keys.size).map(([table])=>table)),deleteOrder=[];
  while(pending.size) {
    const table=[...pending].find(parent=>!fks.some(fk=>fk.parent===parent && pending.has(fk.child) && snap.data[fk.child].some(child=>has(fk.child,child) && snap.data[parent].some(row=>has(parent,row) && refers(fk,child,row)))));
    if(!table)break;
    deleteOrder.push(table);pending.delete(table);
  }
  const targets=Object.fromEntries(Object.entries(selected).filter(([,keys])=>keys.size).map(([table,keys])=>[table,[...keys].sort()]));
  return {targetFingerprint:snap.identity.fingerprint,targets,updates,deleteOrder,cycles:[...pending],blockers,residualTagged:residual,counts:Object.fromEntries(Object.entries(targets).map(([table,keys])=>[table,keys.length])),expected:remaining.data,hash:digest({targets,updates:updates.map(({before,...update})=>update),blockers})};
}
function selectDirectory(value) {
  const resolved=path.resolve(value || '');
  assert(resolved.startsWith(cleanupRoot+path.sep),'Cleanup files must stay under the private cleanup root');
  assert(fs.existsSync(path.join(resolved,'snapshot.json')),'Audit snapshot required');
  directory=resolved;
  return JSON.parse(fs.readFileSync(path.join(directory,'snapshot.json'),'utf8'));
}
function assertPlan(plan) {
  assert.deepEqual(plan.blockers,[],'Non-test records reference a removal target');
  assert.deepEqual(plan.cycles,[],'Unresolved foreign-key cycle');
  assert.deepEqual(plan.residualTagged,{},'Tagged business data still needs inspection');
  assert(plan.counts.orders>0 && plan.counts.users===8 && plan.counts.costumes===3,'Unexpected seed roots');
}
function sqlValue(value,column) {
  if(value===null || value===undefined)return null;
  if(column?.data_type==='json' || (typeof value==='object' && !(value instanceof Date)))return JSON.stringify(value);
  if(['datetime','timestamp'].includes(column?.data_type))return new Date(value);
  return value;
}
function stable(value) {
  if(value && typeof value==='object' && !Array.isArray(value))
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return Array.isArray(value)?value.map(stable):value;
}
function normalizedRow(snap,table,row) {
  return Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>{
    const column=snap.columns.find(c=>c.table_name===table && c.name===key);
    if(value!==null && value!==undefined) {
      if(column?.data_type==='json')value=stable(db.readJson(value,null));
      else if(['datetime','timestamp'].includes(column?.data_type))value=new Date(value).toISOString();
      else if(column?.data_type==='decimal')value=String(value).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
      else if(['tinyint','smallint','int','bigint'].includes(column?.data_type))value=String(typeof value==='boolean'?Number(value):value);
    }
    return [key,value];
  }));
}
async function assertForeignKeys(unit,snap) {
  for(const fk of constraints(snap)) {
    const join=fk.columns.map(([column,parent])=>'c.'+db.identifier(column)+'=p.'+db.identifier(parent)).join(' AND ');
    const present=fk.columns.map(([column])=>'c.'+db.identifier(column)+' IS NOT NULL').join(' AND ');
    const row=await unit.one('SELECT COUNT(*) AS count FROM '+db.identifier(fk.child)+' c LEFT JOIN '+db.identifier(fk.parent)+' p ON '+join+' WHERE '+present+' AND p.'+db.identifier(fk.columns[0][1])+' IS NULL');
    assert.equal(Number(row.count),0,'Orphan foreign key: '+fk.child+' -> '+fk.parent);
  }
}
function verifyRetained(before,plan,after) {
  for(const [table,expected] of Object.entries(plan.expected)) {
    if(table==='seed_markers' || table==='resource_locks')continue;
    const expectedRows=new Map(expected.map(row=>[rowKey(after,table,row),row]));
    assert.equal(after.data[table].length,expected.length,'Unexpected row count: '+table);
    for(const row of after.data[table]) {
      const original=expectedRows.get(rowKey(after,table,row));
      assert(original,'Unexpected retained row: '+table);
      assert.deepEqual(normalizedRow(after,table,row),normalizedRow(after,table,original),'Retained record changed unexpectedly: '+table+':'+rowKey(after,table,row));
    }
  }
  const priorMarkers=before.data.seed_markers.filter(row=>!row.marker_key.startsWith(SEED+':'));
  for(const row of priorMarkers)assert.deepEqual(after.data.seed_markers.find(saved=>saved.marker_key===row.marker_key),row,'Non-MT seed/import receipt changed');
  const residual=taggedRows(after);delete residual.seed_markers;
  assert.deepEqual(residual,{},'MT business rows remain');
  assert(after.data.seed_markers.some(row=>row.marker_key===SEED+':removed'),'Removal tombstone missing');
}
async function executePlan(unit,snap,plan) {
  assertPlan(plan);
  const deleted={};
  for(const update of plan.updates) {
    const keys=primaryKeys(snap,update.table),ids=JSON.parse(update.key),fields=Object.keys(update.values);
    const values=fields.map(key=>sqlValue(update.values[key],snap.columns.find(c=>c.table_name===update.table && c.name===key)));
    assert.equal(await unit.execute('UPDATE '+db.identifier(update.table)+' SET '+fields.map(key=>db.identifier(key)+'=?').join(',')+' WHERE '+keys.map(key=>db.identifier(key)+'=?').join(' AND '),[...values,...ids]),1,'Restoration row changed');
  }
  for(const table of plan.deleteOrder) {
    const keys=primaryKeys(snap,table),targets=plan.targets[table];let count=0;
    for(let i=0;i<targets.length;i+=50) {
      const rows=targets.slice(i,i+50).map(key=>JSON.parse(key));
      count+=await unit.execute('DELETE FROM '+db.identifier(table)+' WHERE '+rows.map(()=> '('+keys.map(key=>db.identifier(key)+'=?').join(' AND ')+')').join(' OR '),rows.flat());
    }
    assert.equal(count,targets.length,'Delete count differs: '+table);deleted[table]=count;
  }
  const removedAt=new Date(),receipt={status:'removed',removedAt:removedAt.toISOString(),backupDirectory:path.relative(root,directory),planHash:plan.hash};
  for(const marker of snap.data.seed_markers.filter(row=>row.marker_key.startsWith(SEED+':')))
    await unit.execute('UPDATE seed_markers SET payload=? WHERE marker_key=?',[JSON.stringify({...receipt,originalPayloadSha256:digest(marker.payload)}),marker.marker_key]);
  await unit.execute('INSERT INTO seed_markers(marker_key,payload,completed_at) VALUES (?,?,?)',[SEED+':removed',JSON.stringify({...receipt,deleted}),removedAt]);
  return deleted;
}
async function rehearse(snap,plan) {
  assertPlan(plan);
  const state=JSON.parse(fs.readFileSync(path.join(root,'.workflow-tools/mysql-local/instance.json'),'utf8'));
  assert.equal(state.kind,'studio-project-mysql-local');assert.equal(state.root,root);
  const database='studio_mysql_test_'+crypto.randomBytes(8).toString('hex');
  const ca=fs.readFileSync(path.join(root,'.workflow-tools/mysql-local/data/ca.pem'),'utf8');
  const connection=await requireBackend('mysql2/promise').createConnection({host:'127.0.0.1',port:state.port,user:'root',password:state.rootPassword,ssl:{ca,rejectUnauthorized:true},timezone:'Z',dateStrings:['DATE'],supportBigNumbers:true,bigNumberStrings:true});
  try {
    assert.match(database,/^studio_mysql_test_[a-f0-9]{16}$/);
    await connection.query('CREATE DATABASE '+db.identifier(database)+' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');
    await connection.changeUser({database});await connection.query("SET SESSION time_zone='+00:00'");
    // FK checks are disabled only while LOADING this disposable local clone.
    // They remain enabled for the cleanup rehearsal and on the selected runtime.
    await connection.query('SET FOREIGN_KEY_CHECKS=0');
    for(const sql of Object.values(snap.schema))await connection.query(sql);
    const unit=new db.SqlUnit(connection);
    const canonical=Object.fromEntries(Object.keys(snap.data).map(table=>[table.toLowerCase(),table]));
    const columns=(await unit.rows('SELECT TABLE_NAME AS table_name,COLUMN_NAME AS name,DATA_TYPE AS data_type,EXTRA AS extra FROM information_schema.columns WHERE table_schema=DATABASE()')).map(column=>({...column,table_name:canonical[column.table_name.toLowerCase()]}));
    for(const [table,rows] of Object.entries(snap.data)) {
      const fields=columns.filter(c=>c.table_name===table && !/(?:VIRTUAL|STORED) GENERATED/.test(c.extra)).map(c=>c.name);
      for(let i=0;i<rows.length;i+=50) {
        const batch=rows.slice(i,i+50);
        await connection.query('INSERT INTO '+db.identifier(table)+' ('+fields.map(db.identifier).join(',')+') VALUES '+batch.map(()=> '('+fields.map(()=>'?').join(',')+')').join(','),batch.flatMap(row=>fields.map(key=>sqlValue(row[key],columns.find(c=>c.table_name===table && c.name===key)))));
      }
    }
    await connection.query('SET FOREIGN_KEY_CHECKS=1');
    await assertForeignKeys(unit,snap);
    await connection.beginTransaction();
    const deleted=await executePlan(unit,{...snap,columns:columns.map(column=>({...column,column_key:snap.columns.find(c=>c.table_name===column.table_name && c.name===column.name)?.column_key}))},plan);
    const after=copy(await snapshot(unit,snap.identity));
    after.data=Object.fromEntries(Object.entries(after.data).map(([table,rows])=>[canonical[table.toLowerCase()],rows]));
    after.columns=after.columns.map(column=>({...column,table_name:canonical[column.table_name.toLowerCase()]}));
    after.foreignKeys=after.foreignKeys.map(fk=>({...fk,child:canonical[fk.child.toLowerCase()],parent:canonical[fk.parent.toLowerCase()]}));
    await assertForeignKeys(unit,after);verifyRetained(snap,plan,after);
    // The retained expired order can still be rendered after its MT assignment is removed.
    const {loadConceptOrder,conceptOrderDto}=require('../backend/src/mysql/conceptOrderStore');
    for(const order of after.data.concept_orders.filter(row=>['expired','cancelled'].includes(row.status))) {
      const parent=after.data.orders.find(row=>String(row.id)===String(order.order_id));
      const owner=after.data.users.find(row=>String(row.id)===String(parent.client_id));
      const actor={sqlId:String(owner.id),_id:await unit.external('users',owner.id,'users'),roles:[owner.role_id],isActive:!!owner.is_active,username:owner.username};
      const dto=await conceptOrderDto(unit,await loadConceptOrder(unit,String(order.order_id),actor),actor);
      assert.equal(dto.status,order.status);
    }
    await connection.rollback();
    save('rehearsal.json',{passed:true,checkedAt:new Date().toISOString(),planHash:plan.hash,deleted,foreignKeysEnforced:true,retainedRecordsUnchanged:true});
    console.log(JSON.stringify({rehearsal:'passed',planHash:plan.hash,totalDeleted:Object.values(deleted).reduce((sum,count)=>sum+count,0),foreignKeysEnforced:true,retainedRecordsUnchanged:true}));
  }finally {
    await connection.rollback().catch(()=>{});
    assert.match(database,/^studio_mysql_test_[a-f0-9]{16}$/);
    await connection.query('DROP DATABASE IF EXISTS '+db.identifier(database));await connection.end();
  }
}
async function main() {
  const command = process.argv[2] || 'audit';
  if(command==='plan' || command==='rehearse' || command==='self-check') {
    const snap=selectDirectory(process.argv[3]),plan=buildPlan(snap);
    if(command==='rehearse')return rehearse(snap,plan);
    if(command==='self-check') {
      assertPlan(plan);
      const active=copy(snap);
      const retainedCrew=active.data.order_crew.find(row=>plan.targets.order_crew.includes(rowKey(active,'order_crew',row)) && !plan.targets.orders.includes(rowKey(active,'orders',active.data.orders.find(order=>String(order.id)===String(row.order_id)))));
      assert(retainedCrew,'Expected expired test-photographer reference for guard check');
      active.data.concept_orders.find(row=>String(row.order_id)===String(retainedCrew.order_id)).status='confirmed';
      assert(buildPlan(active).blockers.some(row=>row.table==='order_crew'),'Active retained assignments must block deletion');
      const renamed=copy(snap);renamed.data.users.find(row=>plan.targets.users.includes(rowKey(renamed,'users',row))).username='real-admin';
      assert.throws(()=>buildPlan(renamed),/manual/,'A repurposed account must not be removed');
      const unknown=copy(snap);unknown.data.costumes.push({...unknown.data.costumes[0],id:'9999999',name:'[MT] Not in the seed marker'});
      assert.throws(()=>buildPlan(unknown),/provenance|Unknown MT/,'Unknown provenance must stop cleanup');
      console.log('PASS: exact seed plan, active non-test reference refusal, account provenance refusal, unknown costume refusal.');
      return;
    }
    save('plan.json',plan);
    console.log(JSON.stringify({directory,counts:plan.counts,updates:plan.updates.map(({table,key,reason})=>({table,key,reason})),blockers:plan.blockers,cycles:plan.cycles,residualTaggedCounts:Object.fromEntries(Object.entries(plan.residualTagged).map(([table,rows])=>[table,rows.length])),planHash:plan.hash},null,2));
    return;
  }
  const identity = await db.initializeSql();
  assert.equal(identity.fingerprint,env.MYSQL_PRIMARY_FINGERPRINT,'Wrong database fingerprint');
  assert.equal(identity.fingerprint,env.SEPAY_TEST_ON_MYSQL,'Wrong provider-test fingerprint');
  if(command==='apply') {
    const initial=selectDirectory(process.argv[3]);
    const approved=JSON.parse(fs.readFileSync(path.join(directory,'plan.json'),'utf8'));
    const rehearsal=JSON.parse(fs.readFileSync(path.join(directory,'rehearsal.json'),'utf8'));
    assert.equal(process.argv[4],approved.hash,'Pass the exact inspected plan hash');
    assert.equal(approved.targetFingerprint,identity.fingerprint);
    assert(rehearsal.passed && rehearsal.foreignKeysEnforced && rehearsal.retainedRecordsUnchanged);
    assert.equal(rehearsal.planHash,approved.hash,'Rehearse this exact plan before applying');
    assertPlan(approved);
    const result=await db.transaction(async unit=>{
      assert.equal(Number((await unit.one('SELECT @@foreign_key_checks AS enabled')).enabled),1,'Foreign keys must remain enabled');
      const before=copy(await snapshot(unit));
      const plan=buildPlan(before);
      assert.equal(plan.hash,approved.hash,'Targets changed after audit; review a fresh plan');
      save('pre-apply-snapshot.json',before);
      const deleted=await executePlan(unit,before,plan);
      const after=copy(await dataSnapshot(unit,before));
      verifyRetained(before,plan,after);
      assert.equal(Number((await unit.one('SELECT @@foreign_key_checks AS enabled')).enabled),1);
      save('post-cleanup-snapshot.json',after);
      return {committed:true,verifiedAt:new Date().toISOString(),targetFingerprint:identity.fingerprint,planHash:plan.hash,deleted,totalDeleted:Object.values(deleted).reduce((sum,count)=>sum+count,0),remainingCounts:Object.fromEntries(Object.entries(after.data).map(([table,rows])=>[table,rows.length])),retainedRecordsVerified:true,foreignKeysEnforced:true,backup:directory};
    },true);
    save('applied.json',result);
    console.log(JSON.stringify(result,null,2));
    return;
  }
  if(command==='verify') {
    const before=selectDirectory(process.argv[3]);
    const current=copy(await db.readSql(unit=>dataSnapshot(unit,before)));
    const receipt=current.data.seed_markers.find(row=>row.marker_key===SEED+':removed');
    assert(receipt,'Removal receipt not found');
    const residual=taggedRows(current);delete residual.seed_markers;
    assert.deepEqual(residual,{},'MT business rows remain');
    const plan=JSON.parse(fs.readFileSync(path.join(directory,'plan.json'),'utf8'));
    for(const [table,keys] of Object.entries(plan.targets))assert(!current.data[table].some(row=>keys.includes(rowKey(current,table,row))),'Removal target reappeared: '+table);
    for(const original of before.data.orders.filter(row=>!plan.targets.orders.includes(rowKey(before,'orders',row))))
      assert(current.data.orders.some(row=>String(row.id)===String(original.id)),'Non-MT order lost');
    save('verification.json',{verified:true,checkedAt:new Date().toISOString(),noMtBusinessData:true,allOtherOrdersPreserved:true,planHash:plan.hash});
    console.log(JSON.stringify({verified:true,noMtBusinessData:true,allOtherOrdersPreserved:true,remaining:{orders:current.data.orders.length,users:current.data.users.length,costumes:current.data.costumes.length},backup:directory}));
    return;
  }
  assert.equal(command,'audit','Only audit is implemented yet');
  const snap = await db.readSql(async unit=>{
    await unit.connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await unit.connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    try {const result=await snapshot(unit);await unit.connection.commit();return result;}
    catch(error){await unit.connection.rollback();throw error;}
  });
  save('snapshot.json',snap);
  const tagged = taggedRows(snap);
  save('tagged-rows.json',tagged);
  const markers = snap.data.seed_markers.filter(row=>row.marker_key.startsWith(SEED));
  save('seed-markers.json',markers);
  console.log(JSON.stringify({backup:directory,counts:Object.fromEntries(Object.entries(snap.data).map(([table,rows])=>[table,rows.length])),taggedCounts:Object.fromEntries(Object.entries(tagged).map(([table,rows])=>[table,rows.length])),seedMarkerKeys:markers.map(row=>row.marker_key)},null,2));
}
main().catch(error=>{console.error({name:error.name,code:error.code,message:error.message});process.exitCode=1;}).finally(()=>db.closeSql());
