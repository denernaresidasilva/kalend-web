/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const React=require('react');const {JSDOM}=require('jsdom');const loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client');const tick=()=>new Promise(r=>setTimeout(r,0));
test('shared service edits retain inactive and other-unit associations while limited management exposes only availability',async()=>{
 let shared=true;const calls=[];
 const professionals=[{id:'a',membershipId:'ma',displayName:'Inativo A QA',active:false,unitPublished:true,availability:[]},{id:'b',membershipId:'mb',displayName:'Outra unidade B QA',active:true,unitPublished:false,availability:[]}];
 const catalog=()=>({sharedAllowed:shared,services:shared?[{id:'service',name:'Serviço global QA',priceCents:100,durationMinutes:30,active:true,public:true,professionalLinks:[{professionalId:'a'},{professionalId:'b'}]}]:[],professionals:shared?professionals:[professionals[0]],members:[]});
 const load=loader({'@/lib/api':{tenantApi:async(company,path,init,user,unit)=>{calls.push({company,path,init,user,unit});return init?{}:catalog();},jsonBody:b=>({body:JSON.stringify(b)})}},{Error,FormData:dom.window.FormData});
 const {ServiceManagement}=load('components/bookings/service-management.tsx');const root=createRoot(document.getElementById('root'));
 try{
  await React.act(async()=>{root.render(React.createElement(ServiceManagement,{companyId:'company',userId:'user',unitId:'branch',onChanged:()=>{}}));await tick();});
  const button=[...document.querySelectorAll('button')].find(b=>b.textContent==='Salvar serviço'),form=button.closest('form');
  assert.equal(form.querySelectorAll('input[name=professionalId]:checked').length,2);
  form.querySelector('input[name=price]').value='2';
  await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
  const mutation=calls.find(c=>c.init);assert.deepEqual(JSON.parse(mutation.init.body).professionalIds,['a','b']);assert.equal(mutation.unit,'branch');
  shared=false;
  await React.act(async()=>{root.render(React.createElement(ServiceManagement,{key:'limited',companyId:'company',userId:'user',unitId:'branch',onChanged:()=>{}}));await tick();});
  assert.doesNotMatch(document.body.textContent,/Novo serviço|Adicionar profissional|Outra unidade B QA/);
  assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Substituir grade semanal'));
  assert.ok(calls.filter(c=>!c.init).every(c=>c.path==='/booking/catalog/management'&&c.unit==='branch'));
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
