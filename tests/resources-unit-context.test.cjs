/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const React=require('react');
const {JSDOM}=require('jsdom');const loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client');const tick=()=>new Promise(r=>setTimeout(r,0));
test('resources capture unit for reads and writes and discard a late response from the previous unit',async()=>{
 let profile={user:{id:'user'},selectedCompanyId:'company',selectedUnitId:'unit-a',memberships:[{role:'OWNER',company:{id:'company'}}]},finishA;
 const pending=new Promise(r=>{finishA=r;}),calls=[];
 const page=name=>({timezone:'UTC',resources:[{id:name,name,kind:'ROOM',active:true,uses:[],blocks:[]}],services:[]});
 const request=async(company,path,init,user,unit)=>{calls.push({company,path,init,user,unit});if(init)return{};return unit==='unit-a'?pending:page('Sala B');};
 const load=loader({'@/lib/api':{tenantApi:request,jsonBody:b=>({body:JSON.stringify(b)})},'./auth-provider':{useAuth:()=>({profile,loading:false})},'next/link':({children,...props})=>React.createElement('a',props,children)},{Error,FormData:dom.window.FormData,crypto:{randomUUID:()=> 'qa-resource-key'}});
 const {ResourcesPanel}=load('components/resources-panel.tsx');const root=createRoot(document.getElementById('root'));
 try{
  await React.act(async()=>{root.render(React.createElement(ResourcesPanel));await tick();});
  assert.equal(calls[0].unit,'unit-a');
  profile={...profile,selectedUnitId:'unit-b'};
  await React.act(async()=>{root.render(React.createElement(ResourcesPanel));await tick();});
  await React.act(async()=>{finishA(page('Sala A'));await tick();});
  assert.match(document.body.textContent,/Sala B/);assert.doesNotMatch(document.body.textContent,/Sala A/);
  const form=document.querySelector('form');form.querySelector('input[name=name]').value='Nova sala QA';
  await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
  const mutation=calls.find(c=>c.init);assert.equal(mutation.unit,'unit-b');assert.equal(mutation.company,'company');assert.equal(mutation.user,'user');assert.equal(mutation.path,'/resources');
  assert.equal(JSON.parse(mutation.init.body).name,'Nova sala QA');assert.equal(calls.at(-1).unit,'unit-b');
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
