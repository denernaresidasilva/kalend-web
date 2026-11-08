import type {AuthMe} from './contracts';
export function canUse(profile:AuthMe|null,capability:string){
 const member=profile?.memberships.find(m=>m.company.id===profile.selectedCompanyId);
 return !!member && (member.role==='OWNER'||!(member.restrictedCapabilities??[]).includes(capability));
}
