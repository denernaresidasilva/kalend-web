"use client";

import { useState } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";

type Action = "EXCLUDE" | "ALLOW" | "TAKE_OVER" | "RESUME";
type Controls = {
  routed: boolean;
  routedUnit: string | null;
  professionalApproval: boolean;
  contacts: Array<{ id: string; phone: string; excluded: boolean; human: boolean; assigneeId: string | null }>;
};

export function AssistantWhatsAppControls({ companyId, userId, unitId, owner }: {
  companyId: string; userId: string; unitId: string | null; owner: boolean;
}) {
  const [state, setState] = useState<Controls>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const api = <T,>(path: string, body?: unknown) => tenantApi<T>(companyId, "/assistant/whatsapp-controls" + path,
    body === undefined ? undefined : { method: "PUT", ...jsonBody(body) }, userId, unitId);
  const load = async (phone = query) => setState(await api<Controls>("?q=" + encodeURIComponent(phone)));
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Operação indisponível."); }
    finally { setBusy(false); }
  };
  const update = (phone: string, action: Action) => run(async () => {
    await api("/contact", { phone, action });
    await load();
  });
  return <Card>
    <h2>Conversas e números excluídos</h2>
    {error && <Alert tone="danger">{error}</Alert>}
    <div className="k-actions">
      <button className="k-button-secondary" disabled={busy} onClick={() => void run(() => load())}>Consultar controles do WhatsApp</button>
      {owner && state && !state.routed && <button className="k-button-secondary" disabled={busy} onClick={() => {
        if (window.confirm("Vincular a conexão existente a esta unidade?")) void run(async () => {
          await api("/route", {});
          await load();
        });
      }}>Vincular WhatsApp a esta unidade</button>}
    </div>
    {state && <>
      <p>{state.routed ? "Esta unidade recebe as conversas da conexão da empresa." :
        state.routedUnit ? `A conexão atende a unidade ${state.routedUnit}.` : "A conexão não tem uma unidade ativa vinculada."}</p>
      {owner && !unitId && <label><input type="checkbox" checked={state.professionalApproval} disabled={busy}
        onChange={event => {
          const enabled = event.target.checked;
          void run(async () => { await api("/professional-approval", { enabled }); await load(); });
        }} /> Permitir que a profissional atribuída decida seus pedidos da IA</label>}
      <form className="k-ops-form" onSubmit={event => { event.preventDefault(); void run(() => load()); }}>
        <label>Pesquisar telefone<input type="tel" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button disabled={busy}>Pesquisar</button>
      </form>
      <form className="k-ops-form" onSubmit={event => {
        event.preventDefault();
        void update(String(new FormData(event.currentTarget).get("number")), "EXCLUDE");
      }}>
        <label>Número a excluir<input name="number" type="tel" required maxLength={40} /></label>
        <button className="k-button-secondary" disabled={busy}>Excluir das respostas automáticas</button>
      </form>
      {state.contacts.length === 0 && <p>Nenhum número encontrado.</p>}
      <ul>{state.contacts.map(row => <li key={row.id}>
        {row.phone} · {row.excluded ? "Excluído" : row.human ? "Atendimento humano" : "Disponível para IA"}
        {row.human && row.assigneeId === userId && " · Atribuído a você"}
        <div className="k-actions">
          {row.excluded && <button disabled={busy} onClick={() => void update(row.phone, "ALLOW")}>Remover exclusão</button>}
          <button disabled={busy || row.excluded} onClick={() => void update(row.phone, row.human ? "RESUME" : "TAKE_OVER")}>
            {row.human ? "Retomar IA" : "Assumir atendimento"}
          </button>
        </div>
      </li>)}</ul>
    </>}
  </Card>;
}
