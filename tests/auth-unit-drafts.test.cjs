/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const React=require('react');const {JSDOM}=require('jsdom');const loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client');const tick=()=>new Promise(r=>setTimeout(r,5));
test('another-tab unit change preserves edited form until explicit discard, but never preserves revoked authority',async()=>{
 const base={user:{id:'user',name:'QA',email:'qa@qa.invalid',isSuperAdmin:false},systemRole:'USER',selectedCompanyId:'company',selectedUnitId:null,memberships:[{id:'member',role:'OWNER',company:{id:'company',isActive:true,status:'ACTIVE'}}]};
 let current=base,commercialClears=0;
 const regularization={accessAllowed:true,accessStatus:"ACTIVE",trial:{expired:false},financial:{requiresAction:false}};
 class ApiError extends Error{}
 const load=loader({'@/lib/api':{api:async()=>current,ApiError,endSession:()=>{}},'@/lib/commercial-state':{clearCommercialState:()=>commercialClears++,cachedCommercialState:()=>null,getCommercialState:async()=>regularization,commercialRevalidationDelay:()=>60000},'@/lib/commercial-navigation':{commercialRedirect:()=>null,trialNotice:()=>null},'@/lib/company-selection':{accountDestination:()=>'/painel/proprietario'},'next/navigation':{usePathname:()=>'/painel/proprietario',useRouter:()=>({replace(){}})},'./ui/loading':{Loading:({children})=>React.createElement('span',null,children)},'./trial-notice':{TrialNotice:()=>null},'./trial-expired-modal':{TrialExpiredModal:()=>null},'./owner-recovery':{OwnerRecovery:()=>null}},{Error,window,document,Element:dom.window.Element});
 const {AuthProvider,useAuth}=load('components/auth-provider.tsx');const {CommercialEntry}=load('components/commercial-entry.tsx');
 function Editor(){const {profile}=useAuth();return profile?React.createElement('section',null,React.createElement('output',null,`${profile.selectedUnitId??'main'}:${profile.memberships[0].role}`),React.createElement('form',{key:profile.selectedUnitId??'main'},React.createElement('input',{defaultValue:'original'}))):null;}
 const root=createRoot(document.getElementById('root'));dom.window.confirm=()=>true;
 async function refresh(){await React.act(async()=>{window.dispatchEvent(new dom.window.Event('kalend:unit-changed'));await tick();});}
 async function edit(){await React.act(async()=>{const input=document.querySelector('input');input.value='edição local QA';input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});}
 try{
  await React.act(async()=>root.render(React.createElement(AuthProvider,null,React.createElement(CommercialEntry,null,React.createElement(Editor)))));await React.act(async()=>{await tick();});
  await edit();current={...base,selectedUnitId:'branch-b'};await refresh();
  assert.equal(document.querySelector('output').textContent,'main:OWNER');assert.equal(document.querySelector('input').value,'edição local QA');assert.equal(commercialClears,0);assert.ok(document.querySelector('[aria-label="Mudança de unidade em outra aba"]'));
  await React.act(async()=>{document.querySelector('button').click();await tick();});
  assert.equal(document.querySelector('output').textContent,'branch-b:OWNER');assert.equal(document.querySelector('input').value,'original');assert.equal(document.querySelector('[role=alert]'),null);
  await edit();current={...base,selectedUnitId:'branch-c'};
  await React.act(async()=>{window.dispatchEvent(new dom.window.CustomEvent('kalend:unit-selection-confirmed',{detail:{userId:'user',companyId:'company',unitId:'branch-c'}}));});await refresh();
  assert.equal(document.querySelector('output').textContent,'branch-c:OWNER');assert.equal(document.querySelector('[role=alert]'),null);
  await edit();current={...base,selectedUnitId:'branch-d',memberships:[{...base.memberships[0],role:'PROFESSIONAL'}]};await refresh();
  assert.equal(document.querySelector('output').textContent,'branch-d:PROFESSIONAL');assert.equal(document.querySelector('[role=alert]'),null);
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
