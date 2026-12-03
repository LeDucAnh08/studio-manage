const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..');
const backendRequire=createRequire(path.join(root,'backend/package.json'));
const dotenv=backendRequire('dotenv');
process.env.TS_NODE_PROJECT=path.join(root,'backend/tsconfig.json');
backendRequire('ts-node/register/transpile-only');
const {captureSource,readSnapshot,privateDirectory}=require('../backend/src/mysql/sourceSnapshot');
const {preflight}=require('../backend/src/mysql/preflight');
const {catalogImport}=require('../backend/src/mysql/importPlan');
const {orderImport}=require('../backend/src/mysql/orderImport');
const {addMoneyImport}=require('../backend/src/mysql/moneyImport');
const {fullImport}=require('../backend/src/mysql/fullImport');
const {loadImportPlan,verifyImportPlan}=require('../backend/src/mysql/importPlan');
const {captureFileManifest,verifyFileManifest,approvedMissingMedia}=require('../backend/src/mysql/fileManifest');
const directory=path.join(root,'.workflow-tools/mysql-refactor');
function choicesFor(snapshot){
  const file=path.join(directory,'migration-decisions.json');
  if(!fs.existsSync(file))return {};
  const choices=JSON.parse(fs.readFileSync(file,'utf8'));
  if(choices.sourceFingerprint!==snapshot.sourceFingerprint||choices.database!==snapshot.database)throw new Error('Migration decisions belong to another source');
  return {orphanCategoryCreators:new Set(choices.orphanCategoryCreators||[]),allowedMissingMedia:approvedMissingMedia(choices,snapshot.sourceFingerprint)};
}
async function main(){
  const command=process.argv[2];
  if(command==='files'||command==='verify-files'){
    const file=process.argv[3];if(!file)throw new Error('Provide snapshot path explicitly');const {snapshot,sha256}=readSnapshot(path.resolve(file));
    const result=command==='files'?captureFileManifest(snapshot,sha256,root,dotenv.parse(fs.readFileSync(path.join(root,'backend/.env'))),directory):verifyFileManifest(path.join(directory,'files-'+sha256.slice(0,16)+'.json'),sha256,choicesFor(snapshot).allowedMissingMedia);
    if(command==='verify-files'){const report=path.join(directory,'files-verification-'+sha256.slice(0,16)+'.json');fs.writeFileSync(report,JSON.stringify({snapshotSha256:sha256,sourceFingerprint:snapshot.sourceFingerprint,verifiedAt:new Date().toISOString(),...result},null,2)+'\n',{mode:0o600});console.log(JSON.stringify({report,verified:result.verified,files:result.files,approvedMissing:result.approvedMissing},null,2));}else console.log(JSON.stringify(result,null,2));if(result.missing)process.exitCode=1;return;
  }
  if(command==='rehearse'){
    const file=process.argv[3];if(!file)throw new Error('Provide snapshot path explicitly');
    const {snapshot,sha256}=readSnapshot(path.resolve(file));
    const state=JSON.parse(fs.readFileSync(path.join(root,'.workflow-tools/mysql-local/instance.json'),'utf8'));
    if(state.kind!=='studio-project-mysql-local'||state.root!==root)throw new Error('Local rehearsal instance identity mismatch');
    const mysql=backendRequire('mysql2/promise'),crypto=require('node:crypto');
    const database='studio_mysql_test_'+crypto.randomBytes(8).toString('hex');
    const connection=await mysql.createConnection({host:'127.0.0.1',port:state.port,user:'root',password:state.rootPassword,
      timezone:'Z',supportBigNumbers:true,bigNumberStrings:true,ssl:{rejectUnauthorized:true,ca:fs.readFileSync(path.join(root,'.workflow-tools/mysql-local/data/ca.pem'),'utf8')}});
    let created=false;
    try{
      await connection.query('CREATE DATABASE `'+database+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');created=true;
      await connection.changeUser({database});await connection.query("SET SESSION time_zone='+00:00'");
      const {SqlUnit}=require('../backend/src/mysql/database'),{applyFreshSchema,schemaFacts}=require('../backend/src/mysql/migrations');
      const unit=new SqlUnit(connection);await applyFreshSchema(unit);
      const server=await unit.one('SELECT @@server_uuid AS uuid,@@version AS version,@@lower_case_table_names AS caseMode');
      const fingerprint=crypto.createHash('sha256').update('mysql/'+server.uuid+'/'+database).digest('hex');
      const plan=fullImport(snapshot,choicesFor(snapshot),'studio:mysql:'+fingerprint);
      await connection.beginTransaction();
      const result=await loadImportPlan(unit,plan);
      await verifyImportPlan(unit,plan);
      const finance=await unit.rows('SELECT type,CAST(SUM(amount) AS CHAR) AS amount,COUNT(*) AS count FROM finance_transactions GROUP BY type ORDER BY type');
      const paymentTotals=await unit.rows('SELECT kind,CAST(SUM(amount) AS CHAR) AS amount,COUNT(*) AS count FROM payments GROUP BY kind ORDER BY kind');
      const counts={};for(const table of [...new Set(plan.rows.map(row=>row.table))])counts[table]=Number((await unit.one('SELECT COUNT(*) AS count FROM `'+table+'`')).count);
      for(const [table,count]of Object.entries(result.counts))if(counts[table]!==count)throw new Error('Imported row count differs: '+table);
      const nullCreators=Number((await unit.one('SELECT COUNT(*) AS count FROM finance_categories WHERE created_by IS NULL')).count);
      const report={snapshotSha256:sha256,sourceFingerprint:snapshot.sourceFingerprint,rehearsedAt:new Date().toISOString(),target:{engine:'mysql',version:server.version,caseMode:server.caseMode,database},schema:await schemaFacts(unit),...result,verifiedCounts:counts,paymentTotals,finance,categoryNullCreators:nullCreators};
      await connection.commit();privateDirectory(directory);
      const output=path.join(directory,'rehearsal-'+sha256.slice(0,16)+'.json');fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n',{mode:0o600});
      console.log(JSON.stringify({report:output,snapshotSha256:sha256,targetVersion:server.version,schema:report.schema,counts,finance,paymentTotals,verified:true},null,2));
    }finally{
      if(created){if(!/^studio_mysql_test_[a-f0-9]{16}$/.test(database))throw new Error('Unsafe rehearsal cleanup identity');await connection.query('DROP DATABASE `'+database+'`');}
      await connection.end();
    }
    return;
  }
  if(command==='snapshot'){
    const env=dotenv.parse(fs.readFileSync(path.join(root,'backend/.env')));
    const result=await captureSource(env.MONGO_URI,directory);
    console.log(JSON.stringify({file:result.file,sha256:result.sha256,counts:result.counts},null,2));return;
  }
  if(command==='preflight'){
    const file=process.argv[3];if(!file)throw new Error('Provide snapshot path explicitly');
    const {snapshot,sha256}=readSnapshot(path.resolve(file));const report=preflight(snapshot,choicesFor(snapshot));privateDirectory(directory);
    const output=path.join(directory,'preflight-'+sha256.slice(0,16)+'.json');fs.writeFileSync(output,JSON.stringify({snapshotSha256:sha256,...report},null,2)+'\n',{mode:0o600});
    console.log(JSON.stringify({report:output,ready:report.ready,issueCount:report.issues.length,issueCodes:[...new Set(report.issues.map(row=>row.code))]},null,2));if(!report.ready)process.exitCode=1;return;
  }
  if(command==='inspect-catalog-plan'||command==='inspect-order-plan'||command==='inspect-money-plan'){
    const file=process.argv[3];if(!file)throw new Error('Provide snapshot path explicitly');
    const {snapshot,sha256}=readSnapshot(path.resolve(file));const plan=(command==='inspect-catalog-plan'?catalogImport:orderImport)(snapshot,choicesFor(snapshot));if(command==='inspect-money-plan')addMoneyImport(plan,snapshot);plan.ordered();
    const counts=plan.rows.reduce((result,row)=>(result[row.table]=(result[row.table]||0)+1,result),{});
    console.log(JSON.stringify({snapshotSha256:sha256,stage:command,rowCounts:counts,aliasCount:plan.aliases.size,deferredUpdates:plan.updates.length},null,2));return;
  }
  throw new Error('Use snapshot, preflight <snapshot-file>, or inspect-catalog-plan <snapshot-file>');
}
main().catch(error=>{console.error(error.code?'Migration failed ('+error.code+'); source values omitted':error.name==='Error'?error.message:'Migration failed ('+error.name+'); source values omitted');process.exitCode=1;});
