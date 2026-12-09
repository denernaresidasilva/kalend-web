import { assertUnitArtifactCompatibility, readWebUnitScopeRequirement } from './unit-scope-compatibility.mjs';
const [target,kind]=process.argv.slice(2);
if(kind!=='web')throw Error('WEB_ARTIFACT_REQUIRED');
const response=await fetch('https://api-dev.kalend.tech/health',{signal:AbortSignal.timeout(5000),redirect:'error'});
if(!response.ok)throw Error('DEV_API_COMPATIBILITY_UNAVAILABLE');
assertUnitArtifactCompatibility(target,kind,readWebUnitScopeRequirement(await response.json()));
console.log('DEV_UNIT_SCOPE_ARTIFACT_COMPATIBILITY_VERIFIED');
