const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),r=createRequire(path.join(root,'backend/package.json'));
Object.assign(process.env,r('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env'))));
process.env.TS_NODE_PROJECT=path.join(root,'backend/tsconfig.json');r('ts-node/register/transpile-only');
const db=require('../backend/src/mysql/database'),{replayWebhookJournal}=require('../backend/src/mysql/sepay');
async function main(){try{
  if(process.env.DB_ENGINE!=='mysql'||process.env.MYSQL_MAINTENANCE_MODE!=='true'||process.env.EMAIL_ENABLED==='true')throw new Error('Journal replay requires the selected MySQL maintenance runtime with email disabled');
  const identity=await db.initializeSql();if(identity.fingerprint!==process.env.MYSQL_PRIMARY_FINGERPRINT)throw new Error('Journal replay target fingerprint mismatch');
  const replayed=await replayWebhookJournal();console.log(JSON.stringify({replayed,engine:'mysql'}));
}finally{await db.closeSql();}}
main().catch(()=>{console.error('MySQL webhook journal replay failed; retain journal and inspect target/configuration');process.exitCode=1;});
