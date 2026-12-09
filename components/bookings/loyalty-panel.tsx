"use client";
import { useCompanyTimezone } from "@/lib/company-timezone";
import { useEffect, useRef, useState } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
type Settings={enabled:boolean;spendCents:number;points:number;minPaidCents:number;referralPoints:number};
type Reward={id:string; name:string; description:string; points:number; active:boolean; maxRedemptions:number; _count:{redemptions:number}};
type Redemption={id:string; rewardName:string; points:number; delivery:{createdAt:string}|null};
type Wallet={card:{code:string;referralRegistered:boolean};points:number;pointsToOffset?:number;settings:Settings|null;rewards?:Reward[];redemptions?:Redemption[];entries:Array<{id:string;kind:string;delta:number;createdAt:string}>};
export function LoyaltyPanel({companyId,userId, unitId = null,manager=false}:{companyId:string;userId: string; unitId?: string|null;manager?:boolean}){
  const timezone = useCompanyTimezone();
 const[data,setData]=useState<{settings:Settings|null;cards?:number;rewards?:Reward[]}|null>(null),[wallet,setWallet]=useState<Wallet|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const pendingReward = useRef<{signature:string;id:string}|null>(null);
 const pendingRedemptions = useRef(new Map<string,string>());
 useEffect(()=>{let live=true;void tenantApi(companyId,manager?"/operations/loyalty/settings":"/operations/loyalty/card",undefined,userId, unitId).then(d=>{if(live){if(manager)setData(d as NonNullable<typeof data>);else setWallet(d as Wallet);}}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Não foi possível carregar a fidelidade.");});return()=>{live=false;};},[companyId,userId,unitId,manager]);
 async function save(path:string,body:unknown){setBusy(true);setError("");try{await tenantApi(companyId,`/operations/loyalty/${path}`,{method:"POST",...jsonBody(body)},userId, unitId);if(manager)setData(await tenantApi(companyId,"/operations/loyalty/settings",undefined,userId, unitId));else setWallet(await tenantApi(companyId,"/operations/loyalty/card",undefined,userId, unitId));return true;}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");return false;}finally{setBusy(false);}}
 async function createReward(form: HTMLFormElement) {
  const fields = new FormData(form);
  const values = {name:fields.get("name"),description:fields.get("description"),points:Number(fields.get("points")),maxRedemptions:Number(fields.get("maxRedemptions"))};
  const signature = JSON.stringify(values);
  if (pendingReward.current?.signature !== signature) pendingReward.current = {signature,id:crypto.randomUUID()};
  if (await save("rewards",{...values,id:pendingReward.current.id})) { pendingReward.current = null; form.reset(); }
 }
 async function redeem(reward: Reward) {
  const idempotencyKey = pendingRedemptions.current.get(reward.id) ?? crypto.randomUUID();
  pendingRedemptions.current.set(reward.id,idempotencyKey);
  if (await save("rewards/redeem",{rewardId:reward.id,expectedPoints:reward.points,idempotencyKey}))
   pendingRedemptions.current.delete(reward.id);
 }
 return <Card><h2>{manager?"Programa de fidelidade":"Meu cartão de fidelidade"}</h2>{error&&<Alert tone="danger">{error}</Alert>}{manager?data&&<><p>Pontos são confirmados somente em comandas pagas e finalizadas com serviço concluído. Estornos ajustam o saldo. Novas regras valem para futuras finalizações.</p><form className="k-ops-form" key={JSON.stringify(data.settings)} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save("settings",{enabled:f.get("enabled")==="on",spendCents:Number(f.get("spendCents")),points:Number(f.get("points")),minPaidCents:Number(f.get("minPaidCents")),referralPoints:Number(f.get("referralPoints"))});}}><div className="k-ops-days"><label><input type="checkbox" name="enabled" defaultChecked={data.settings?.enabled??false}/>Ativar programa</label></div>{([['spendCents','A cada valor pago (centavos)',100,100000000,100],['points','Pontos por valor completo',1,100,1],['minPaidCents','Mínimo pago para qualificar (centavos)',1,100000000,100],['referralPoints','Bônus por indicação qualificada',0,10000,0]]as const).map(([key,label,min,max,initial])=><label key={key}>{label}<input type="number" name={key} min={min} max={max} required defaultValue={data.settings?.[key]??initial}/></label>)}<button disabled={busy} className="k-button-primary">Salvar fidelidade</button></form><p>{data.cards} cartões cadastrados.</p>
 <details>
  <summary>Gerenciar recompensas</summary>
  <form className="k-ops-form" onSubmit={event=>{event.preventDefault();void createReward(event.currentTarget);}}>
   <label>Nome da recompensa<input name="name" maxLength={120} required /></label>
   <label>Descrição da recompensa<input name="description" maxLength={500} required /></label>
   <label>Pontos exigidos<input name="points" type="number" min={1} max={1000000} required /></label>
   <label>Limite de resgates<input name="maxRedemptions" type="number" min={1} max={1000000} required /></label>
   <button className="k-button-primary" disabled={busy}>Cadastrar recompensa</button>
  </form>
  {data.rewards?.map(reward=><article key={reward.id}>
   <h3>{reward.name}</h3><p>{reward.description} · {reward.points} pontos · {reward._count.redemptions}/{reward.maxRedemptions} resgates</p>
   <button type="button" className="k-button-secondary" disabled={busy} onClick={()=>void save("rewards/"+reward.id+"/state",{active:!reward.active})}>{reward.active?"Desativar":"Reativar"} {reward.name}</button>
  </article>)}
 </details>
 <LoyaltyRewardDelivery companyId={companyId} userId={userId} unitId={unitId} />
</>:wallet&&<><div className="k-loyalty-card"><strong>{wallet.points} pontos disponíveis</strong><p>Cartão virtual · estabelecimento selecionado</p><code>{wallet.card.code}</code></div>{Boolean(wallet.pointsToOffset)&&<p>Estornos compensarão {wallet.pointsToOffset} pontos em ganhos futuros.</p>}<p>{wallet.settings?.enabled?`Ganhe ${wallet.settings.points} ponto(s) a cada R$ ${(wallet.settings.spendCents/100).toFixed(2)} completos, com mínimo de R$ ${(wallet.settings.minPaidCents/100).toFixed(2)} na comanda.`:"O programa está desativado para novos pontos."} Pontos podem ser trocados por recompensas do estabelecimento.</p><p>Compartilhe o código do cartão para indicar. O indicado registra o código antes do primeiro atendimento finalizado; o bônus depende de pagamento e conclusão legítimos.</p>{!wallet.card.referralRegistered&&<form className="k-ops-form" onSubmit={e=>{e.preventDefault();void save("referral",{referralCode:new FormData(e.currentTarget).get("code")});}}><label>Código de quem me indicou<input name="code" maxLength={36} required/></label><button disabled={busy} className="k-button-secondary">Registrar indicação</button></form>}
 {Boolean(wallet.rewards?.length) && <section aria-label="Recompensas disponíveis">
  <h3>Recompensas disponíveis</h3>
  {wallet.rewards?.map(reward=><article key={reward.id}>
   <h4>{reward.name}</h4><p>{reward.description} · {reward.points} pontos</p>
   <button type="button" className="k-button-secondary" disabled={busy||wallet.points<reward.points||reward._count.redemptions>=reward.maxRedemptions} onClick={()=>void redeem(reward)}>{reward._count.redemptions>=reward.maxRedemptions?"Resgates esgotados":`Resgatar ${reward.name}`}</button>
  </article>)}
 </section>}
 {Boolean(wallet.redemptions?.length) && <section aria-label="Meus resgates">
  <h3>Meus resgates</h3>
  {wallet.redemptions?.map(redemption=><article key={redemption.id}>
   <h4>{redemption.rewardName}</h4><p>{redemption.points} pontos utilizados</p>
   {redemption.delivery?<p>Entregue</p>:<label>Código de retirada<input readOnly value={redemption.id} onFocus={event=>event.currentTarget.select()} /></label>}
  </article>)}
 </section>}
 <h3>Histórico de pontos</h3>{wallet.entries.length?wallet.entries.map(e=><p key={e.id}>{new Date(e.createdAt).toLocaleDateString("pt-BR", { timeZone: timezone })} · {e.delta>0?"+":""}{e.delta} · {e.kind.includes("REVERSAL")?"Reversão por estorno":e.kind==="REFERRAL"?"Indicação qualificada":"Atendimento pago"}</p>):<p>Os pontos aparecerão após cumprir as condições.</p>}</>}</Card>;
}


export function LoyaltyRewardDelivery({companyId,userId,unitId}:{companyId:string;userId:string;unitId:string|null}) {
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState("");
 async function deliver(form: HTMLFormElement) {
  const code=new FormData(form).get("code");
  setBusy(true);setStatus("");setError("");
  try {
   const result=await tenantApi<{rewardName:string}>(companyId,"/operations/loyalty/rewards/fulfill",{method:"POST",...jsonBody({code})},userId,unitId);
   setStatus("Entrega registrada: "+result.rewardName);form.reset();
  } catch (cause) {
   setError(cause instanceof Error?cause.message:"Não foi possível registrar a entrega.");
  } finally { setBusy(false); }
 }
 return <details>
  <summary>Entregar recompensa</summary>
  <form className="k-ops-form" onSubmit={event=>{event.preventDefault();void deliver(event.currentTarget);}}>
   <label>Código de retirada<input name="code" maxLength={36} required /></label>
   <label><input type="checkbox" required />Conferi a entrega da recompensa ao cliente.</label>
   <button className="k-button-primary" disabled={busy}>Registrar entrega</button>
   {status && <p role="status">{status}</p>}{error && <Alert tone="danger">{error}</Alert>}
  </form>
 </details>;
}
