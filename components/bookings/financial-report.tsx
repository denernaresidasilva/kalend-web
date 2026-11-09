"use client";
import {canUse} from "@/lib/capabilities";
import {InventoryPanel} from "./inventory-panel";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { tenantApi } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { money } from "./operations-board";
type Report = { period: { from: string; to: string; timezone: string }; totals: { giftCardRedeemedCents:number;giftCardRestoredCents:number; receivedCents: number; refundedCents: number; netReceivedCents: number; commissionPaidCents: number }; receipts: Array<{ id: string; saleId: string; createdAt: string; method: string; amountCents: number; reference: string | null }>; refunds: Array<{ receipt?:{method:string};id: string; createdAt: string; amountCents: number; reason: string }>; payouts: Array<{ id: string; createdAt: string; amountCents: number; method: string }>; cashSessions: Array<{ id: string; openedAt: string; closedAt: string | null; expectedCents: number | null; countedCents: number | null; differenceCents: number | null }>; truncated: boolean };
export function FinancialReport() {
 const { profile } = useAuth(), companyId = profile?.selectedCompanyId ?? "", userId = profile?.user.id ?? "", unitId = profile?.selectedUnitId??null;
 return <>{canUse(profile,"reports") ? <ReportContent key={`${companyId}:${userId}:${unitId??"main"}`} companyId={companyId} userId={userId} unitId={unitId}/> : <p>Relatórios não autorizados pelo proprietário.</p>}{canUse(profile,"inventory") && <InventoryPanel companyId={companyId} userId={userId} unitId={unitId}/>}</>;
}
function ReportContent({ companyId, userId, unitId = null }: { companyId: string; userId: string; unitId?: string|null }) {
 const [period, setPeriod] = useState<{ from?: string; to?: string }>({}), [report, setReport] = useState<Report | null>(null), [error, setError] = useState("");
 const [exporting,setExporting]=useState(false),[exported,setExported]=useState(0);
 const exportAbort=useRef<AbortController|null>(null);
 useEffect(()=>()=>exportAbort.current?.abort(),[]);
 const load = useCallback(async () => tenantApi<Report>(companyId, `/operations/financial-report?${new URLSearchParams(Object.entries(period).filter(([, v]) => v) as [string, string][])}`, undefined, userId, unitId), [companyId, userId, unitId, period]);
 useEffect(() => { if (!companyId) return; let live = true; void load().then(r => { if (live) { setReport(r); setError(""); } }).catch(e => { if (live) setError(e instanceof Error ? e.message : "Não foi possível ler o relatório."); }); return () => { live = false; }; }, [load, companyId]);
 async function download() {
  if (!report || exporting) return;
  const abort=new AbortController();exportAbort.current=abort;setExporting(true);setExported(0);setError("");
  try {
   const rows:Array<Array<unknown>>=[["tipo","id","data_utc","valor_centavos","referencia"]];
   let cursor:string|null=null;
   do {
    const query:URLSearchParams=new URLSearchParams({from:report.period.from,to:report.period.to,...(cursor?{cursor}:{})});
    const page:{entries:Array<{kind:string;id:string;at:string;amountCents:number;reference:string|null}>;nextCursor:string|null}=await tenantApi<{entries:Array<{kind:string;id:string;at:string;amountCents:number;reference:string|null}>;nextCursor:string|null}>(companyId,`/operations/financial-report/entries?${query}`,{signal:abort.signal},userId, unitId);
    if(abort.signal.aborted)throw Error("Exportação cancelada.");
    rows.push(...page.entries.map(r=>[r.kind,r.id,r.at,r.amountCents,r.reference]));setExported(rows.length-1);cursor=page.nextCursor;
    if(rows.length>250001)throw Error("Volume acima do limite de arquivo do navegador. Reduza o período; nenhum arquivo parcial foi gerado.");
   } while(cursor);
   const cell=(v:unknown)=>{let s=String(v??"");if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
   const url=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(row=>row.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");
   a.href=url;a.download=`kalend-operacional-${report.period.from}-${report.period.to}.csv`;a.click();URL.revokeObjectURL(url);
  } catch(e){setError(abort.signal.aborted?"Exportação cancelada.":e instanceof Error?e.message:"Falha na exportação; nenhum arquivo parcial foi gerado.");}
  finally {setExporting(false);exportAbort.current=null;}
 }
 return <section id="relatorio" className="k-ops-page"><header><h1>Financeiro operacional</h1><p>Consulta de recebimentos, estornos, caixas e comissões. Acesso de contador somente leitura.</p></header><Card><form className="k-ops-form" onSubmit={e => { e.preventDefault(); const d = new FormData(e.currentTarget); setPeriod({ from: String(d.get("from")), to: String(d.get("to")) }); }}><label>De<input name="from" type="date" defaultValue={report?.period.from} required /></label><label>Até<input name="to" type="date" defaultValue={report?.period.to} required /></label><button className="k-button-secondary">Consultar período</button></form></Card>{error && <Alert tone="danger">{error}</Alert>}{!report ? <p role="status">Carregando relatório…</p> : <><section className="k-grid"><Card>Recebimentos manuais registrados<strong>{money(report.totals.receivedCents)}</strong></Card><Card>Devoluções manuais registradas<strong>{money(report.totals.refundedCents)}</strong></Card><Card>Recebido líquido<strong>{money(report.totals.netReceivedCents)}</strong></Card><Card>Saldo de cartões utilizado<strong>{money(report.totals.giftCardRedeemedCents??0)}</strong></Card><Card>Saldo de cartões restaurado<strong>{money(report.totals.giftCardRestoredCents??0)}</strong></Card><Card>Comissões pagas<strong>{money(report.totals.commissionPaidCents)}</strong></Card></section><Card><p>Período: {report.period.from} a {report.period.to} · {report.period.timezone}</p><button className="k-button-secondary" disabled={exporting} onClick={()=>void download()}>{exporting?`Exportando ${exported} lançamentos…`:"Exportar lançamentos CSV"}</button>{exporting&&<button className="k-button-secondary" onClick={()=>exportAbort.current?.abort()}>Cancelar exportação</button>}{report.truncated && <p>Os totais incluem todos os lançamentos. Esta tela exibe até 200 de cada tipo; o CSV percorre todas as páginas do período sem esse recorte.</p>}<p>Resgates e restaurações de cartão-presente são movimentos de saldo pré-pago e não entram novamente nos recebimentos/devoluções externos. Estes valores representam registros manuais conferidos, sem prova de liquidação bancária automática, e fluxo de recebimentos, não lucro líquido.</p><h2>Recebimentos do estabelecimento</h2>{report.receipts.length ? <ul>{report.receipts.map(r => <li key={r.id}>{new Intl.DateTimeFormat("pt-BR", { timeZone: report.period.timezone, dateStyle: "short", timeStyle: "short" }).format(new Date(r.createdAt))} · {r.method} · {money(r.amountCents)}</li>)}</ul> : <p>Nenhum recebimento no período.</p>}<h2>Fechamentos de caixa</h2>{report.cashSessions.map(c => <p key={c.id}>{c.closedAt ? "Fechado" : "Aberto"} · Esperado {money(c.expectedCents ?? 0)} · Contado {money(c.countedCents ?? 0)} · Diferença {money(c.differenceCents ?? 0)}</p>)}</Card></>}</section>;
}
