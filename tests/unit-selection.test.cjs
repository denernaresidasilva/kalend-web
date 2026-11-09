/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const loader=require('./helpers/load-ts.cjs');
function fixture(){
 const state={unit:null,user:'user',company:'company',pending:0,locked:false,notifications:0,calls:[],wrongContext:false,wrongVerification:false};
 const main={id:'main-id',name:'Principal',isDefault:true,active:true},branch={id:'branch-id',name:'Filial QA',isDefault:false,active:true};
 const profile={user:{id:'user'},selectedCompanyId:'company',selectedUnitId:null};
 class ApiError extends Error{constructor(status,_issue,code){super(code);this.status=status;}}
 const api=async(path,init)=>{assert.equal(state.locked,true);state.calls.push({path,init});
  if(path==='/auth/me')return {user:{id:state.wrongVerification&&state.unit==='branch-id'?'other-user':state.user},selectedCompanyId:state.company,selectedUnitId:state.unit};
  if(init){state.unit=JSON.parse(init.body).unitId==='main-id'?null:JSON.parse(init.body).unitId;}
  return {companyId:state.wrongContext?'other-company':state.company,selectedUnit:state.unit?branch:main,availableUnits:[main,branch]};
 };
 const load=loader({'./api':{api,ApiError,jsonBody:b=>({body:JSON.stringify(b)}),unitChanged:()=>state.notifications++,withTenantLock:async work=>{state.locked=true;try{return await work();}finally{state.locked=false;}}},'./pwa-update':{pendingMutations:()=>state.pending}},{Error});
 return {state,profile,...load('lib/unit-selection.ts')};
}
test('unit selection serializes verified identity/context and posts only the authorized unit',async()=>{
 const f=fixture();assert.equal((await f.unitContext(f.profile)).selectedUnit.isDefault,true);
 const result=await f.selectUnit(f.profile,'branch-id');assert.equal(result.selectedUnit.id,'branch-id');assert.equal(f.state.notifications,1);
 const posts=f.state.calls.filter(c=>c.init);assert.equal(posts.length,1);assert.deepEqual(JSON.parse(posts[0].init.body),{companyId:'company',unitId:'branch-id'});
 await assert.rejects(f.selectUnit(f.profile,'main-id'),e=>e.status===409);assert.equal(f.state.calls.filter(c=>c.init).length,1);
});
test('unit selection refuses pending work, foreign units and changed company before mutation',async()=>{
 const f=fixture();f.state.pending=1;await assert.rejects(f.selectUnit(f.profile,'branch-id'),/Aguarde/);assert.equal(f.state.calls.length,0);
 f.state.pending=0;await assert.rejects(f.selectUnit(f.profile,'foreign'),/autorizada/);
 f.state.company='other-company';await assert.rejects(f.selectUnit(f.profile,'branch-id'),/empresa/);
 assert.equal(f.state.calls.filter(c=>c.init).length,0);
});
test('failed post verification still notifies tabs and does not report a successful selection',async()=>{
 const f=fixture();f.state.wrongVerification=true;await assert.rejects(f.selectUnit(f.profile,'branch-id'),/confirmar/);assert.equal(f.state.notifications,1);
});
test('unit context rejects a foreign response and redundant selection does not write',async()=>{
 const f=fixture();await f.selectUnit(f.profile,'main-id');assert.equal(f.state.calls.filter(c=>c.init).length,0);assert.equal(f.state.notifications,0);
 f.state.wrongContext=true;await assert.rejects(f.unitContext(f.profile),/empresa/);
});
