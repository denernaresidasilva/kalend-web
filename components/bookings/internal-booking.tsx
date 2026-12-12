"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { jsonBody, tenantApi } from "@/lib/api";

type Scope = { companyId: string; userId: string; unitId: string | null; timezone: string; onConfirmed: () => void };
type Service = { id: string; name: string; active: boolean };
type Professional = { id: string; displayName: string; active: boolean; services: Array<{ serviceId: string }> };
type Customer = { id: string; name: string; phone?: string | null };

export function InternalBooking(scope: Scope) {
  const [open, setOpen] = useState(false);
  return <Card><details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Registrar agendamento</summary>
    {open && <BookingForm {...scope} />}
  </details></Card>;
}

function BookingForm({ companyId, userId, unitId, timezone, onConfirmed }: Scope) {
  const [catalog, setCatalog] = useState<{ services: Service[]; professionals: Professional[]; customers: Customer[] }>();
  const [serviceId, setServiceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const attempt = useRef<{ signature: string; id: string } | null>(null);

  useEffect(() => {
    let live = true;
    const get = <T,>(path: string) => tenantApi<T>(companyId, "/booking/" + path, undefined, userId, unitId);
    void Promise.all([get<Service[]>("services"), get<Professional[]>("professionals"), get<Customer[]>("customers")])
      .then(([services, professionals, customers]) => { if (live) setCatalog({ services, professionals, customers }); })
      .catch(cause => { if (live) setError(cause instanceof Error ? cause.message : "Não foi possível carregar os dados da agenda."); });
    return () => { live = false; };
  }, [companyId, userId, unitId]);

  async function submit(form: HTMLFormElement) {
    const fields = new FormData(form);
    const data = {
      customerId: fields.get("customerId"), serviceId,
      professionalId: fields.get("professionalId"), startsLocal: fields.get("startsLocal"),
      ...(fields.get("renewAtCounter")==="on"?{renewAtCounter:true}:{}),
      customerAgreed: fields.get("customerAgreed") === "on",
    };
    const signature = JSON.stringify(data);
    if (attempt.current?.signature !== signature) attempt.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await tenantApi(companyId, "/booking/requests/internal", {
        method: "POST", ...jsonBody({ ...data, idempotencyKey: attempt.current.id }),
      }, userId, unitId);
      attempt.current = null;
      form.reset();
      setServiceId("");
      setNotice("Agendamento confirmado.");
      onConfirmed();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar o agendamento.");
    } finally { setBusy(false); }
  }

  const professionals = catalog?.professionals.filter(pro => pro.active && pro.services.some(link => link.serviceId === serviceId)) ?? [];
  return <>
    {error && <Alert tone="danger">{error}</Alert>}
    {notice && <p role="status">{notice}</p>}
    {!catalog && !error && <p role="status">Carregando dados da agenda…</p>}
    {catalog && <form className="k-ops-form" onSubmit={event => { event.preventDefault(); void submit(event.currentTarget); }}>
      <label>Cliente cadastrado<select aria-label="Cliente cadastrado" name="customerId" defaultValue="" required>
        <option value="" disabled>Selecione um dos clientes recentes</option>
        {catalog.customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ""}</option>)}
      </select></label>
      <label>Serviço do agendamento<select aria-label="Serviço do agendamento" name="serviceId" value={serviceId} onChange={event => setServiceId(event.target.value)} required>
        <option value="" disabled>Selecione</option>
        {catalog.services.filter(service => service.active).map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
      </select></label>
      <label>Profissional do agendamento<select key={serviceId} aria-label="Profissional do agendamento" name="professionalId" defaultValue="" required>
        <option value="" disabled>Selecione</option>
        {professionals.map(pro => <option key={pro.id} value={pro.id}>{pro.displayName}</option>)}
      </select></label>
      <label>Início do agendamento<input name="startsLocal" type="datetime-local" required /></label>
      <p>Horário no fuso do estabelecimento ({timezone}).</p>
      <label><input name="renewAtCounter" type="checkbox" />O cliente aceitou renovar o clube vencido no balcão antes do atendimento.</label>
      <label><input name="customerAgreed" type="checkbox" required />O cliente concordou com o agendamento e recebeu as informações sobre os termos e a privacidade.</label>
      <button className="k-button-primary" disabled={busy}>Confirmar agendamento interno</button>
    </form>}
  </>;
}
