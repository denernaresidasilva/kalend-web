"use client";
import {TeamUnitAccess} from "./team-unit-access";
import {TeamMembershipControl} from "./team-membership-control";
import {TeamInvitationsPanel} from "./team-invitations-panel";
import {useEffect,useState} from "react";
import {useAuth} from "./auth-provider";
import {tenantApi,jsonBody} from "@/lib/api";
type Member={id:string;role:string;isActive:boolean;restrictedCapabilities:string[];user:{id:string;name:string;email:string}};
type Page={members:Member[];capabilities:Record<string,string>;nextCursor:string|null};
export function TeamPanel(){
 const {profile,loading}=useAuth(),member=profile?.memberships.find(m=>m.company.id===profile.selectedCompanyId);
 if(loading)return <p role="status">Verificando acesso…</p>;
 if(!profile||member?.role!=="OWNER")return <p>Apenas o proprietário pode configurar as permissões da equipe.</p>;
 return <TeamContent key={member.company.id+":"+profile.user.id} companyId={member.company.id} userId={profile.user.id}/>;
}
function TeamContent({companyId,userId}:{companyId:string;userId:string}){
 const [page,setPage]=useState<Page|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{let live=true;void tenantApi<Page>(companyId,"/team",undefined,userId).then(p=>{if(live)setPage(p);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[companyId,userId]);
 async function save(member:Member,form:HTMLFormElement){
  if(!page||busy)return;setBusy(member.id);setError("");setNotice("");
  const fields=new FormData(form),allowed=fields.getAll("allowed"),restrictedCapabilities=Object.keys(page.capabilities).filter(c=>!allowed.includes(c));
  try{await tenantApi(companyId,`/team/${member.id}/restrictions`,{method:"POST",...jsonBody({restrictedCapabilities,reason:fields.get("reason")})},userId);setPage({...page,members:page.members.map(m=>m.id===member.id?{...m,restrictedCapabilities}:m)});setNotice("Permissões atualizadas e registradas na auditoria.");}catch(e){setError(e instanceof Error?e.message:"Falha ao atualizar permissões.");}finally{setBusy("");}
 }
 async function more(){if(!page?.nextCursor||busy)return;setBusy("page");try{const next=await tenantApi<Page>(companyId,`/team?cursor=${page.nextCursor}`,undefined,userId);setPage({...next,members:[...page.members,...next.members]});}catch(e){setError(e instanceof Error?e.message:"Falha ao carregar equipe.");}finally{setBusy("");}}
 return <section className="k-ops-page"><h1>Permissões da equipe</h1><p>Estas opções reduzem os direitos do papel. Marcar uma opção não concede permissões que o papel não possui. Acesso ao caixa permite consultar o estado; abertura e fechamento têm controle separado.</p>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!page&&!error&&<p role="status">Carregando equipe…</p>}{page&&<TeamInvitationsPanel companyId={companyId} userId={userId} capabilities={page.capabilities}/ >}{page?.members.map(member=><article className="k-card" key={member.id}><h2>{member.user.name}</h2><p>{member.role} · {member.isActive?"Ativo":"Inativo"}</p>{member.role==="OWNER"?<p>O proprietário mantém os direitos de administração.</p>:<form className="k-ops-form" key={member.id+member.restrictedCapabilities.join(",")} onSubmit={e=>{e.preventDefault();void save(member,e.currentTarget);}}><fieldset><legend>Operações permitidas pelo papel</legend>{Object.entries(page.capabilities).map(([code,label])=><div className="k-ops-days" key={code}><label><input type="checkbox" name="allowed" value={code} defaultChecked={!member.restrictedCapabilities.includes(code)}/>{label}</label></div>)}</fieldset><label>Motivo<select aria-label="Motivo" name="reason" defaultValue="ACCESS_REVIEW"><option value="ACCESS_REVIEW">Revisão de acesso</option><option value="STAFF_RESPONSIBILITY_CHANGE">Mudança de responsabilidade</option><option value="SECURITY_INCIDENT">Incidente de segurança</option><option value="CORRECTION">Correção de configuração</option></select></label><button className="k-button-primary" disabled={!!busy}>Salvar permissões de {member.user.name}</button></form>}<TeamUnitAccess key={member.id+":units"} companyId={companyId} userId={userId} member={member}/><TeamMembershipControl key={member.id+":"+member.isActive} companyId={companyId} userId={userId} member={member} onChanged={active=>{setPage({...page,members:page.members.map(m=>m.id===member.id?{...m,isActive:active}:m)});setNotice("Estado do vínculo atualizado e registrado na auditoria.");}}/></article>)}{page?.nextCursor&&<button disabled={!!busy} onClick={()=>void more()}>Carregar mais membros</button>}</section>;
}
