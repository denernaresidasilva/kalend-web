/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');
const React=require('react');const {JSDOM}=require('jsdom');const loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');
for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client');const tick=()=>new Promise(r=>setTimeout(r,0));
test('unit policy editor sends captured company/member and expected policy, preserving selection after rejection',async()=>{
 const calls=[];let reject=false;
 const api=async(company,path,init,user)=>{calls.push({company,path,init,user});
  if(init){if(reject)throw Error('Política mudou');return JSON.parse(init.body).policy;}
  return path==='/units'?{units:[{id:'main',name:'Principal',active:true,activatedAt:'date'}],nextCursor:null}:{mode:'ALL',unitIds:[]};
 };
 const load=loader({'@/lib/api':{tenantApi:api,jsonBody:body=>({body:JSON.stringify(body)})}},{Error,FormData:dom.window.FormData});
 const {TeamUnitAccess}=load('components/team-unit-access.tsx');
 const root=createRoot(document.getElementById('root'));
 try{
  await React.act(async()=>root.render(React.createElement(TeamUnitAccess,{companyId:'A',userId:'owner',member:{id:'member',role:'ADMIN',user:{name:'QA'}}})));
  await React.act(async()=>{document.querySelector('button').click();await tick();});
  const select=document.querySelector('select');
  await React.act(async()=>{select.value='SELECTED';select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
  await React.act(async()=>{document.querySelector('input[type=checkbox]').click();});
  const form=document.querySelector('form');
  // Use the same browser FormData implementation as the mounted document.
  const previous=globalThis.FormData;globalThis.FormData=dom.window.FormData;
  try{
   await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
   const saved=calls.find(c=>c.init);
   assert.equal(saved.company,'A');assert.equal(saved.user,'owner');assert.equal(saved.path,'/units/access/member');
   assert.deepEqual(JSON.parse(saved.init.body),{expected:{mode:'ALL',unitIds:[]},policy:{mode:'SELECTED',unitIds:['main']},reason:'ACCESS_REVIEW'});
   reject=true;
   await React.act(async()=>{document.querySelector('input[type=checkbox]').click();});
   await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
   assert.match(document.querySelector('[role=alert]').textContent,/Política mudou/);
   assert.equal(document.querySelector('select').value,'SELECTED');
  }finally{globalThis.FormData=previous;}
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
