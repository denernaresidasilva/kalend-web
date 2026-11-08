// Legacy visual fixtures have no connection to DEV/PROD. This is not integrated QA.
import {mkdtempSync,cpSync,symlinkSync,writeFileSync,openSync,closeSync,mkdirSync,rmSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=resolve(dirname(fileURLToPath(import.meta.url)),'..');
process.umask(0o077);
const lock='/tmp/kalend-legacy-browser-'+process.getuid()+'.lock';
try{mkdirSync(lock);}catch{throw Error('LEGACY_BROWSER_ALREADY_RUNNING_OR_LOCK_REQUIRES_REVIEW');}
const root=mkdtempSync('/tmp/kalend-web-fixture-');
const env={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_API_URL:'https://api.kalend.invalid',KALEND_BROWSER_FIXTURE:'true',KALEND_BROWSER_FIXTURE_ROOT:root};
let active;
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
 if(active){const pid=active.pid;try{process.kill(-pid,'SIGTERM');}catch{}setTimeout(()=>{try{process.kill(-pid,'SIGKILL');}catch{}},5000).unref();}
});
async function run(args,name){
 const log=join(root,name+'.log'),fd=openSync(log,'w',0o600);
 const child=spawn(process.execPath,args,{cwd:root,env,detached:true,stdio:['ignore',fd,fd]});active=child;closeSync(fd);
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;try{process.kill(-child.pid,'SIGTERM');}catch{}},600000);
 const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
 clearTimeout(timer);active=undefined;
 try{process.kill(-child.pid,'SIGKILL');}catch{}
 if(status!==0||timedOut)throw Error(name+' failed: see private '+log);
}
try{
 for(const entry of ['app','components','lib','public','tests','scripts','package.json','tsconfig.json','next.config.ts','postcss.config.mjs','proxy.ts','next-env.d.ts']){
  try{cpSync(join(source,entry),join(root,entry),{recursive:true,filter:p=>!/(?:^|\/)(?:\.env[^/]*|[^/]*\.private\.[^/]+)$/.test(p)});}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 symlinkSync(join(source,'node_modules'),join(root,'node_modules'),'dir');
 await run([join(source,'node_modules/next/dist/bin/next'),'build','--webpack'],'build');
 writeFileSync(join(root,'.fixture-build.json'),JSON.stringify({root,api:env.NEXT_PUBLIC_API_URL,build:'isolated-copy'}));
 await run(['scripts/test-browser.mjs'],'browser');
 console.log(JSON.stringify({mode:'LEGACY_VISUAL_FIXTURES',root,passed:true,integrated:false,officialHomologation:false}));
}finally{rmSync(lock,{recursive:true});}
