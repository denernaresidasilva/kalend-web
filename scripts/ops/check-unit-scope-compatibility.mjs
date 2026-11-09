import { assertUnitArtifactCompatibility } from './unit-scope-compatibility.mjs';
const [target,kind]=process.argv.slice(2);
if(kind!=='web')throw Error('WEB_ARTIFACT_REQUIRED');
const response=await fetch('https://api-dev.kalend.tech/health',{signal:AbortSignal.timeout(5000),redirect:'error'});
if(!response.ok)throw Error('DEV_API_COMPATIBILITY_UNAVAILABLE');
const health=await response.json();
if(health.status!=='ok'||health.unitScopeVersion!==1||typeof health.additionalUnitHistory!=='boolean')throw Error('DEV_API_COMPATIBILITY_UNVERIFIED');
assertUnitArtifactCompatibility(target,kind,health.additionalUnitHistory);
console.log('DEV_UNIT_SCOPE_ARTIFACT_COMPATIBILITY_VERIFIED');
