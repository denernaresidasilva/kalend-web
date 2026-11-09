/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const React=require('react');
const {JSDOM}=require('jsdom');const loader=require('./helpers/load-ts.cjs');const dom=new JSDOM('<div id="root"></div>');
for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client');const tick=()=>new Promise(r=>setTimeout(r,0));
test('financial export keeps captured unit across pages and never downloads a partial file after context rejection',async()=>{
 let profile={selectedCompanyId:'company',selectedUnitId:'unit-a',user:{id:'user'}},blob,downloads=0;const calls=[];
 dom.window.HTMLAnchorElement.prototype.click=function(){downloads++;};
 class FileURL extends URL{static createObjectURL(value){blob=value;return 'blob:qa';}static revokeObjectURL(){}}
 const report={period:{from:'2026-11-01',to:'2026-11-09',timezone:'UTC'},totals:{receivedCents:200,refundedCents:0,netReceivedCents:200,commissionPaidCents:0},receipts:[],refunds:[],payouts:[],cashSessions:[],truncated:true};
 const request=async(company,path,init,user,unit)=>{calls.push({company,path,unit,user});if(!path.includes('/entries?'))return report;
  const second=path.includes('cursor=next');if(unit==='unit-b'&&second)throw Error('Unidade mudou');
  return {entries:[{kind:'RECEIPT',id:second?'entry-2':'entry-1',at:'2026-11-01T12:00:00Z',amountCents:100,reference:second?'=QA':'QA'}],nextCursor:second?null:'next'};
 };
 const load=loader({'@/lib/api':{tenantApi:request},'@/lib/capabilities':{canUse:(_p,c)=>c==='reports'},'@/components/auth-provider':{useAuth:()=>({profile})},'./inventory-panel':{InventoryPanel:()=>null},'./operations-board':{money:v=>String(v)}},{Error,document,Blob,URL:FileURL,URLSearchParams});
 const {FinancialReport}=load('components/bookings/financial-report.tsx');const root=createRoot(document.getElementById('root'));
 async function download(){const button=[...document.querySelectorAll('button')].find(b=>b.textContent==='Exportar lançamentos CSV');assert.ok(button);await React.act(async()=>{button.click();await tick();});}
 try{
  await React.act(async()=>{root.render(React.createElement(FinancialReport));await tick();});await download();
  assert.equal(downloads,1);const csv=await blob.text();assert.match(csv,/entry-1/);assert.match(csv,/entry-2/);assert.match(csv,/'=QA/);
  assert.ok(calls.every(c=>c.unit==='unit-a'&&c.company==='company'&&c.user==='user'));
  profile={...profile,selectedUnitId:'unit-b'};
  await React.act(async()=>{root.render(React.createElement(FinancialReport));await tick();});await download();
  assert.equal(downloads,1);assert.match(document.querySelector('[role=alert]').textContent,/Unidade mudou/);
  assert.equal(calls.at(-1).unit,'unit-b');
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
