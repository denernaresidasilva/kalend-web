"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, jsonBody } from "@/lib/api";
import { AdminSection } from "@/components/admin-section";
import { Alert } from "@/components/ui/alert";

type Totals = {
  inputTokens: number | null; outputTokens: number | null; cachedInputTokens: number | null;
  audioSeconds: number | null; estimatedCostCents: number | null; reservedCents: number | null;
};
type Company = {
  id: string; name: string; plan: string | null; entitled: boolean; configuredUnits: number;
  routedUnit: string | null; tokenQuota: number | null; tokensRemaining: number | null; nearLimit: boolean;
  estimatedCostCents: number | null; reservedCents: number; monthlyPlanPriceCents: number | null;
  estimatedMarginCents: number | null; aiCompanyBudget: { maxCostCents: number; blocked: boolean } | null;
  usage: Array<{ unitId: string | null; provider: string; _sum: Totals }>;
  bookings: Array<{ status: string; _count: number }>;
};
type Summary = {
  period: string; providerConfigured: boolean; pricing: { model: string; version: string; transcriptionModel: string };
  platform: { enabled: boolean; maxCostCents: number; companyDefaultTokens: number } | null;
  global: { _sum: Totals; _count: number };
  companies: Company[];
  plans: Array<{ id: string; name: string; aiPlanQuota: { maxTokens: number } | null }>;
};
type Simulation = {
  unit: string;
  services?: Array<{ id: string; name: string; priceCents: number }>;
  professionals?: Array<{ id: string; name: string; slots: string[] }>;
};
const asMoney = (value: number | null) => value === null ? "Não mensurado" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
const asNumber = (value: number | null) => value === null ? "Não mensurado" : value.toLocaleString("pt-BR");

export function AssistantAdmin() {
  const [summary, setSummary] = useState<Summary>();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [preview, setPreview] = useState<Simulation>();
  const [service, setService] = useState("");
  const root = "/assistant-admin";
  useEffect(() => {
    const controller = new AbortController();
    void api<Summary>(root, { signal: controller.signal }).then(setSummary).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, []);
  const load = async (id = query) => setSummary(await api<Summary>(root + "?companyId=" + encodeURIComponent(id)));
  const run = async (action: () => Promise<void>) => {
    setError("");
    setSaved("");
    setBusy(true);
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Operação indisponível."); }
    finally { setBusy(false); }
  };
  const update = (endpoint: string, body: unknown) => run(async () => {
    await api(root + endpoint, { method: "PUT", ...jsonBody(body) });
    await load();
    setSaved("Configuração salva.");
  });
  const simulate = async (date?: string) => {
    const result = await api<Simulation>(root + "/simulate", { method: "POST", ...jsonBody({
      companyId: query.trim(), ...(date && service ? { serviceId: service, date } : {}),
    }) });
    setPreview(previous => ({ ...previous, ...result, professionals: result.professionals }));
  };

  return <AdminSection><main className="commercial-page">
    <header className="commercial-heading"><h1>Secretária IA</h1><Link href="/super-admin/logs">Central de Logs</Link></header>
    {error && <Alert tone="danger">{error}</Alert>}
    {saved && <p role="status">{saved}</p>}
    {!summary && !error && <p role="status">Carregando gestão da IA…</p>}
    {summary && <>
      <section className="commercial-panel">
        <h2>Provedor e orçamento mensal</h2>
        <p>OpenAI · {summary.pricing.model} · Transcrição {summary.pricing.transcriptionModel} · Preços {summary.pricing.version}</p>
        <p>Credencial de backend {summary.providerConfigured ? "configurada" : "pendente"}</p>
        <form className="k-ops-form" key={JSON.stringify(summary.platform)} onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void update("/platform", { enabled: fields.get("enabled") === "on",
            maxCostCents: Math.round(Number(fields.get("budget")) * 100),
            companyDefaultTokens: Number(fields.get("tokens")) });
        }}>
          <label><input type="checkbox" name="enabled" defaultChecked={summary.platform?.enabled ?? false} /> Habilitar provedor OpenAI</label>
          <label>Orçamento global (R$)<input type="number" required min={0.01} step={0.01} name="budget" defaultValue={summary.platform ? summary.platform.maxCostCents / 100 : undefined} /></label>
          <label>Franquia padrão de tokens por empresa<input type="number" required min={1} name="tokens" defaultValue={summary.platform?.companyDefaultTokens} /></label>
          <button className="k-button-primary" disabled={busy}>Salvar configuração global</button>
        </form>
        <p>{summary.global._count} chamadas · {asNumber(summary.global._sum.inputTokens)} tokens de entrada · {asNumber(summary.global._sum.outputTokens)} de saída · {asNumber(summary.global._sum.cachedInputTokens)} em cache</p>
        <p>{asNumber(summary.global._sum.audioSeconds)} s de áudio · Custo estimado {asMoney(summary.global._sum.estimatedCostCents)} · Reservado {asMoney(summary.global._sum.reservedCents)}</p>
      </section>
      <section className="commercial-panel">
        <h2>Franquias por plano</h2>
        {summary.plans.map(plan => <form key={plan.id + plan.aiPlanQuota?.maxTokens} className="k-actions" onSubmit={event => {
          event.preventDefault();
          void update("/plans/" + plan.id, { maxTokens: Number(new FormData(event.currentTarget).get("tokens")) });
        }}>
          <label>{plan.name}<input type="number" required min={1} name="tokens" defaultValue={plan.aiPlanQuota?.maxTokens} placeholder="Franquia padrão" /></label>
          <button className="k-button-secondary" disabled={busy}>Salvar franquia</button>
        </form>)}
      </section>
      <section className="commercial-panel">
        <h2>Empresas e unidades</h2>
        <form className="k-actions" onSubmit={event => { event.preventDefault(); void run(() => load()); }}>
          <label>ID da empresa<input value={query} maxLength={36} onChange={event => { setQuery(event.target.value); setPreview(undefined); setService(""); }} /></label>
          <button className="k-button-secondary" disabled={busy}>Consultar empresa</button>
        </form>
        {summary.companies.map(company => <details key={company.id} open={summary.companies.length === 1 || undefined}>
          <summary>{company.name} · {company.configuredUnits} unidade(s) com atendimento habilitado{company.nearLimit ? " · Próximo do limite" : ""}</summary>
          <p>{company.plan ?? "Sem plano vigente"} · {company.entitled ? "Módulo contratado" : "Módulo indisponível"} · Rota {company.routedUnit ?? "pendente"}</p>
          <p>Tokens restantes {asNumber(company.tokensRemaining)} de {asNumber(company.tokenQuota)} · Reservas {asMoney(company.reservedCents)} · Custo estimado {asMoney(company.estimatedCostCents)}</p>
          <p>Preço mensal do plano {asMoney(company.monthlyPlanPriceCents)} · Margem estimada sobre o preço do plano {asMoney(company.estimatedMarginCents)}</p>
          <ul>{company.usage.map(row => <li key={String(row.unitId) + row.provider}>
            {row.unitId ?? "Unidade principal"} · {row.provider} · Entrada {asNumber(row._sum.inputTokens)} · Saída {asNumber(row._sum.outputTokens)} · Cache {asNumber(row._sum.cachedInputTokens)} · Áudio {asNumber(row._sum.audioSeconds)} s · {asMoney(row._sum.estimatedCostCents)}
          </li>)}</ul>
          {company.bookings.length > 0 && <p>Solicitações da IA · {company.bookings.map(row => `${row.status} ${row._count}`).join(" · ")}</p>}
          <form className="k-actions" key={JSON.stringify(company.aiCompanyBudget)} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void update("/companies/" + company.id, { maxCostCents: Math.round(Number(fields.get("budget")) * 100), blocked: fields.get("blocked") === "on" });
          }}>
            <label>Teto mensal (R$)<input name="budget" type="number" required min={0.01} step={0.01} defaultValue={company.aiCompanyBudget ? company.aiCompanyBudget.maxCostCents / 100 : undefined} /></label>
            <label><input name="blocked" type="checkbox" defaultChecked={company.aiCompanyBudget?.blocked ?? false} /> Bloquear IA nesta empresa</label>
            <button className="k-button-secondary" disabled={busy}>Salvar limite da empresa</button>
          </form>
        </details>)}
      </section>
      <section className="commercial-panel">
        <h2>Simulador de ferramentas</h2>
        <p>Use o ID da empresa acima para consultar catálogo e agenda no contexto de atendimento.</p>
        <button className="k-button-secondary" disabled={busy || !query.trim()} onClick={() => void run(() => simulate())}>Simular catálogo</button>
        {preview?.services && <form className="k-actions" onSubmit={event => {
          event.preventDefault();
          void run(() => simulate(String(new FormData(event.currentTarget).get("date"))));
        }}>
          <label>Serviço<select required value={service} onChange={event => setService(event.target.value)}>
            <option value="">Selecione</option>
            {preview.services.map(row => <option value={row.id} key={row.id}>{row.name} · {asMoney(row.priceCents)}</option>)}
          </select></label>
          <label>Data<input name="date" type="date" required /></label>
          <button className="k-button-secondary" disabled={busy}>Simular disponibilidade</button>
        </form>}
        {preview?.professionals && <ul>{preview.professionals.map(row => <li key={row.id}>{row.name} · {row.slots.length} horários</li>)}</ul>}
      </section>
    </>}
  </main></AdminSection>;
}
