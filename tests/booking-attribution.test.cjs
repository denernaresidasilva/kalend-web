/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test'),assert=require('node:assert/strict'),{bookingAttribution}=require('./helpers/load-ts.cjs')({}, {URLSearchParams})('lib/booking-attribution.ts');
test('campaign attribution is explicit, company-code based, bounded and independent from marketing opt-in',()=>{
 const query='?campaign='+'a'.repeat(32)+'&utm_source=google&utm_medium=cpc&utm_campaign=novembro&utm_content='+('x'.repeat(150));
 assert.equal(bookingAttribution(query,false),undefined);assert.equal(bookingAttribution('?campaign=foreign',true),undefined);
 const result=bookingAttribution(query,true);assert.equal(result.code,'a'.repeat(32));assert.equal(result.utmSource,'google');assert.equal(result.utmContent.length,100);assert.equal(result.consent,true);
 assert.equal(bookingAttribution('?campaign='+'a'.repeat(32)+'&utm_source=%00unsafe',true).utmSource,undefined);
});
