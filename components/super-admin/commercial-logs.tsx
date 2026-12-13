"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv-download";
import { eventLabels } from "@/lib/system-pages";
import { AdminSection } from "@/components/admin-section";
import { Button } from "@/components/ui/button";

type Event = { id: string; kind: string; correlationId: string; environment: string | null; companyId?: string | null; createdAt: string };
type Audit = { id: string; action: string; actorId: string; entityType: string; companyId?: string | null; createdAt: string };
const modules = {
  ALL: "Todos os módulos",
  ACQUISITION: "Cadastro e teste grátis",
  BILLING: "Contratação e pagamentos",
  PAGES: "Páginas do Sistema",
  OFFERS: "Ofertas de teste",
  COMMUNICATION: "Comunicação",
  AI: "Secretária IA",
} as const;
type Filters = { correlationId: string; companyId: string; module: keyof typeof modules; errors: boolean };
const emptyFilters: Filters = { correlationId: "", companyId: "", module: "ALL", errors: false };

export function CommercialLogs({ initialCorrelation }: { initialCorrelation: string }) {
  const [input, setInput] = useState<Filters>({ ...emptyFilters, correlationId: initialCorrelation });
  const [filters, setFilters] = useState(input);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [assistant, setAssistant] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const showEvents = ["ALL", "ACQUISITION", "BILLING"].includes(filters.module);
  const showAudit = !filters.errors && !["ACQUISITION", "AI"].includes(filters.module);
  const showAssistant = filters.module === "AI";
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (filters.correlationId) params.set("correlationId", filters.correlationId);
    if (filters.companyId) params.set("companyId", filters.companyId);
    if (filters.module !== "ALL") params.set("module", filters.module);
    const auditQuery = new URLSearchParams(params);
    auditQuery.set("summary", "true");
    if (filters.errors) params.set("errors", "true");
    if (cursor) params.set("cursor", cursor);
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      void Promise.all([
        showEvents ? api<{ entries: Event[]; nextCursor: string | null }>(`/system-pages/logs?${params}`, { signal: controller.signal }) : { entries: [], nextCursor: null },
        showAudit ? api<{ entries: Audit[] }>(`/administrative-audit?${auditQuery}`, { signal: controller.signal }) : { entries: [] },
        showAssistant ? api<{ entries: Event[] }>(`/assistant-admin/events?${params}`, { signal: controller.signal }) : { entries: [] },
      ]).then(([rows, administrative, ai]) => {
        if (controller.signal.aborted) return;
        setEvents(rows.entries);
        setNextCursor(rows.nextCursor);
        setAudit(administrative.entries);
        setAssistant(ai.entries);
      }).catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [filters, cursor, showEvents, showAudit, showAssistant]);

  function applyFilters(next: Filters) {
    setLoading(true);
    setCursor(null);
    setInput(next);
    setFilters(next);
  }

  function exportPage() {
    downloadCsv("kalend-central-de-logs.csv", [
      ["Origem", "Evento", "Data (UTC)", "Ambiente", "ID da empresa", "ID de correlação"],
      ...events.map(row => ["Funil", row.kind, row.createdAt, row.environment, row.companyId, row.correlationId]),
      ...assistant.map(row => ["Secretária IA", row.kind, row.createdAt, "", row.companyId, row.correlationId]),
      ...audit.map(row => ["Auditoria", `${row.entityType} · ${row.action}`, row.createdAt, "", row.companyId, ""]),
    ]);
  }

  return <AdminSection><main className="commercial-page k-system-pages">
    <header className="commercial-heading"><h1>Central de Logs</h1><Link href="/super-admin/paginas">Páginas do Sistema</Link></header>
    <form className="k-actions" onSubmit={event => {
      event.preventDefault();
      applyFilters({ ...input, correlationId: input.correlationId.trim(), companyId: input.companyId.trim() });
    }}>
      <label>ID de correlação<input value={input.correlationId} maxLength={36} onChange={event => setInput({ ...input, correlationId: event.target.value })} /></label>
      <label>ID da empresa<input value={input.companyId} maxLength={36} onChange={event => setInput({ ...input, companyId: event.target.value })} /></label>
      <label>Módulo<select value={input.module} onChange={event => {
        const selectedModule = event.target.value as Filters["module"];
        setInput({ ...input, module: selectedModule, errors: ["ALL", "ACQUISITION", "BILLING"].includes(selectedModule) && input.errors });
      }}>{Object.entries(modules).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label><input type="checkbox" checked={input.errors} disabled={!["ALL", "ACQUISITION", "BILLING"].includes(input.module)} onChange={event => setInput({ ...input, errors: event.target.checked })} />Apenas falhas comerciais</label>
      <Button type="submit" loading={loading}>Consultar</Button>
      <Button type="button" variant="secondary" onClick={() => applyFilters({ ...emptyFilters })}>Limpar</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Carregando logs…</p> : !error && <>
      {events.length + audit.length + assistant.length > 0 && <div className="k-actions"><Button variant="secondary" onClick={exportPage}>Exportar resultados exibidos (CSV)</Button></div>}
      {showEvents && <section className="commercial-panel"><h2>Eventos comerciais ({events.length})</h2>
        {events.length ? <div className="k-table-scroll" role="region" aria-label="Eventos comerciais" tabIndex={0}><table><thead><tr><th>Evento</th><th>Data</th><th>Ambiente</th><th>Empresa</th><th>Correlação</th></tr></thead><tbody>{events.map(row =>
          <tr key={row.id}><td>{eventLabels[row.kind] ?? row.kind}</td><td>{new Date(row.createdAt).toLocaleString("pt-BR")}</td><td>{row.environment ?? "—"}</td><td>{row.companyId ?? "—"}</td><td><button type="button" onClick={() => applyFilters({ ...filters, correlationId: row.correlationId })}>{row.correlationId}</button></td></tr>)}</tbody></table></div> : <p>Nenhum evento comercial encontrado.</p>}<div className="k-actions">{cursor && <Button variant="secondary" onClick={() => { setLoading(true); setCursor(null); }}>Eventos recentes</Button>}{nextCursor && <Button variant="secondary" onClick={() => { setLoading(true); setCursor(nextCursor); }}>Próxima página</Button>}</div>
      </section>}
      {showAssistant && <section className="commercial-panel"><h2>Secretária IA ({assistant.length})</h2>
        {assistant.length ? <div className="k-table-scroll"><table><thead><tr><th>Evento</th><th>Data</th><th>Empresa</th><th>Correlação</th></tr></thead><tbody>
          {assistant.map(row => <tr key={row.id}><td>{row.kind}</td><td>{new Date(row.createdAt).toLocaleString("pt-BR")}</td>
            <td>{row.companyId ?? "—"}</td><td><button type="button" onClick={() => applyFilters({ ...filters, correlationId: row.correlationId })}>{row.correlationId}</button></td></tr>)}
        </tbody></table></div> : <p>Nenhum evento da Secretária IA encontrado.</p>}
      </section>}
      {showAudit && <section className="commercial-panel"><h2>Auditoria administrativa ({audit.length})</h2>
        {audit.length ? <ul>{audit.map(row => <li key={row.id}>{row.action} · {row.entityType} · {new Date(row.createdAt).toLocaleString("pt-BR")} · Administrador {row.actorId}{row.companyId && ` · Empresa ${row.companyId}`}</li>)}</ul> : <p>Nenhuma alteração administrativa encontrada.</p>}
        <Link href="/super-admin/auditoria">Abrir histórico de auditoria</Link>
      </section>}
      <div className="k-actions"><Link href="/super-admin/webhooks">Histórico de webhooks</Link><Link href="/super-admin/comunicacao">Logs de comunicação</Link></div>
    </>}
  </main></AdminSection>;
}
