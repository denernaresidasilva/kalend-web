/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict');
const {canUse}=require('./helpers/load-ts.cjs')()('lib/capabilities.ts');
test('individual UI restrictions follow the selected tenant and never infer a missing membership',()=>{
 const profile={selectedCompanyId:'a',memberships:[{company:{id:'a'},role:'RECEPTIONIST',restrictedCapabilities:['refunds','cash_manage']},{company:{id:'b'},role:'OWNER',restrictedCapabilities:[]}]};
 assert.equal(canUse(profile,'cash_manage'),false);assert.equal(canUse(profile,'pos'),true);
 assert.equal(canUse({...profile,selectedCompanyId:'b'},'cash_manage'),true);
 assert.equal(canUse({...profile,selectedCompanyId:'foreign'},'pos'),false);
 assert.equal(canUse(null,'pos'),false);
});
