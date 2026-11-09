/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict'),React=require('react'),{JSDOM}=require('jsdom'),loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client'),tick=()=>new Promise(r=>setTimeout(r,0));
test('unit state controls remain closed without release proof and preserve expected state and reason on conflict',async()=>{
 const calls=[];let fail=true,refreshed=0;
 const load=loader({'@/lib/api':{tenantApi:async(company,path,init,user)=>{calls.push({company,path,init,user});if(fail)throw Error('Estado da unidade mudou. Atualize antes de continuar.');return{};},jsonBody:b=>({body:JSON.stringify(b)})}},{Error,FormData:dom.window.FormData});
 const {UnitStateControl}=load('components/unit-state-control.tsx'),root=createRoot(document.getElementById('root'));
 const unit={id:'branch',name:'Filial QA',active:false,activatedAt:null,isDefault:false,archivedAt:null};
 const props={companyId:'company',userId:'user',unit,releaseReady:false,onChanged:async()=>refreshed++};
 try{
 await React.act(async()=>{root.render(React.createElement(UnitStateControl,props));await tick();});assert.equal(document.querySelector('form'),null);
 await React.act(async()=>{root.render(React.createElement(UnitStateControl,{...props,releaseReady:true}));await tick();});
 const form=document.querySelector('form');form.querySelector('[name=reason]').value='Conferência QA';form.querySelector('[name=confirmed]').checked=true;
 await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
 assert.match(document.body.textContent,/Estado da unidade mudou/);assert.equal(form.querySelector('[name=reason]').value,'Conferência QA');assert.equal(refreshed,0);
 fail=false;await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
 assert.equal(calls[0].path,'/units/branch/state');assert.deepEqual(JSON.parse(calls[0].init.body),{active:true,expectedActive:false,expectedActivatedAt:null,reason:'Conferência QA'});assert.equal(refreshed,1);
 await React.act(async()=>{root.render(React.createElement(UnitStateControl,{...props,unit:{...unit,active:true,activatedAt:'2026-11-09T12:00:00.000Z'}}));await tick();});
 assert.match(document.body.textContent,/Inativar unidade/); // Inactivation remains available when new activations are closed.
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
