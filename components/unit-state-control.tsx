"use client";
import { useState } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
type Unit = { id: string; name: string; active: boolean; activatedAt: string | null; isDefault: boolean; archivedAt: string | null };
export function UnitStateControl({ companyId, userId, unit, releaseReady, onChanged }: {
  companyId: string; userId: string; unit: Unit; releaseReady: boolean; onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (unit.isDefault || unit.archivedAt || (!unit.active && !releaseReady)) return null;
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const data = new FormData(form);
    if (data.get("confirmed") !== "on") { setError("Confirme a alteração da operação."); return; }
    setBusy(true); setError("");
    try {
      await tenantApi(companyId, `/units/${unit.id}/state`, { method: "POST", ...jsonBody({
        active: !unit.active, expectedActive: unit.active, expectedActivatedAt: unit.activatedAt,
        reason: String(data.get("reason")).trim(),
      }) }, userId);
      await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao alterar operação da unidade."); }
    finally { setBusy(false); }
  }
  const verb = unit.active ? "Inativar" : unit.activatedAt ? "Reativar" : "Ativar";
  return <details><summary>{verb} operação de {unit.name}</summary>
    <p>{unit.active ? "Agendamentos futuros, atendimentos e caixas precisam estar resolvidos. O histórico será preservado." : "A unidade passará a aceitar novas operações conforme os vínculos, horários e permissões configurados."}</p>
    {error && <p role="alert">{error}</p>}
    <form className="k-ops-form" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
      <fieldset disabled={busy}><legend>{verb} unidade</legend>
        <label>Motivo da alteração<textarea name="reason" required maxLength={500} /></label>
        <label><input name="confirmed" type="checkbox" required />Conferi os dados e quero {verb.toLowerCase()} esta unidade.</label>
        <button type="submit">{verb} unidade {unit.name}</button>
      </fieldset>
    </form>
  </details>;
}
