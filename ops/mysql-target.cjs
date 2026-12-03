// Explicit Railway inspection/rehearsal/import; never edits backend/.env or starts services.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module'),root=path.resolve(__dirname,'..'),r=createRequire(path.join(root,'backend/package.json'));
process.env.TS_NODE_PROJECT=path.join(root,'backend/tsconfig.json');r('ts-node/register/transpile-only');
const {SqlUnit}=require('../backend/src/mysql/database'),{schemaFacts,applyFreshSchema,upgradeEmptyBaseline}=require('../backend/src/mysql/migrations');
const {readSnapshot,privateDirectory}=require('../backend/src/mysql/sourceSnapshot'),{fullImport}=require('../backend/src/mysql/fullImport'),{loadImportPlan,verifyImportPlan,importedRowCount}=require('../backend/src/mysql/importPlan');
const directory=path.join(root,'.workflow-tools/mysql-refactor');
const {verifyFileManifest,approvedMissingMedia}=require('../backend/src/mysql/fileManifest');
const fingerprint=(uuid,database)=>crypto.createHash('sha256').update('mysql/'+uuid+'/'+database).digest('hex');
function choices(snapshot){const file=path.join(directory,'migration-decisions.json');if(!fs.existsSync(file))return {};const decision=JSON.parse(fs.readFileSync(file,'utf8'));if(decision.sourceFingerprint!==snapshot.sourceFingerprint||decision.database!==snapshot.database)throw new Error('Migration choices belong to another source');return {orphanCategoryCreators:new Set(decision.orphanCategoryCreators||[]),allowedMissingMedia:approvedMissingMedia(decision,snapshot.sourceFingerprint)};}
async function main(){
  const command=process.argv[2];if(!['inspect','rehearse','upgrade','load','verify'].includes(command))throw new Error('Use inspect | rehearse <snapshot> | upgrade <fingerprint> | load <snapshot> <fingerprint> | verify <snapshot>');
  const config=r('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env')));
  if(config.MYSQL_HOST!=='reseau.proxy.rlwy.net'||config.MYSQL_PORT!=='28138'||config.MYSQL_DATABASE!=='railway'||!config.MYSQL_USER||!config.MYSQL_PASSWORD||config.MYSQL_SSL!=='true')throw new Error('Fill MYSQL_* in backend/.env for the approved Railway target (TLS required)');
  const connection=await r('mysql2/promise').createConnection({host:config.MYSQL_HOST,port:Number(config.MYSQL_PORT),user:config.MYSQL_USER,password:config.MYSQL_PASSWORD,database:config.MYSQL_DATABASE,timezone:'Z',dateStrings:['DATE'],supportBigNumbers:true,bigNumberStrings:true,multipleStatements:false,connectTimeout:10000,ssl:{rejectUnauthorized:true,...(config.MYSQL_SSL_CA?{ca:config.MYSQL_SSL_CA.replace(/\\n/g,'\n')}:{})}});
  let testDatabase;
  try{
    const unit=new SqlUnit(connection);await connection.query("SET SESSION time_zone='+00:00'");
    const server=await unit.one('SELECT @@server_uuid AS uuid,@@version AS version,@@lower_case_table_names AS caseMode,DATABASE() AS name'),primary=fingerprint(server.uuid,server.name);
    if(config.MYSQL_PRIMARY_FINGERPRINT&&config.MYSQL_PRIMARY_FINGERPRINT!==primary)throw new Error('Configured Railway fingerprint does not match the connected server/database');
    const tls=await unit.one("SHOW SESSION STATUS LIKE 'Ssl_cipher'");if(!tls?.Value)throw new Error('Target connection did not negotiate TLS');
    if(command==='inspect'){const schema=await schemaFacts(unit),business=await unit.one('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM orders) AS orders');console.log(JSON.stringify({version:server.version,caseMode:server.caseMode,database:server.name,fingerprint:primary,schema,business,tls:true},null,2));return;}
    if(!String(server.version).startsWith('8.4.')||Number(server.caseMode)!==0)throw new Error('Railway acceptance requires MySQL 8.4 with lower_case_table_names=0');
    if(command==='upgrade'){if(process.argv[3]!==primary)throw new Error('Explicit target fingerprint mismatch');const schema=await upgradeEmptyBaseline(unit);console.log(JSON.stringify({upgraded:true,fingerprint:primary,schema}));return;}
    const sourcePath=process.argv[3];if(!sourcePath)throw new Error('Provide the exact source snapshot path');
    const {snapshot,sha256}=readSnapshot(path.resolve(sourcePath)),plan=fullImport(snapshot,choices(snapshot),'studio:mysql:'+primary);
    const key='codex:mysql:import:'+sha256,reportPath=path.join(directory,'railway-'+command+'-'+sha256.slice(0,16)+'.json');
    if(command==='rehearse'){
      const candidate='studio_mysql_test_'+crypto.randomBytes(8).toString('hex');await connection.query('CREATE DATABASE `'+candidate+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');testDatabase=candidate;await connection.changeUser({database:testDatabase});await connection.query("SET SESSION time_zone='+00:00'");await applyFreshSchema(unit);
      // Use the test namespace inside the rehearsal, pin the approved primary separately in its report.
      const rehearsalPlan=fullImport(snapshot,choices(snapshot),'studio:mysql:'+fingerprint(server.uuid,testDatabase));
      await connection.beginTransaction();const result=await loadImportPlan(unit,rehearsalPlan);await verify(unit,rehearsalPlan,sha256);await connection.commit();
      privateDirectory(directory);fs.writeFileSync(reportPath,JSON.stringify({snapshotSha256:sha256,primaryFingerprint:primary,version:server.version,caseMode:Number(server.caseMode),verified:true,completedAt:new Date().toISOString(),...result},null,2)+'\n',{mode:0o600});console.log(JSON.stringify({report:reportPath,verified:true,version:server.version,counts:result.counts}));return;
    }
    if(command==='verify'){await verify(unit,plan,sha256);console.log(JSON.stringify({verified:true,snapshotSha256:sha256,fingerprint:primary}));return;}
    if(process.argv[4]!==primary)throw new Error('Explicit target fingerprint mismatch');
    if(config.MYSQL_MIGRATION_WRITES_FROZEN!=='true'||config.MYSQL_MIGRATION_SNAPSHOT_SHA256!==sha256)throw new Error('Freeze source API/worker writes and pin the final snapshot SHA256 before loading primary');
    const media=verifyFileManifest(path.join(directory,'files-'+sha256.slice(0,16)+'.json'),sha256,choices(snapshot).allowedMissingMedia);
    const rehearsal=JSON.parse(fs.readFileSync(path.join(directory,'railway-rehearse-'+sha256.slice(0,16)+'.json'),'utf8'));
    if(!rehearsal.verified||rehearsal.snapshotSha256!==sha256||rehearsal.primaryFingerprint!==primary||!String(rehearsal.version).startsWith('8.4.')||rehearsal.caseMode!==0)throw new Error('Matching MySQL 8.4 rehearsal is required before loading primary');
    const previous=await unit.one('SELECT payload FROM seed_markers WHERE marker_key=?',[key]);
    if(previous){await verify(unit,plan,sha256);console.log(JSON.stringify({alreadyImported:true,verified:true,snapshotSha256:sha256}));return;}
    const facts=await schemaFacts(unit);if(Number(facts.tables)!==57||Number(facts.foreign_keys)!==103||Number(facts.checks)!==196)throw new Error('Target compatibility migration is incomplete');
    await connection.beginTransaction();
    try{const result=await loadImportPlan(unit,plan);await verify(unit,plan,sha256);await unit.execute('INSERT INTO seed_markers (marker_key,payload,completed_at) VALUES (?,?,UTC_TIMESTAMP(3))',[key,JSON.stringify({snapshotSha256:sha256,sourceFingerprint:snapshot.sourceFingerprint,targetFingerprint:primary,media:{manifestSha256:media.manifestSha256,approvedMissing:media.approvedMissing},counts:result.counts,importedAt:new Date().toISOString()})]);await connection.commit();privateDirectory(directory);fs.writeFileSync(reportPath,JSON.stringify({verified:true,snapshotSha256:sha256,targetFingerprint:primary,media,...result},null,2)+'\n',{mode:0o600});console.log(JSON.stringify({imported:true,verified:true,report:reportPath,counts:result.counts}));}
    catch(error){await connection.rollback().catch(()=>{});throw error;}
  }finally{
    if(testDatabase){if(!/^studio_mysql_test_[a-f0-9]{16}$/.test(testDatabase))throw new Error('Unsafe rehearsal cleanup identity');await connection.query('DROP DATABASE `'+testDatabase+'`');}
    await connection.end();
  }
}
async function verify(unit,plan,sha256){
  const managed=['codex:mysql:schema:002', 'codex:mysql:import:'+sha256]; await verifyImportPlan(unit,plan,managed);
  const counts=plan.rows.reduce((out,row)=>(out[row.table]=(out[row.table]||0)+1,out),{});
  for(const [table,expected]of Object.entries(counts)){if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(table))throw new Error('Invalid internal table');const count=await importedRowCount(unit,table,managed);if(count!==expected)throw new Error('Reconciliation row count mismatch: '+table);}
  const duplicates=await unit.one('SELECT COUNT(*) AS count FROM payments p LEFT JOIN finance_transactions t ON t.payment_id=p.id WHERE t.id IS NULL OR p.amount<>t.amount OR p.order_id<>t.order_id');if(Number(duplicates.count))throw new Error('Payment/finance reconciliation mismatch');
  const expectedMoney=plan.rows.filter(row=>row.table==='payments').reduce((sum,row)=>sum+BigInt(row.data.amount),0n),actual=await unit.one('SELECT COALESCE(SUM(amount),0) AS amount FROM payments');if(BigInt(actual.amount)!==expectedMoney)throw new Error('Payment total reconciliation mismatch');
  const mappings=await unit.one('SELECT COUNT(*) AS count FROM legacy_id_map');if(Number(mappings.count)!==plan.aliases.size)throw new Error('Legacy identity mapping count mismatch');
}
main().catch(error=>{console.error(error.code?'MySQL target operation failed ('+error.code+'); credentials/source values omitted':error.name==='Error'?error.message:'MySQL target operation failed; values omitted');process.exitCode=1;});
