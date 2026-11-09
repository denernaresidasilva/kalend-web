"use client";
import {useEffect,useRef,useState} from 'react';
import type {AuthMe} from '@/lib/contracts';
import {selectUnit,unitContext,type UnitContext} from '@/lib/unit-selection';
import {watchEditedFields} from '@/lib/pwa-update';
export function UnitSelector({profile}:{profile:AuthMe}){
 const root=useRef<HTMLElement|null>(null),fields=useRef<ReturnType<typeof watchEditedFields>|null>(null);
 const [context,setContext]=useState<UnitContext|null>(null),[chosen,setChosen]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{fields.current=watchEditedFields(document,root.current);return()=>fields.current?.dispose();},[]);
 async function load(){if(busy)return;setBusy(true);setError('');try{const result=await unitContext(profile);setContext(result);setChosen(result.selectedUnit?.id??'');}catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar as unidades.');}finally{setBusy(false);}}
 async function change(){if(busy||!chosen)return;if(fields.current?.hasEdits()&&!window.confirm('Há campos alterados nesta página. Trocar de unidade descartará a edição ainda não salva. Deseja continuar?'))return;setBusy(true);setError('');try{setContext(await selectUnit(profile,chosen));}catch(e){setError(e instanceof Error?e.message:'Não foi possível trocar de unidade.');}finally{setBusy(false);}}
 return <section ref={root} aria-label="Unidade de trabalho" className="k-card k-ops-form"><details onToggle={e=>{if(e.currentTarget.open)void load();}}><summary>Unidade de trabalho{context?.selectedUnit?' · '+context.selectedUnit.name:''}</summary>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Verificando unidade…</p>}{context&&<><button type="button" disabled={busy} onClick={()=>void load()}>Atualizar unidades autorizadas</button><p>A agenda, o caixa e o estoque usam a unidade selecionada. Créditos pessoais e histórico continuam vinculados à empresa.</p>{context.availableUnits.length?<><label>Unidade autorizada<select aria-label="Unidade autorizada" disabled={busy} value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">Escolha uma unidade</option>{context.availableUnits.map(u=><option key={u.id} value={u.id}>{u.name}{!u.active?' · Inativa':''}</option>)}</select></label><button type="button" disabled={busy||!chosen||chosen===context.selectedUnit?.id} onClick={()=>void change()}>Usar unidade</button></>:<p>Nenhuma unidade operacional autorizada. Solicite a revisão de acesso ao proprietário. Sua conta pessoal continua disponível.</p>}</>}</details></section>;
}
