"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { eventLabels } from "@/lib/system-pages";
import { AdminSection } from "@/components/admin-section";
import { Button } from "@/components/ui/button";

type Event = { id: string; kind: string; correlationId: string; environment: string | null; createdAt: string };
type Audit = { id: string; action: string; actorId: string; entityType: string; createdAt: string };

export function CommercialLogs({ initialCorrelation }: { initialCorrelation: string }) {
  const [input, setInput] = useState(initialCorrelation);
  const [filter, setFilter] = useState(initialCorrelation);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (filter) params.set("correlationId", filter);
    const auditQuery = params.toString();
    if (errorsOnly) params.set("errors", "true");
    if (cursor) params.set("cursor", cursor);
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      void Promise.all([
        api<{ entries: Event[]; nextCursor: string | null }>(`/system-pages/logs?${params}`, { signal: controller.signal }),
        api<{ entries: Audit[] }>(`/administrative-audit?${auditQuery}`, { signal: controller.signal }),
      ]).then(([rows, administrative]) => { setEvents(rows.entries); setNextCursor(rows.nextCursor); setAudit(administrative.entries); })
        .catch((err: Error) => { if (!controller.signal.aborted) setError(err.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [filter, errorsOnly, cursor]);
  return <AdminSection><main className="commercial-page k-system-pages">
    <header className="commercial-heading"><h1>Central de Logs</h1><Link href="/super-admin/paginas">Páginas do Sistema</Link></header>
    <form className="k-actions" onSubmit={event => { event.preventDefault(); setCursor(null); setFilter(input.trim()); }}>
      <label>ID de correlação<input value={input} maxLength={36} onChange={event => setInput(event.target.value)} /></label>
      <Button type="submit" loading={loading}>Consultar</Button>
      <Button type="button" variant="secondary" onClick={() => { setCursor(null); setInput(""); setFilter(""); }}>Limpar</Button>
      <label><input type="checkbox" checked={errorsOnly} onChange={event => { setCursor(null); setErrorsOnly(event.target.checked); }} />Apenas falhas comerciais</label>
    </form>
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Carregando logs…</p> : !error && <>
      <section className="commercial-panel"><h2>Eventos comerciais</h2>
        {events.length ? <div className="k-table-scroll" role="region" aria-label="Eventos comerciais" tabIndex={0}><table><thead><tr><th>Evento</th><th>Data</th><th>Ambiente</th><th>Correlação</th></tr></thead><tbody>{events.map(row =>
          <tr key={row.id}><td>{eventLabels[row.kind] ?? row.kind}</td><td>{new Date(row.createdAt).toLocaleString("pt-BR")}</td><td>{row.environment ?? "—"}</td><td><button type="button" onClick={() => { setCursor(null); setInput(row.correlationId); setFilter(row.correlationId); }}>{row.correlationId}</button></td></tr>)}</tbody></table></div> : <p>Nenhum evento comercial encontrado.</p>}<div className="k-actions">{cursor && <Button variant="secondary" onClick={() => setCursor(null)}>Eventos recentes</Button>}{nextCursor && <Button variant="secondary" onClick={() => setCursor(nextCursor)}>Próxima página</Button>}</div>
      </section>
      {!errorsOnly && <section className="commercial-panel"><h2>Auditoria administrativa</h2>
        {audit.length ? <ul>{audit.map(row => <li key={row.id}>{row.action} · {row.entityType} · {new Date(row.createdAt).toLocaleString("pt-BR")} · Administrador {row.actorId}</li>)}</ul> : <p>Nenhuma alteração administrativa encontrada.</p>}
        <Link href="/super-admin/auditoria">Abrir histórico de auditoria</Link>
      </section>}
      <div className="k-actions"><Link href="/super-admin/webhooks">Histórico de webhooks</Link><Link href="/super-admin/comunicacao">Logs de comunicação</Link></div>
    </>}
  </main></AdminSection>;
}
