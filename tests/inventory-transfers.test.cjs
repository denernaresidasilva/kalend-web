/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict'),React=require('react'),{JSDOM}=require('jsdom'),loader=require('./helpers/load-ts.cjs');
const dom=new JSDOM('<div id="root"></div>');for(const key of ['window','document','navigator'])Object.defineProperty(globalThis,key,{configurable:true,value:key==='window'?dom.window:dom.window[key]});globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=require('react-dom/client'),tick=()=>new Promise(r=>setTimeout(r,0));
test('transfer form captures unit and reuses key after network failure; read-only users have no mutation form',async()=>{
 const calls=[];let fail=true,changed=0;
 const load=loader({'@/lib/api':{tenantApi:async(company,path,init,user,unit)=>{calls.push({company,path,init,user,unit});
 if(init){if(fail)throw Error('Falha de rede QA');return{id:'transfer'};}
 if(path.endsWith('transfer-units'))return{units:[{id:'target',name:'Filial QA'}]};return{items:[],nextCursor:null};},jsonBody:b=>({body:JSON.stringify(b)})}},{Error,FormData:dom.window.FormData,crypto:{randomUUID:()=> 'stable-key'}});
 const {InventoryTransfers}=load('components/bookings/inventory-transfers.tsx'),root=createRoot(document.getElementById('root'));
 const props={companyId:'company',userId:'user',unitId:'source',manager:true,timezone:'America/Sao_Paulo',revision:0,products:[{id:'product',name:'Material QA',unit:'UN',stockManaged:true,stockMilli:2000}],onChanged:()=>changed++};
 try{
 await React.act(async()=>{root.render(React.createElement(InventoryTransfers,props));await tick();});
 await React.act(async()=>{const d=document.querySelector('details');d.open=true;d.dispatchEvent(new dom.window.Event('toggle'));await tick();});
 const form=document.querySelector('form');assert.ok(form);form.querySelector('[name=productId]').value='product';form.querySelector('[name=targetUnitId]').value='target';form.querySelector('[name=quantity]').value='1.001';form.querySelector('[name=reason]').value='Conferência QA';form.querySelector('[name=confirmed]').checked=true;
 await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
 assert.match(document.body.textContent,/Falha de rede QA/);fail=false;
 await React.act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
 const writes=calls.filter(c=>c.init);assert.equal(writes.length,2);assert.equal(writes[0].init.body,writes[1].init.body);
 const payload=JSON.parse(writes[1].init.body);assert.equal(payload.quantityMilli,1001);assert.equal(payload.idempotencyKey,'stable-key');assert.equal(payload.confirmed,true);assert.equal(payload.sourceUnitId,undefined);assert.equal(changed,1);
 assert.ok(calls.every(c=>c.unit==='source'));
 await React.act(async()=>{root.render(React.createElement(InventoryTransfers,{...props,unitId:'other',manager:false}));await tick();});
 await React.act(async()=>{const d=document.querySelector('details');d.open=true;d.dispatchEvent(new dom.window.Event('toggle'));await tick();});
 assert.equal(document.querySelector('form'),null);assert.match(document.body.textContent,/Nenhuma transferência/);
 }finally{await React.act(async()=>root.unmount());dom.window.close();}
});
