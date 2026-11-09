/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict'),React=require('react'),{JSDOM}=require('jsdom'),loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client'),tick=()=>new Promise(r=>setTimeout(r,0));
test('authorized consolidation is lazy, captures period/unit and discards late data after filters change',async()=>{
 const calls=[],pending=[];
 const load=loader({'@/lib/api':{tenantApi:(company,path,init,user,unit)=>{calls.push({company,path,init,user,unit});return new Promise(resolve=>pending.push(resolve));}},'@/lib/money':{money:v=>'R$ '+v}},{URLSearchParams});
 const {ConsolidatedIntelligence}=load('components/consolidated-intelligence.tsx'),root=createRoot(document.getElementById('root'));
 const props={companyId:'company',userId:'user',unitId:'branch',from:'2026-11-01',to:'2026-11-09'};
 const data=name=>({scope:'CURRENT_AUTHORIZED_UNITS',totals:{receivedCents:100,refundedCents:0,netCashFlowCents:100},operational:{total:{valueCents:100,contributionCents:80},completedSales:1,limitations:[]},units:[{id:'main',name,active:true,financial:{receivedCents:100,refundedCents:0,commissionPaidCents:0,expensesPaidCents:0,netCashFlowCents:100},operational:{contributionCents:80,completedSales:1}}],limitations:[]});
 try{
 await React.act(async()=>{root.render(React.createElement(ConsolidatedIntelligence,props));await tick();});assert.equal(calls.length,0);
 await React.act(async()=>{const d=document.querySelector('details');d.open=true;d.dispatchEvent(new dom.window.Event('toggle'));await tick();});
 assert.equal(calls.length,1);assert.equal(calls[0].unit,'branch');assert.match(calls[0].path,/from=2026-11-01/);
 await React.act(async()=>{root.render(React.createElement(ConsolidatedIntelligence,{...props,to:'2026-11-10'}));await tick();});
 await React.act(async()=>{pending[0](data('Resultado antigo QA'));await tick();});assert.doesNotMatch(document.body.textContent,/Resultado antigo QA/);
 await React.act(async()=>{pending[1](data('Unidade autorizada QA'));await tick();});
 assert.match(document.body.textContent,/Unidade autorizada QA/);assert.equal(document.querySelector('form'),null);assert.equal(calls[1].unit,'branch');assert.match(calls[1].path,/to=2026-11-10/);
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
