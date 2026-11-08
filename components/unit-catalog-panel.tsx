"use client";
import {useEffect,useState} from "react";
import {tenantApi,jsonBody} from "@/lib/api";
type Kind="SERVICE"|"PROFESSIONAL";
type RecordLink={id:string;name:string;active:boolean;assigned:boolean};
type CatalogPage={records:RecordLink[];nextCursor:string|null};
export function UnitCatalogPanel({companyId,userId,unitId,unitName}:{companyId:string;userId:string;unitId:string;unitName:string}){
 const [kind,setKind]=useState<Kind>("SERVICE"),[open,setOpen]=useState(false);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Gerenciar vínculos de {unitName}</summary>{open&&<section aria-label={`Vínculos de ${unitName}`}><h3>Serviços e profissionais de {unitName}</h3><p>Os vínculos definem o catálogo desta unidade. Alterá-los preserva os cadastros e o histórico. Uma unidade em preparação continua indisponível para agendamentos.</p><label htmlFor={"unit-catalog-kind-"+unitId}>Tipo de vínculo de {unitName}</label><select id={"unit-catalog-kind-"+unitId} value={kind} onChange={e=>setKind(e.target.value as Kind)}><option value="SERVICE">Serviços</option><option value="PROFESSIONAL">Profissionais</option></select><CatalogContent key={companyId+":"+userId+":"+unitId+":"+kind} companyId={companyId} userId={userId} unitId={unitId} kind={kind}/></section>}</details>;
}
function CatalogContent({companyId,userId,unitId,kind}:{companyId:string;userId:string;unitId:string;kind:Kind}){
 const [page,setPage]=useState<CatalogPage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const path=`/units/${unitId}/catalog?kind=${kind}`;
 useEffect(()=>{let live=true;void tenantApi<CatalogPage>(companyId,path,undefined,userId).then(p=>{if(live)setPage(p);}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Não foi possível carregar os vínculos.");});return()=>{live=false;};},[companyId,path,userId]);
 async function toggle(row:RecordLink){if(busy)return;setBusy(true);setError("");setNotice("");setPage(p=>p?{...p,records:p.records.map(r=>r.id===row.id?{...r,assigned:!row.assigned}:r)}:p);try{
  const result=await tenantApi<{recordId:string;assigned:boolean}>(companyId,`/units/${unitId}/catalog`,{method:"POST",...jsonBody({kind,recordId:row.id,enabled:!row.assigned,expectedAssigned:row.assigned})},userId);
  setPage(p=>p?{...p,records:p.records.map(r=>r.id===result.recordId?{...r,assigned:result.assigned}:r)}:p);setNotice("Vínculo atualizado e registrado na auditoria.");
 }catch(e){setPage(p=>p?{...p,records:p.records.map(r=>r.id===row.id?{...r,assigned:row.assigned}:r)}:p);setError(e instanceof Error?e.message:"Não foi possível alterar o vínculo. Atualize a lista antes de tentar novamente.");}finally{setBusy(false);}}
 async function more(){if(!page?.nextCursor||busy)return;setBusy(true);setError("");try{const next=await tenantApi<CatalogPage>(companyId,path+"&cursor="+encodeURIComponent(page.nextCursor),undefined,userId);setPage(p=>p?{...next,records:[...p.records,...next.records.filter(r=>!p.records.some(old=>old.id===r.id))]}:next);}catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar mais vínculos.");}finally{setBusy(false);}}
 return <div aria-busy={busy}>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!page&&!error&&<p role="status">Carregando vínculos…</p>}{page?.records.length===0&&<p>Nenhum cadastro encontrado.</p>}{page?.records.map(row=><p key={row.id}><label><input type="checkbox" checked={row.assigned} disabled={busy} onChange={()=>void toggle(row)}/>{row.name}{!row.active?" (cadastro inativo)":""}</label></p>)}{page?.nextCursor&&<button disabled={busy} onClick={()=>void more()}>Carregar mais vínculos</button>}</div>;
}
