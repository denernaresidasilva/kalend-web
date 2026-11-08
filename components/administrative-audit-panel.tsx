"use client";
import {useEffect,useState} from "react";
import {api} from "@/lib/api";
type Entry={id:string;actorId:string;companyId:string|null;entityType:string;entityId:string;action:string;detail:Record<string,unknown>;createdAt:string};
type Page={entries:Entry[];nextCursor:string|null};
export function AdministrativeAuditPanel(){
 const [page,setPage]=useState<Page|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;void api<Page>("/administrative-audit").then(p=>{if(live)setPage(p);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[]);
 async function more(){if(!page?.nextCursor||busy)return;setBusy(true);setError("");try{const next=await api<Page>(`/administrative-audit?cursor=${page.nextCursor}`);setPage({...next,entries:[...page.entries,...next.entries]});}catch(e){setError(e instanceof Error?e.message:"Falha ao carregar auditoria.");}finally{setBusy(false);}}
 return <main className="k-ops-page"><h1>Auditoria administrativa</h1><p>Histórico imutável de alterações administrativas e permissões. Datas em UTC. Contatos, senhas e tokens não são armazenados neste histórico.</p>{error&&<p role="alert">{error}</p>}{!page&&!error&&<p role="status">Carregando auditoria…</p>}{page?.entries.length===0&&<p>Nenhuma alteração registrada neste histórico.</p>}{page?.entries.map(entry=><article className="k-card" key={entry.id}><h2>{entry.action}</h2><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toISOString()}</time><dl><dt>Ator</dt><dd style={{overflowWrap:"anywhere"}}>{entry.actorId}</dd><dt>Registro</dt><dd style={{overflowWrap:"anywhere"}}>{entry.entityType} · {entry.entityId}</dd><dt>Empresa</dt><dd style={{overflowWrap:"anywhere"}}>{entry.companyId??"Administração global"}</dd></dl><details><summary>Metadados da alteração</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(entry.detail,null,2)}</pre></details></article>)}{page?.nextCursor&&<button disabled={busy} onClick={()=>void more()}>Carregar mais eventos</button>}</main>;
}
