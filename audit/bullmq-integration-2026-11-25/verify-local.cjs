const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname,'../..');
const r = require('node:module').createRequire(path.join(root,'backend/package.json'));
const env = r('dotenv').parse(fs.readFileSync(path.join(root,'backend/.env')));
const { MongoClient } = r('mongodb');
(async()=>{
  require('../../ops/mongodb-windows.cjs').validateNativeUri(env.MONGO_URI);
  const mongo=await MongoClient.connect(env.MONGO_URI);
  try {
    const db=mongo.db();assert.equal(db.databaseName,'studio_db');
    const users=await db.collection('users').find({},{projection:{_id:1,roles:1,isActive:1}}).sort({_id:1}).toArray();
    const transaction=await db.collection('transactions').aggregate([{$group:{_id:null,count:{$sum:1},amount:{$sum:'$amount'}}}]).toArray();
    const state={ database:db.databaseName,accountsHash:createHash('sha256').update(JSON.stringify(users)).digest('hex'),
      accountantAccounts:users.filter(u=>u.roles?.includes(5)).length,transactions:transaction[0]||null,
      seedStatus:(await db.collection('projectmetadata').findOne({_id:'realistic:v1'}))?.status,
      counts:{bookings:await db.collection('bookings').countDocuments(),rentals:await db.collection('rentalorders').countDocuments()} };
    assert.equal(state.accountantAccounts,0);assert.equal(state.seedStatus,'completed');
    if(process.argv.includes('--before')){
      fs.writeFileSync(path.join(__dirname,'main-before.json'),JSON.stringify(state,null,2));console.log('Saved read-only main-app baseline.');return;
    }
    const before=JSON.parse(fs.readFileSync(path.join(__dirname,'main-before.json')));assert.deepEqual(state,before);
    const original=r('dotenv').parse(fs.readFileSync(path.join(root,'.workflow-tools/background-jobs/env-before-bullmq.env')));
    for(const [key,value]of Object.entries(original))if(!['BACKGROUND_JOBS_MODE','REDIS_URL','BACKGROUND_JOBS_PREFIX'].includes(key))assert.equal(env[key],value,`Unexpected environment change: ${key}`);
    const checks=[];
    for(const role of [0,3,6]){
      const actor=await db.collection('users').findOne({roles:role,isActive:true});assert.ok(actor);
      const token=r('jsonwebtoken').sign({id:String(actor._id)},env.JWT_SECRET,{expiresIn:'2m'});
      const response=await fetch('http://127.0.0.1:5002/api/background-jobs/health',{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10000)});
      assert.equal(response.status,role===0?200:403);const body=await response.json();
      checks.push({role,status:response.status,...(role===0?{health:body.data}:{})});
      if(role===0){assert.equal(body.data.mode,'bullmq');assert.ok(Date.now()-+new Date(body.data.workerSeenAt)<20000);}
    }
    const runtime=await db.collection('backgroundjobruntime').findOne({_id:'runtime'});
    const worker=JSON.parse(fs.readFileSync(path.join(root,'.workflow-tools/background-jobs/worker.json')));
    assert.equal(runtime.workerPid,worker.pid);
    const output={verified:true,...state,existingEnvironmentPreserved:true,checks,workerPid:worker.pid};
    fs.writeFileSync(path.join(__dirname,'main-verification.json'),JSON.stringify(output,null,2));console.log(JSON.stringify(output));
  }finally{await mongo.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
