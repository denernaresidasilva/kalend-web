import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertUnitArtifactCompatibility,readWebUnitScopeRequirement} from '../ops/unit-scope-compatibility.mjs';
test('historical additional units reject legacy API and Web artifacts even after inactivation',()=>{
 const root=mkdtempSync(join(tmpdir(),'kalend-unit-artifact-'));
 try{
  for(const kind of ['api','web']){
   const folder=join(root,kind==='api'?'dist':'.next');mkdirSync(folder);
   assert.doesNotThrow(()=>assertUnitArtifactCompatibility(root,kind,false));
   assert.throws(()=>assertUnitArtifactCompatibility(root,kind,true),/COMPATIBLE_ARTIFACT/);
   const file=join(folder,kind==='api'?'release.json':'kalend-release.json');
   writeFileSync(file,JSON.stringify({revision:'a'.repeat(40)}));
   assert.throws(()=>assertUnitArtifactCompatibility(root,kind,true),/COMPATIBLE_ARTIFACT/);
   writeFileSync(file,JSON.stringify({revision:'a'.repeat(40),unitScopeVersion:1}));
   assert.doesNotThrow(()=>assertUnitArtifactCompatibility(root,kind,true));
   writeFileSync(file,JSON.stringify({revision:'invalid',unitScopeVersion:1}));
   assert.throws(()=>assertUnitArtifactCompatibility(root,kind,true),/COMPATIBLE_ARTIFACT/);
  }
  assert.throws(()=>assertUnitArtifactCompatibility(root,'api',undefined),/MUST_BE_VERIFIED/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('Web requires protocol compatibility as soon as API attests a release',()=>{
 const unattested={status:'ok',unitScopeVersion:1,additionalUnitHistory:false,unitScopeRequired:false};
 const legacy=mkdtempSync(join(tmpdir(),'kalend-unit-web-legacy-'));
 try{
  assert.doesNotThrow(()=>assertUnitArtifactCompatibility(legacy,'web',readWebUnitScopeRequirement(unattested)));
  const attested={...unattested,unitScopeRequired:true};
  assert.throws(()=>assertUnitArtifactCompatibility(legacy,'web',readWebUnitScopeRequirement(attested)),/COMPATIBLE_ARTIFACT_REQUIRED/);
  assert.throws(()=>readWebUnitScopeRequirement({...unattested,unitScopeRequired:undefined}),/COMPATIBILITY_UNVERIFIED/);
  assert.throws(()=>readWebUnitScopeRequirement({...attested,unitScopeVersion:0}),/COMPATIBILITY_UNVERIFIED/);
 }finally{rmSync(legacy,{recursive:true,force:true});}
});
