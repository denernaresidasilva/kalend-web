import {api,ApiError,jsonBody,unitChanged,withTenantLock} from './api';
import {pendingMutations} from './pwa-update';
import type {AuthMe} from './contracts';
export type OperationalUnit={id:string;name:string;slug:string;isDefault:boolean;active:boolean};
export type UnitContext={companyId:string;selectedUnit:OperationalUnit|null;availableUnits:OperationalUnit[]};
export async function unitContext(profile:AuthMe):Promise<UnitContext>{
 return withTenantLock(async()=>{
  const current=await api<AuthMe>('/auth/me');
  if(current.user.id!==profile.user.id||!profile.selectedCompanyId||current.selectedCompanyId!==profile.selectedCompanyId)throw Error('A sessão ou a empresa mudou. Atualize a página.');
  const result=await api<UnitContext>('/auth/unit');
  if(result.companyId!==profile.selectedCompanyId)throw Error('A empresa selecionada mudou. Atualize a página.');
  if((current.selectedUnitId??null)!==(profile.selectedUnitId??null)){unitChanged();throw new ApiError(409,undefined,'UNIT_CONTEXT_CHANGED');}
  return result;
 });
}
export async function selectUnit(profile:AuthMe,unitId:string):Promise<UnitContext>{
 let attempted=false;
 try{return await withTenantLock(async()=>{
  if(pendingMutations())throw Error('Aguarde o término da operação em andamento antes de trocar de unidade.');
  const current=await api<AuthMe>('/auth/me');
  if(current.user.id!==profile.user.id||!profile.selectedCompanyId||current.selectedCompanyId!==profile.selectedCompanyId)throw Error('A sessão ou a empresa mudou. Atualize a página.');
  if((current.selectedUnitId??null)!==(profile.selectedUnitId??null)){unitChanged();throw new ApiError(409,undefined,'UNIT_CONTEXT_CHANGED');}
  const context=await api<UnitContext>('/auth/unit'),target=context.availableUnits.find(u=>u.id===unitId);
  if(context.companyId!==profile.selectedCompanyId||!target)throw Error('Escolha uma unidade autorizada.');
  if(context.selectedUnit?.id===unitId)return context;
  if(pendingMutations())throw Error('Aguarde o término da operação em andamento antes de trocar de unidade.');
  attempted=true;
  const selected=await api<UnitContext>('/auth/unit',{method:'POST',...jsonBody({companyId:profile.selectedCompanyId,unitId})});
  const verified=await api<AuthMe>('/auth/me');
  if(selected.companyId!==profile.selectedCompanyId||selected.selectedUnit?.id!==unitId||verified.user.id!==profile.user.id||verified.selectedCompanyId!==profile.selectedCompanyId||(verified.selectedUnitId??null)!==(target.isDefault?null:unitId))throw Error('Não foi possível confirmar a unidade na sessão. Atualize a página.');
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('kalend:unit-selection-confirmed',{detail:{userId:profile.user.id,companyId:profile.selectedCompanyId,unitId:target.isDefault?null:unitId}}));
  return selected;
 });}finally{if(attempted)unitChanged();}
}
