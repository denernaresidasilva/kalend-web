"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { jsonBody, tenantApi } from "@/lib/api";
import { companyDateTime } from "@/lib/company-time";

type Scope = { companyId: string; userId: string; unitId: string | null; professionalId: string };
type ScheduleBlocks = {
  timezone: string;
  blocks: Array<{ id: string; startsAt: string; endsAt: string; reason: string }>;
};

export function ProfessionalScheduleBlocks(scope: Scope) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Bloqueios de agenda</summary>
      {open && <ScheduleBlockForm key={scope.professionalId + ":" + (scope.unitId ?? "main")} {...scope} />}
    </details>
  );
}

function ScheduleBlockForm({ companyId, userId, unitId, professionalId }: Scope) {
  const path = `/booking/professionals/${professionalId}/schedule-blocks`;
  const [list, setList] = useState<ScheduleBlocks>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const attempt = useRef<{ signature: string; id: string } | null>(null);

  useEffect(() => {
    let live = true;
    void tenantApi<ScheduleBlocks>(companyId, path, undefined, userId, unitId).then(value => {
      if (live) setList(value);
    }).catch(cause => {
      if (live) setError(cause instanceof Error ? cause.message : "Não foi possível consultar os bloqueios.");
    });
    return () => { live = false; };
  }, [companyId, path, userId, unitId, reload]);

  async function mutate(target: string, data: unknown, confirmed: () => void) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await tenantApi(companyId, target, { method: "POST", ...jsonBody(data) }, userId, unitId);
      confirmed();
      setNotice("Agenda atualizada.");
      setReload(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a agenda.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Bloqueios desta unidade">
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <p role="status">{notice}</p>}
      {!list ? error
        ? <button type="button" onClick={() => { setError(""); setReload(value => value + 1); }}>Tentar carregar novamente</button>
        : <p role="status">Consultando bloqueios…</p>
        : <>
          <p>Horários no fuso {list.timezone}. Agendamentos existentes devem ser resolvidos antes de bloquear o período.</p>
          <form className="k-ops-form" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            const data = { startsLocal: fields.get("startsLocal"), endsLocal: fields.get("endsLocal"), reason: fields.get("reason") };
            const signature = JSON.stringify(data);
            if (attempt.current?.signature !== signature) attempt.current = { signature, id: crypto.randomUUID() };
            void mutate(path, { ...data, id: attempt.current.id }, () => { attempt.current = null; form.reset(); });
          }}>
            <label>Início do bloqueio<input name="startsLocal" type="datetime-local" required /></label>
            <label>Fim do bloqueio<input name="endsLocal" type="datetime-local" required /></label>
            <label>Motivo do bloqueio<input name="reason" maxLength={300} required /></label>
            <button className="k-button-primary" disabled={busy}>Bloquear agenda</button>
          </form>
          {list.blocks.length > 0 && <ul>
            {list.blocks.map(block => (
              <li key={block.id}>
                {companyDateTime(block.startsAt, list.timezone)} a {companyDateTime(block.endsAt, list.timezone)} · {block.reason}
                <button type="button" className="k-button-secondary" disabled={busy}
                  onClick={() => void mutate(`${path}/${block.id}/cancel`, {}, () => {})}>Cancelar bloqueio</button>
              </li>
            ))}
          </ul>}
        </>}
    </section>
  );
}
