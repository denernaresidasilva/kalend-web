"use client";
import { useEffect, useState } from "react";
import { tenantApi } from "@/lib/api";
import { money } from "@/lib/money";
type Financial = { receivedCents: number; refundedCents: number; commissionPaidCents: number; expensesPaidCents: number; netCashFlowCents: number };
type Operational = { valueCents: number; materialCostCents: number; commissionCents: number; contributionCents: number; completedSales?: number };
type Report = { scope: string; totals: Financial; operational: { total: Operational; completedSales: number; limitations: string[] };
  units: Array<{ id: string; name: string; active: boolean; financial: Financial; operational: Operational | null }>; limitations: string[] };
export function ConsolidatedIntelligence({ companyId, userId, unitId, from, to }: { companyId: string; userId: string; unitId: string | null; from: string; to: string }) {
  const [open, setOpen] = useState(false), [result, setResult] = useState<{ key: string; data: Report | null; error: string } | null>(null);
  const requestKey = JSON.stringify([companyId, userId, unitId, from, to]);
  const data = result?.key === requestKey ? result.data : null, error = result?.key === requestKey ? result.error : "";
  useEffect(() => {
    if (!open) return;
    let live = true;
    void tenantApi<Report>(companyId, "/business-intelligence/consolidated?" + new URLSearchParams({ from, to }), undefined, userId, unitId)
      .then(data => { if (live) setResult({ key: requestKey, data, error: "" }); }).catch(e => { if (live) setResult({ key: requestKey, data: null, error: e instanceof Error ? e.message : "Falha na consolidação." }); });
    return () => { live = false; };
  }, [open, companyId, userId, unitId, from, to, requestKey]);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Comparar unidades autorizadas</summary>
    {open && <>
      <p>Consolidação das unidades às quais seu vínculo permite acesso. Os filtros de período acima também se aplicam aqui.</p>
      {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Consolidando indicadores…</p>}
      {data && <>
        <h2>Consolidado das {data.units.length} unidades autorizadas</h2>
        <dl><dt>Recebimentos manuais</dt><dd>{money(data.totals.receivedCents)}</dd>
          <dt>Estornos manuais</dt><dd>{money(data.totals.refundedCents)}</dd>
          <dt>Fluxo financeiro registrado</dt><dd>{money(data.totals.netCashFlowCents)}</dd>
          <dt>Valor econômico dos itens</dt><dd>{money(data.operational.total.valueCents)}</dd>
          <dt>Contribuição registrada</dt><dd>{money(data.operational.total.contributionCents)}</dd></dl>
        {data.units.map(unit => <article className="k-card" key={unit.id} style={{ overflowWrap: "anywhere" }}>
          <h3>{unit.name}{!unit.active ? " · Inativa" : ""}</h3>
          <dl><dt>Recebimentos manuais</dt><dd>{money(unit.financial.receivedCents)}</dd>
            <dt>Estornos manuais</dt><dd>{money(unit.financial.refundedCents)}</dd>
            <dt>Comissões pagas</dt><dd>{money(unit.financial.commissionPaidCents)}</dd>
            <dt>Despesas pagas menos devoluções</dt><dd>{money(unit.financial.expensesPaidCents)}</dd>
            <dt>Fluxo financeiro registrado</dt><dd>{money(unit.financial.netCashFlowCents)}</dd>
            <dt>Contribuição registrada</dt><dd>{money(unit.operational?.contributionCents ?? 0)}</dd></dl>
          <p>{unit.operational?.completedSales ?? 0} comandas finalizadas no período.</p>
        </article>)}
        <details><summary>Limites da consolidação</summary><ul>{[...data.limitations, ...data.operational.limitations].map(item => <li key={item}>{item}</li>)}</ul></details>
      </>}
    </>}
  </details>;
}
