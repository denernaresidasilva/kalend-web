/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const loader = require('./helpers/load-ts.cjs');
const { companyDate, companyDateTime } = loader()('lib/company-time.ts');
for (const role of ['OWNER','PROFESSIONAL','RECEPTIONIST','CLIENT']) {
 test(`${role}: company date/time stays consistent at the UTC day boundary and DST`, () => {
  assert.equal(companyDate('America/Sao_Paulo',new Date('2026-11-07T01:30:00Z')),'2026-11-06');
  assert.match(companyDateTime('2026-11-07T01:30:00Z','America/Sao_Paulo'),/06\/11\/2026.*22:30/);
  assert.match(companyDateTime('2026-03-08T06:30:00Z','America/New_York'),/01:30/);
  assert.match(companyDateTime('2026-03-08T07:30:00Z','America/New_York'),/03:30/);
 });
}

test('business timestamps do not depend on the browser/process timezone', () => {
 const {spawnSync}=require('node:child_process');
 const code="const f=require('./tests/helpers/load-ts.cjs')()('lib/company-time.ts');process.stdout.write(f.companyDateTime('2026-11-07T01:30:00Z','America/Sao_Paulo'));";
 const outputs=['UTC','Asia/Tokyo','America/Los_Angeles'].map(TZ=>{const r=spawnSync(process.execPath,['-e',code],{encoding:'utf8',env:{...process.env,TZ}});assert.equal(r.status,0,r.stderr);return r.stdout;});
 assert.equal(new Set(outputs).size,1);assert.match(outputs[0],/06\/11\/2026.*22:30/);
});
