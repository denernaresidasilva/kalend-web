// Scripts own fixed ports/profiles: one private fixture build, serial scripts, bounded process groups.
import {spawn} from 'node:child_process';
import {readdirSync,readFileSync,realpathSync,statSync,writeFileSync} from 'node:fs';
const root=process.env.KALEND_BROWSER_FIXTURE_ROOT??'';
if(process.env.KALEND_BROWSER_FIXTURE!=='true'||process.env.NEXT_PUBLIC_API_URL!=='https://api.kalend.invalid'||!/^\/tmp\/kalend-web-fixture-[a-zA-Z0-9]+$/.test(root)||realpathSync(process.cwd())!==root||statSync(root).uid!==process.getuid())throw Error('PRIVATE_FIXTURE_BUILD_REQUIRED');
const manifest=JSON.parse(readFileSync('.fixture-build.json','utf8'));
if(manifest.root!==root||manifest.api!==process.env.NEXT_PUBLIC_API_URL||manifest.build!=='isolated-copy')throw Error('PRIVATE_FIXTURE_BUILD_REQUIRED');
const results=[];
let active,terminating=false;
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
 terminating=true;process.exitCode=1;
 if(active){const pid=active.pid;try{process.kill(-pid,'SIGTERM');}catch{}setTimeout(()=>{try{process.kill(-pid,'SIGKILL');}catch{}},5000).unref();}
});
const available=readdirSync('tests').filter(n=>n.endsWith('.browser.cjs')).sort();
const requested=process.argv.slice(2);
if(requested.some(n=>!available.includes(n)))throw Error('UNKNOWN_BROWSER_FIXTURE');
for(const name of available.filter(n=>!requested.length||requested.includes(n))){
 if(terminating)break;
 const started=Date.now();console.log('LEGACY_FIXTURE_START '+name);
 const child=spawn(process.execPath,['tests/'+name],{stdio:'inherit',detached:true});active=child;
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;try{process.kill(-child.pid,'SIGTERM');}catch{}},180000);
 const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
 clearTimeout(timer);active=undefined;
 // Always terminate lingering Next/Chrome grandchildren before the next script.
 try{process.kill(-child.pid,'SIGKILL');}catch{}
 results.push({script:name,status,timedOut,durationMs:Date.now()-started});
 writeFileSync('browser-results.json',JSON.stringify({fixtureOnly:true,officialHomologation:false,results},null,2));
 console.log('LEGACY_FIXTURE_RESULT '+name+' '+status);
 if(status!==0||timedOut){process.exitCode=1;break;}
}
