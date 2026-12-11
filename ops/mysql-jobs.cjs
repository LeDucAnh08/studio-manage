const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'..'),r=createRequire(path.join(root,'backend/package.json'));
async function main(command){
  Object.assign(process.env,r('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env'))));
  process.env.TS_NODE_PROJECT=path.join(root,'backend/tsconfig.json');r('ts-node/register/transpile-only');
  const db=require('../backend/src/mysql/database'),jobs=require('../backend/src/mysql/jobs');
  try{
    if(db.databaseEngine()!=='mysql')throw new Error('SQL worker control requires configured DB_ENGINE=mysql');
    const identity=await db.initializeSql();if(process.env.MYSQL_PRIMARY_FINGERPRINT!==identity.fingerprint)throw new Error('Worker target fingerprint mismatch');
    const config=jobs.sqlJobConfig(),runtime=await jobs.assertSqlRuntime();if(config.mode!=='bullmq')throw new Error('SQL worker control requires explicit BullMQ mode');
    const healthy=runtime.worker_heartbeat_at&&Date.now()- +new Date(runtime.worker_heartbeat_at)<30000&&!runtime.worker_stopped_at;
    if(command==='status'){
      const redis=jobs.sqlRedis();try{if(redis.status!=='ready')await require('node:events').once(redis,'ready',{signal:AbortSignal.timeout(3000)});console.log(JSON.stringify({engine:'mysql',mode:config.mode,workerHealthy:!!healthy,workerPid:runtime.worker_pid,workerSeenAt:runtime.worker_heartbeat_at,redis:await redis.ping()}));}finally{redis.disconnect();}return;
    }
    if(command==='start'){
      if(healthy){console.log('MySQL worker already running');return;}
      const folder=path.join(root,'.workflow-tools/mysql-jobs');fs.mkdirSync(folder,{recursive:true});
      const output=fs.openSync(path.join(folder,'worker.log'),'a',0o600);
      const child=spawn(process.execPath,[path.join(root,'backend/dist/workers/main.js')],{cwd:path.join(root,'backend'),env:process.env,detached:true,windowsHide:true,stdio:['ignore',output,output]});child.unref();fs.closeSync(output);
      for(let index=0;index<100;index++){const current=await jobs.assertSqlRuntime();if(Number(current.worker_pid)===child.pid&&current.worker_heartbeat_at){console.log('MySQL worker started');return;}await new Promise(resolve=>setTimeout(resolve,100));}
      throw new Error('MySQL worker did not heartbeat; inspect ignored mysql-jobs/worker.log');
    }
    if(command==='stop'){
      if(!runtime.worker_id||runtime.worker_stopped_at){console.log('MySQL worker already stopped');return;}
      await db.transaction(unit=>unit.execute('UPDATE job_runtime SET stop_worker_id=? WHERE id=? AND worker_id=?',[runtime.worker_id,'background-jobs',runtime.worker_id]));
      for(let index=0;index<300;index++){const current=await jobs.assertSqlRuntime();if(current.worker_id===runtime.worker_id&&current.worker_stopped_at){console.log('MySQL worker stopped');return;}await new Promise(resolve=>setTimeout(resolve,100));}
      throw new Error('MySQL worker did not acknowledge graceful stop; no PID was killed');
    }
    throw new Error('Use start | stop | status for an explicitly configured MySQL runtime');
  }finally{await jobs.closeSqlQueues();await db.closeSql();}
}
module.exports={main};
if(require.main===module)main(process.argv[2]||'status').catch(()=>{console.error('MySQL worker control failed; verify configuration and runtime');process.exitCode=1;});
