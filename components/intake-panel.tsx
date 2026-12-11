"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useAuth} from "./auth-provider";
import {tenantApi,jsonBody} from "@/lib/api";
import {canUse} from "@/lib/capabilities";
import {companyDateTime} from "@/lib/company-time";
type Field={id:string;label:string;type:"TEXT"|"BOOLEAN"|"CHOICE"|"DATE";required:boolean;options?:string[]};
type Definition={schemaVersion?:1;title:string;fields:Field[];consentText:string;retentionDays:number};
type Form={id:string;name:string;active:boolean;currentVersion:number;definition:Definition;definitionDigest:string};
type Assignment={id:string;requestId:string;title:string;version:number;active:boolean;response:{id:string;acceptedAt:string;expiresAt:string;access:{professionalConsent:boolean}|null}|null};
type Detail={id:string;version:number;definition:Definition;definitionDigest:string;active:boolean;response:{id:string}|null};
type PrivateAttachment={name:string;base64:string};
type Viewed={attachment?:PrivateAttachment;id:string;definition:Definition;answers:Record<string,string|boolean>;acceptedAt:string;expiresAt:string;professionalConsent:boolean;signatureEvidence:{kind:string;version:number;verified:boolean;formVersion:number;definitionDigest:string;contentDigest:string}|null};
type Booking={id:string;status:string;customer:{name:string};items:Array<{serviceName:string;startsAt:string}>};
export function IntakePanel(){const {profile,loading}=useAuth(),member=profile?.memberships.find(m=>m.company.id===profile.selectedCompanyId);if(loading)return <p role="status">Verificando acesso…</p>;if(!profile||!member||!["OWNER","ADMIN","PROFESSIONAL","CLIENT"].includes(member.role)||!canUse(profile,"sensitive_data"))return <p>Acesso não autorizado aos formulários sensíveis.</p>;return <Content key={member.company.id+profile.user.id+member.role+":"+(profile.selectedUnitId??"main")} companyId={member.company.id} userId={profile.user.id} unitId={profile.selectedUnitId??null} timezone={member.company.timezone??"America/Sao_Paulo"} role={member.role}/>;}
function Content({companyId,userId,unitId,timezone,role}:{companyId:string;userId:string;unitId:string|null;timezone:string;role:string}){
 const [assignments,setAssignments]=useState<Assignment[]>([]),[next,setNext]=useState<string|null>(null),[forms,setForms]=useState<Form[]>([]),[bookings,setBookings]=useState<Booking[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loaded,setLoaded]=useState(false),[editing,setEditing]=useState<Form|null>(null),[editorGeneration,setEditorGeneration]=useState(0),[detail,setDetail]=useState<Detail|null>(null),[viewed,setViewed]=useState<Viewed|null>(null);const manager=["OWNER","ADMIN"].includes(role),staff=role!=="CLIENT",keys=useRef(new Map<string,string>());
 const reload=useCallback(async()=>{const [a,f,b]=await Promise.allSettled([tenantApi<{assignments:Assignment[];nextCursor:string|null}>(companyId,"/intake/assignments",undefined,userId,unitId),staff?tenantApi<{forms:Form[]}>(companyId,"/intake/forms",undefined,userId,unitId):Promise.resolve({forms:[]}),staff?tenantApi<Booking[]>(companyId,"/booking/requests",undefined,userId,unitId):Promise.resolve([])]);if(a.status==="rejected")throw a.reason;setAssignments(a.value.assignments);setNext(a.value.nextCursor);setLoaded(true);if(f.status==="fulfilled")setForms(f.value.forms);else setNotice(f.reason instanceof Error?f.reason.message:"Configuração de formulários indisponível.");if(b.status==="fulfilled")setBookings(b.value.filter(x=>x.status==="CONFIRMED"));},[companyId,userId,unitId,staff]);
 useEffect(()=>{let live=true;const timer=setTimeout(()=>{if(live)void reload().catch(e=>{if(live)setError(e.message);});},0);return()=>{live=false;clearTimeout(timer);};},[reload]);
 async function mutate(path:string,body:Record<string,unknown>,identity=false){if(busy)return false;setBusy(true);setError("");const signature=path+JSON.stringify(body),id=keys.current.get(signature)??crypto.randomUUID();if(identity)keys.current.set(signature,id);try{await tenantApi(companyId,path,{method:"POST",...jsonBody({...body,...(identity?{id}:{})})},userId,unitId);await reload();keys.current.delete(signature);setNotice("Registro preservado com a versão e as autorizações informadas.");return true;}catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir o registro.");return false;}finally{setBusy(false);}}
 async function loadDetail(id:string){if(busy)return;setBusy(true);setError("");setViewed(null);try{setDetail(await tenantApi<Detail>(companyId,`/intake/assignments/${id}`,undefined,userId,unitId));}catch(e){setError(e instanceof Error?e.message:"Formulário indisponível.");}finally{setBusy(false);}}
 async function view(id:string){if(busy)return;setBusy(true);setError("");setDetail(null);setViewed(null);try{setViewed(await tenantApi<Viewed>(companyId,`/intake/responses/${id}/view`,{method:"POST",...jsonBody({})},userId,unitId));}catch(e){setError(e instanceof Error?e.message:"Conteúdo indisponível.");}finally{setBusy(false);}}
 async function more(){if(!next||busy)return;setBusy(true);try{const page=await tenantApi<{assignments:Assignment[];nextCursor:string|null}>(companyId,"/intake/assignments?"+new URLSearchParams({cursor:next}),undefined,userId,unitId);setAssignments(a=>[...a,...page.assignments]);setNext(page.nextCursor);}catch(e){setError(e instanceof Error?e.message:"Falha na consulta.");}finally{setBusy(false);}}
 return <main className="k-ops-page"><Link href="/conta">← Minha conta</Link><h1>Anamnese e formulários privados</h1><p>Respostas privadas, acesso por vínculo e autorização, versões preservadas e disponibilidade limitada ao prazo informado pelo estabelecimento. O aceite autenticado não utiliza certificado digital.</p><Link href="/conta/privacidade/formularios">Meus documentos e autorizações</Link>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!loaded&&!error&&<p role="status">Carregando formulários…</p>}{manager&&<details open={!!editing}><summary>{editing?"Nova versão de "+editing.name:"Criar formulário"}</summary><FormEditor key={(editing?editing.id+editing.currentVersion:"new")+editorGeneration} initial={editing} busy={busy} onCancel={()=>setEditing(null)} onSave={async d=>{const ok=await mutate(editing?`/intake/forms/${editing.id}/revisions`:"/intake/forms",editing?{expectedVersion:editing.currentVersion,definition:d}:{definition:d},!editing);if(ok){setEditing(null);setEditorGeneration(g=>g+1);}return ok;}}/></details>}{staff&&<><h2>Modelos de formulário</h2>{forms.map(f=><article className="k-card" key={f.id} style={{overflowWrap:"anywhere"}}><h3>{f.name}</h3><p>Versão {f.currentVersion} · {f.active?"Ativo":"Inativo"} · Conteúdo disponível por {f.definition.retentionDays} dias após o envio.</p>{manager&&<><button disabled={busy} onClick={()=>setEditing(f)}>Criar nova versão de {f.name}</button><button disabled={busy} onClick={()=>void mutate(`/intake/forms/${f.id}/state`,{active:!f.active})}>{f.active?"Desativar":"Ativar"} {f.name}</button></>}</article>)}{forms.some(f=>f.active)&&<form className="k-ops-form" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void mutate("/intake/assignments",{formId:d.get("formId"),requestId:d.get("requestId")},true);}}><h2>Atribuir formulário ao agendamento</h2><p>O cliente precisa ter ativado sua conta. A lista usa as solicitações recentes disponíveis na agenda.</p><label>Formulário<select name="formId" aria-label="Formulário" required defaultValue=""><option value="" disabled>Selecione</option>{forms.filter(f=>f.active).map(f=><option key={f.id} value={f.id}>{f.name} · versão {f.currentVersion}</option>)}</select></label><label>Agendamento confirmado<select name="requestId" aria-label="Agendamento confirmado" required defaultValue=""><option value="" disabled>Selecione</option>{bookings.map(b=><option key={b.id} value={b.id}>{b.customer.name} · {b.items[0]?companyDateTime(b.items[0].startsAt,timezone):b.id.slice(0,8)}</option>)}</select></label><button disabled={busy}>Atribuir formulário</button></form>}</>}<h2>Histórico de formulários atribuídos</h2>{loaded&&assignments.length===0&&<p>Nenhum formulário atribuído.</p>}{assignments.map(a=><article className="k-card" key={a.id} style={{overflowWrap:"anywhere"}}><h3>{a.title}</h3><p>Versão {a.version} · {a.response?"Respondido":"Aguardando resposta"}</p>{a.response?<><p>Conteúdo disponível até {companyDateTime(a.response.expiresAt,timezone)}.</p><button disabled={busy} onClick={()=>void view(a.response!.id)}>Consultar resposta de {a.title}</button>{role==="CLIENT"&&!a.response.access?.professionalConsent&&<form onSubmit={e=>{e.preventDefault();void mutate(`/intake/responses/${a.response!.id}/sharing`,{professionalConsent:true});}}><label><input type="checkbox" required/>Autorizo os profissionais atualmente designados a este agendamento a consultar esta resposta.</label><button disabled={busy}>Autorizar profissionais atuais</button></form>}</>:role==="CLIENT"&&a.active?<button disabled={busy} onClick={()=>void loadDetail(a.id)}>Preencher {a.title}</button>:!a.active&&<p>Formulário desativado para novos envios.</p>}</article>)}{next&&<button disabled={busy} onClick={()=>void more()}>Carregar histórico anterior</button>}{detail&&!detail.response&&role==="CLIENT"&&<AnswerForm key={detail.id} detail={detail} busy={busy} onCancel={()=>setDetail(null)} onSave={async body=>{if(await mutate(`/intake/assignments/${detail.id}/responses`,body))setDetail(null);}}/>}{viewed&&<section className="k-card" aria-label="Resposta privada"><h2>{viewed.definition.title}</h2><p>Resposta aceita em {companyDateTime(viewed.acceptedAt,timezone)}.</p>{viewed.signatureEvidence&&<p role="status">Aceite eletrônico interno v{viewed.signatureEvidence.version} verificado · revisão {viewed.signatureEvidence.formVersion} · digest {viewed.signatureEvidence.contentDigest.slice(0,16)}… · sem certificado ICP-Brasil.</p>}<dl>{viewed.definition.fields.map(f=><div key={f.id}><dt>{f.label}</dt><dd style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{typeof viewed.answers[f.id]==="boolean"?(viewed.answers[f.id]?"Sim":"Não"):String(viewed.answers[f.id]??"Não informado")}</dd></div>)}</dl>{viewed.attachment&&<AttachmentDownload attachment={viewed.attachment}/>}<button onClick={()=>setViewed(null)}>Fechar conteúdo privado</button></section>}</main>;
}
function FormEditor({initial,busy,onCancel,onSave}:{initial:Form|null;busy:boolean;onCancel:()=>void;onSave:(d:Definition)=>Promise<boolean>}){const [fields,setFields]=useState<Field[]>(initial?.definition.fields??[]);const types={TEXT:"Texto",BOOLEAN:"Sim ou não",CHOICE:"Escolha única",DATE:"Data"};return <form className="k-ops-form" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void onSave({title:String(d.get("title")),consentText:String(d.get("consentText")),retentionDays:Number(d.get("retentionDays")),fields:fields.map(f=>f.type==="CHOICE"?{...f,options:f.options?.map(o=>o.trim()).filter(Boolean)}:f)});}}><p>Use apenas perguntas e instruções gerais no modelo. As respostas dos clientes pertencem ao formulário privado de cada agendamento. Novos modelos ficam inativos até serem conferidos e ativados.</p><label>Título do formulário<input name="title" required maxLength={120} defaultValue={initial?.definition.title}/></label><label>Finalidade e texto de consentimento<textarea name="consentText" required maxLength={5000} defaultValue={initial?.definition.consentText}/></label><label>Prazo de disponibilidade do conteúdo em dias<input name="retentionDays" type="number" required min="1" max="3650" defaultValue={initial?.definition.retentionDays}/></label>{fields.map((f,index)=><fieldset key={f.id} style={{minWidth:0}}><legend>Pergunta {index+1}</legend><label>Enunciado da pergunta<input value={f.label} required maxLength={120} onChange={e=>setFields(all=>all.map(x=>x.id===f.id?{...x,label:e.target.value}:x))}/></label><label>Tipo da pergunta<select aria-label={"Tipo da pergunta "+(index+1)} value={f.type} onChange={e=>setFields(all=>all.map(x=>x.id===f.id?{id:x.id,label:x.label,type:e.target.value as Field["type"],required:x.required,...(e.target.value==="CHOICE"?{options:[]}: {})}:x))}>{Object.entries(types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label><input type="checkbox" checked={f.required} onChange={e=>setFields(all=>all.map(x=>x.id===f.id?{...x,required:e.target.checked}:x))}/>Resposta obrigatória</label>{f.type==="CHOICE"&&<label>Opções, uma por linha<textarea value={f.options?.join("\n")??""} required onChange={e=>setFields(all=>all.map(x=>x.id===f.id?{...x,options:e.target.value.split("\n")}:x))}/></label>}<button type="button" disabled={busy} onClick={()=>setFields(all=>all.filter(x=>x.id!==f.id))}>Remover pergunta {index+1}</button></fieldset>)}<button type="button" disabled={busy||fields.length>=30} onClick={()=>setFields(all=>[...all,{id:"f_"+crypto.randomUUID().replaceAll("-","").slice(0,12),label:"",type:"TEXT",required:true}])}>Adicionar pergunta</button><button disabled={busy||!fields.length}>{initial?"Salvar nova versão":"Salvar modelo inativo"}</button>{initial&&<button type="button" disabled={busy} onClick={onCancel}>Cancelar edição</button>}</form>;}
function AttachmentDownload({attachment}:{attachment:PrivateAttachment}){
  function download(){
    const content=Uint8Array.from(atob(attachment.base64),byte=>byte.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([content],{type:"application/octet-stream"}));
    const link=document.createElement("a");
    link.href=url;
    link.download=attachment.name;
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <button type="button" onClick={download}>Baixar {attachment.name}</button>;
}

function AnswerForm({detail:d,busy,onCancel,onSave}:{detail:Detail;busy:boolean;onCancel:()=>void;onSave:(body:Record<string,unknown>)=>Promise<void>}){
  const [reading,setReading]=useState(false),[fileError,setFileError]=useState("");
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||reading)return;
    const fields=new FormData(event.currentTarget),answers:Record<string,string|boolean>={};
    for(const field of d.definition.fields){
      const value=String(fields.get(field.id)??"");
      if(value!=="")answers[field.id]=field.type==="BOOLEAN"?value==="true":value;
    }
    setFileError("");
    setReading(true);
    try{
      const file=fields.get("_kalendAttachment");
      let attachment:PrivateAttachment|undefined;
      if(file instanceof File&&file.name){
        if(file.size>48*1024||!file.size||!file.name.toLowerCase().endsWith(".pdf")){
          setFileError("Selecione um PDF de até 48 KiB.");
          return;
        }
        const bytes=new Uint8Array(await file.arrayBuffer());
        attachment={name:file.name,base64:btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join(""))};
      }
      await onSave({
        definitionDigest:d.definitionDigest,answers,
        consentAccepted:fields.get("_kalendConsent")==="on",
        shareWithProfessional:fields.get("_kalendShare")==="on",
        ...(attachment?{attachment}:{}),
      });
    }catch{
      setFileError("Não foi possível ler o anexo.");
    }finally{
      setReading(false);
    }
  }
  return <form className="k-card k-ops-form" aria-label="Responder formulário privado" onSubmit={submit}>
    <h2>{d.definition.title} · versão {d.version}</h2>
    {d.definition.fields.map(field=><label key={field.id}>{field.label}{field.type==="TEXT"?<textarea name={field.id} required={field.required} maxLength={2000}/>:field.type==="DATE"?<input name={field.id} type="date" required={field.required}/>:<select name={field.id} aria-label={field.label} required={field.required} defaultValue=""><option value="">Selecione</option>{field.type==="BOOLEAN"?<><option value="true">Sim</option><option value="false">Não</option></>:field.options?.map(o=><option key={o} value={o}>{o}</option>)}</select>}</label>)}
    <label>Documento PDF opcional (até 48 KiB)<input name="_kalendAttachment" type="file" accept=".pdf,application/pdf" disabled={reading||busy}/></label>
    {fileError&&<p role="alert">{fileError}</p>}
    <p style={{whiteSpace:"pre-wrap"}}>{d.definition.consentText}</p>
    <p>As respostas e o PDF poderão ser consultados por {d.definition.retentionDays} dias a partir do envio. O envio registra um aceite autenticado, sem certificado digital.</p>
    <label><input type="checkbox" name="_kalendConsent" required/>Li a finalidade, o prazo informado e autorizo o registro destas respostas e do documento que anexei pelo estabelecimento.</label>
    <label><input type="checkbox" name="_kalendShare"/>Também autorizo os profissionais atualmente designados a este agendamento a consultar minhas respostas e o anexo. Posso retirar essa autorização.</label>
    <button disabled={busy||reading}>Enviar respostas privadas</button>
    <button type="button" disabled={busy||reading} onClick={onCancel}>Cancelar preenchimento</button>
  </form>;
}
