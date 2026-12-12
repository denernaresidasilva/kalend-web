"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, jsonBody, tenantApi } from "@/lib/api";
import { date, money, safeHttpsUrl } from "@/lib/commercial";
import type { PublicPlan } from "@/lib/contracts";

type Request = { kind: "ADDON"; offerId: string; quantity: number }
  | { kind: "UPGRADE" | "NEXT_PLAN"; targetPlanId: string };
type Quote = {
  name: string; startsAt: string; endsAt: string;
  creditCents: number; debitCents: number; amountCents: number;
};
type Order = Quote & {
  id: string; kind: Request["kind"]; quantity: number; activatedAt: string | null;
  cancellationRequestedAt: string | null;
  payment: { status: string; checkoutUrl: string | null; creationState: string; refundedAmountCents: number };
};
type State = {
  canPurchase: boolean;
  canChangePlan: boolean;
  offers: Array<{ id: string; name: string; unitPriceCents: number; maxQuantity: number; billingInterval: "MONTHLY" | "YEARLY" }>;
  orders: Order[];
};
const statuses: Record<string, string> = {
  PENDING: "Aguardando pagamento", APPROVED: "Pago", FAILED: "Recusado",
  CANCELED: "Cancelado", REFUNDED: "Estornado", OVERDUE: "Vencido",
};

export function SaasAmendmentsPanel({ companyId, plans, currentPlanId }: {
  companyId: string; plans: PublicPlan[]; currentPlanId?: string;
}) {
  const [state, setState] = useState<State | null>(null);
  const [offerId, setOfferId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [target, setTarget] = useState("");
  const [preview, setPreview] = useState<{ input: Request; quote: Quote; key: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    try { setState(await tenantApi<State>(companyId, "/billing/amendments")); }
    catch (err) {
      if (err instanceof ApiError && err.status === 404) setState(null);
      else setError("Não foi possível consultar adicionais e trocas de plano.");
    }
  }, [companyId]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !inFlight.current) void load();
    };
    const initial = setTimeout(refresh, 0);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(initial);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  async function write(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : "Não foi possível concluir a operação."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  function quote(input: Request) {
    return write(async () => {
      setPreview(null);
      const result = await tenantApi<Quote>(companyId, "/billing/amendments/quote", {
        method: "POST", ...jsonBody(input),
      });
      setPreview({ input, quote: result, key: crypto.randomUUID() });
    });
  }
  const offer = state?.offers.find(item => item.id === offerId);
  if (!state || (!state.canPurchase && !state.orders.length)) return error ? <p role="alert">{error}</p> : null;
  return <section className="commercial-panel" aria-label="Adicionais e alterações do plano">
    <h2>Adicionais e alterações do plano</h2>
    {error && <p role="alert">{error}</p>}
    {state.canPurchase && <fieldset disabled={busy}>
      {!!state.offers.length && <>
        <label>Adicional<select value={offerId} onChange={event => {
          setOfferId(event.target.value); setQuantity(1); setPreview(null);
        }}>
          <option value="">Selecione um adicional</option>
          {state.offers.map(item => <option key={item.id} value={item.id}>
            {item.name} · {money(item.unitPriceCents)} por unidade/{item.billingInterval === "YEARLY" ? "ano" : "mês"}
          </option>)}
        </select></label>
        {offer && <>
          <label>Quantidade<input inputMode="numeric" type="number" value={quantity} min={1} max={offer.maxQuantity}
            onChange={event => { setQuantity(event.target.valueAsNumber || 0); setPreview(null); }} /></label>
          <button type="button" disabled={quantity < 1 || quantity > offer.maxQuantity}
            onClick={() => void quote({ kind: "ADDON", offerId, quantity })}>Cotar adicional</button>
        </>}
      </>}
      {state.canChangePlan && <>
        <label>Plano de destino<select value={target} onChange={event => { setTarget(event.target.value); setPreview(null); }}>
          <option value="">Selecione um plano</option>
          {plans.filter(plan => plan.id !== currentPlanId).map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </select></label>
        <button type="button" disabled={!target} onClick={() => void quote({ kind: "UPGRADE", targetPlanId: target })}>Cotar upgrade neste período</button>
        <button type="button" disabled={!target} onClick={() => void quote({ kind: "NEXT_PLAN", targetPlanId: target })}>Cotar troca no próximo período</button>
      </>}
      {preview && <section aria-label="Cotação da alteração">
        <h3>{preview.quote.name}</h3>
        <p>Vigência de {date(preview.quote.startsAt)} a {date(preview.quote.endsAt)}</p>
        {preview.quote.creditCents > 0 && <p>Valor proporcional {money(preview.quote.debitCents)} · Crédito {money(preview.quote.creditCents)}</p>}
        <p>Total a pagar {money(preview.quote.amountCents)}</p>
        <button type="button" onClick={() => void write(async () => {
          await tenantApi(companyId, "/billing/amendments/checkout", {
            method: "POST", ...jsonBody({ ...preview.input, expectedAmountCents: preview.quote.amountCents, idempotencyKey: preview.key }),
          });
          setPreview(null);
          await load();
        })}>Confirmar e gerar checkout</button>
      </section>}
    </fieldset>}
    {!!state.orders.length && <ul>{state.orders.map(order => {
      const url = ["PENDING", "FAILED", "OVERDUE"].includes(order.payment.status) && order.payment.creationState === "CREATED" ? safeHttpsUrl(order.payment.checkoutUrl) : null;
      const canCancel = !order.cancellationRequestedAt && ((order.payment.status === "PENDING" && order.payment.creationState === "READY")
        || (order.kind !== "NEXT_PLAN" && order.payment.status === "APPROVED"));
      return <li key={order.id}>
        <strong>{order.name}</strong> · {order.quantity} · {money(order.debitCents - order.creditCents)}
        <p>{statuses[order.payment.status] ?? order.payment.status} · {date(order.startsAt)} a {date(order.endsAt)}</p>
        {order.payment.status === "APPROVED" && !order.activatedAt && <p>Pagamento recebido. A alteração aguarda revisão.</p>}
        {order.payment.refundedAmountCents > 0 && <p>Estorno {money(order.payment.refundedAmountCents)}</p>}
        {order.cancellationRequestedAt && <p>{order.payment.status === "APPROVED" ? "Encerramento ao fim da vigência." : "Solicitação encerrada."}</p>}
        {url && <a href={url} target="_blank" rel="noopener noreferrer">Continuar pagamento</a>}
        {canCancel && <button type="button" disabled={busy} onClick={() => void write(async () => {
          await tenantApi(companyId, `/billing/amendments/${encodeURIComponent(order.id)}/cancel`, { method: "POST" });
          await load();
        })}>{order.payment.status === "APPROVED" ? "Encerrar ao fim da vigência" : "Cancelar solicitação"}</button>}
      </li>;
    })}</ul>}
  </section>;
}
