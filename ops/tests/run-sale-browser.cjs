const path=require('node:path');const http=require('node:http');const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const ready=()=>new Promise(resolve=>{const request=http.get('http://127.0.0.1:4001/',response=>{response.resume();resolve(response.statusCode===200);});request.on('error',()=>resolve(false));request.setTimeout(2000,()=>{request.destroy();resolve(false);});});
(async()=>{
 let frontend;
 try{
  if(!await ready()){
   frontend=spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','4001'],{cwd:path.join(root,'frontend'),windowsHide:true,stdio:'ignore'});
   for(let attempt=0;attempt<100;attempt++){if(await ready())break;await new Promise(resolve=>setTimeout(resolve,300));}
   if(!await ready())throw new Error('Frontend test server did not become ready.');
  }
  const test=spawn(process.execPath,['--require','./tests/environment.cjs','--test','tests/mysql-sale.cjs'],{cwd:path.join(root,'backend'),windowsHide:true,stdio:'inherit',env:{...process.env,RUN_SALE_BROWSER:'true'}});
  process.exitCode=await new Promise((resolve,reject)=>{test.once('exit',code=>resolve(code??1));test.once('error',reject);});
 }finally{frontend?.kill();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
