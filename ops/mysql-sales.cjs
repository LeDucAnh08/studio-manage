const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env'), override: false });
process.env.TS_NODE_PROJECT = path.resolve(__dirname, '../backend/tsconfig.json');
require(require.resolve('ts-node/register/transpile-only', { paths: [path.resolve(__dirname, '../backend')] }));
const db = require('../backend/src/mysql/database');
const { upgradeSaleSchema } = require('../backend/src/mysql/migrations');
(async () => {
  if (process.env.DB_ENGINE !== 'mysql') throw new Error('This upgrade requires the configured MySQL runtime.');
  const identity = await db.initializeSql();
  console.log(JSON.stringify({ database: identity.database, fingerprint: identity.fingerprint, apply: process.argv.includes('--apply') }));
  if (process.argv.includes('--apply')) {
    const expected=process.argv.find(value=>value.startsWith('--fingerprint='))?.slice('--fingerprint='.length);
    if(expected!==identity.fingerprint) throw new Error('Pass the fingerprint from the read-only check to pin the intended MySQL target.');
    const counts=()=>db.readSql(unit=>unit.one('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM orders) AS orders,(SELECT COUNT(*) FROM studentYearbook) AS students,(SELECT COUNT(*) FROM payments) AS payments,(SELECT COUNT(*) FROM finance_transactions) AS finance'));
    const before=await counts();
    await db.readSql(upgradeSaleSchema);
    const after=await counts();
    const report={at:new Date().toISOString(),fingerprint:identity.fingerprint,database:identity.database,before,after};
    fs.writeFileSync(path.resolve(__dirname,'../.workflow-tools/sale-role-rollout.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify({upgraded:true,before,after}));
  }
  else console.log('Read-only: pass --apply to add Sale role 7 and proposal tables. No accounts or business records are changed.');
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.closeSql());
