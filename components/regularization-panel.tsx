"use client";
import { FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { jsonBody, tenantApi } from "@/lib/api";
import { getCommercialState } from "@/lib/commercial-state";
import { useAuth } from "./auth-provider";
import type { PendingCheckout, Regularization } from "@/lib/contracts";
import { PlanCatalog } from "./plans/plan-catalog";
import { SaasAmendmentsPanel } from "./plans/saas-amendments-panel";
import { PlanFaq } from "./plans/plan-faq";
import { selectPlanInterval } from "@/lib/plan-presentation";
import { commercialStatuses, date, gatewayNames, money, safeHttpsUrl } from "@/lib/commercial";
function PaymentStep({ compact, children }: { compact: boolean; children: ReactNode }) {
  return compact ? <section className="k-owner-payment" aria-label="Pagamento do plano selecionado">{children}</section> : <>{children}</>;
}
export function PendingPayment({ payment, compact = false }: { payment: PendingCheckout; compact?: boolean }) {
  const url = payment.creationState === "CREATED" ? safeHttpsUrl(payment.checkoutUrl) : null;
  if (compact) return <section className="commercial-panel k-owner-payment" aria-label="Pagamento pendente"><h2>Pagamento pendente</h2><p>Aguardando a confirmação do pagamento para regularizar seu acesso.</p>{url && <a className="commercial-primary" href={url} target="_blank" rel="noopener noreferrer">Continuar pagamento ↗</a>}</section>;
  return <section className="commercial-panel"><h2>Pagamento pendente</h2><p>Referência: {payment.id}</p><p>{gatewayNames[payment.gateway as keyof typeof gatewayNames] ?? payment.gateway} · {payment.billingInterval === "YEARLY" ? "Anual" : "Mensal"}</p>
    {url ? <a className="commercial-primary" href={url} target="_blank" rel="noopener noreferrer">Continuar pagamento ↗</a> : <p>O pagamento aguarda confirmação ou reconciliação. Atualize o estado antes de tentar outra compra. Se continuar pendente, entre em contato com o responsável pelo atendimento.</p>}
    <p>O retorno do provedor não confirma pagamento. A assinatura será atualizada após confirmação pelo backend.</p>
  </section>;
}
export function RegularizationPanel({ companyId, state, recovery = false, plansOnly = false, compactRecovery = false }: { companyId: string; state?: Regularization; recovery?: boolean; plansOnly?: boolean; compactRecovery?: boolean }) {
  const { profile } = useAuth();
  const userId = profile?.user.id ?? "";
  const [localData, setData] = useState<Regularization | null>(null);
  const data = state ?? localData;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [planId, setPlanId] = useState("");
  const [interval, setInterval] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [gateway, setGateway] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [taxId, setTaxId] = useState("");
  const operation = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const load = useCallback(async (refresh = true) => {
    setLoading(true); setError("");
    try { setData(await getCommercialState(companyId, userId, refresh)); }
    catch (err) { setData(null); setError(err instanceof Error ? err.message : "Não foi possível carregar a assinatura."); }
    finally { setLoading(false); }
  }, [companyId, userId]);
  useEffect(() => {
    const refresh = () => { if (!operation.current) void load(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const timer = setTimeout(() => void load(false), 0);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);
  const canManage = data?.billingManagementAllowed !== false;
  const quote = data?.recoveryQuote;
  const plan = data?.plans?.find(p => p.id === (planId || data?.recommendedPlanId));
  const checkoutPlan = quote?.planId ?? plan?.id;
  const checkoutInterval = quote?.billingInterval ?? interval;
  const checkoutGateway = quote?.provider ?? gateway;
  const checkoutRecurring = !quote && recurring;
  const provider = data?.gateways?.find(g =>
    g.provider === checkoutGateway && (!quote || quote.environment === g.environment));
  const selectedPrice = quote?.amountCents ?? (plan ? interval === "YEARLY" ? plan.yearlyPriceCents : plan.monthlyPriceCents : null);
  const checkoutPriceAvailable = typeof selectedPrice === "number" && selectedPrice > 0;
  async function checkout(event: FormEvent) {
    event.preventDefault();
    if (!canManage || operation.current || !checkoutPlan || !provider?.capabilities.checkout || data?.pendingCheckout || !checkoutPriceAvailable) return;
    if (checkoutRecurring && !provider.capabilities.recurring) return;
    operation.current = true; setBusy(true); setError(""); setMessage("");
    const signature = JSON.stringify([companyId, checkoutPlan, checkoutInterval, checkoutGateway, checkoutRecurring, provider.environment, quote?.amountCents]);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    try {
      await tenantApi(companyId, "/billing/checkout", { method: "POST", ...jsonBody({ planId: checkoutPlan, billingInterval: checkoutInterval, gateway: checkoutGateway, idempotencyKey: attempt.current.key, recurring: checkoutRecurring, ...(quote ? { expectedAmountCents: quote.amountCents } : {}), ...(checkoutGateway === "ASAAS" ? { taxId: taxId.replace(/\D/g, "") } : {}) }) });
      setMessage("Solicitação de checkout recebida. Confira o pagamento pendente abaixo.");
      await load();
    } catch (err) {
      const failure = err instanceof Error ? err.message : "Não foi possível iniciar o pagamento.";
      await load();
      setError(failure);
    } finally { setTaxId(""); operation.current = false; setBusy(false); }
  }
  async function cancel(atPeriodEnd: boolean) {
    const prompt = atPeriodEnd
      ? "Encerrar a assinatura ao fim do período pago? O acesso permanece até a data exibida."
      : "Cancelar a assinatura imediatamente? O acesso comercial poderá ser encerrado. Esta ação não solicita estorno.";
    if (!canManage || operation.current || !data?.subscription || !window.confirm(prompt)) return;
    operation.current = true; setBusy(true); setError(""); setMessage("");
    try { await tenantApi(companyId, `/billing/subscriptions/${encodeURIComponent(data.subscription.id)}/cancel`, { method: "POST", ...jsonBody({ atPeriodEnd }) }); await load(); setMessage(atPeriodEnd ? "Encerramento agendado para o fim do período pago." : "Solicitação de cancelamento concluída. Confira o estado atualizado."); }
    catch (err) { const failure = (err as Error).message; await load(); setError(failure); }
    finally { operation.current = false; setBusy(false); }
  }
  return <div className={`kalend-ui k-billing-page${plansOnly ? " k-billing-plans-only" : ""}${compactRecovery ? " k-billing-recovery" : ""}`}>{!plansOnly && !compactRecovery && <header className="commercial-heading"><div><h2>Assinatura e pagamentos</h2><p>Escolha o plano adequado à empresa. O plano do trial não limita sua escolha.</p></div><button disabled={loading || busy} onClick={() => void load()}>Atualizar estado</button></header>}
    {loading && !state ? <div role="status" className="commercial-skeleton">Carregando assinatura e planos…</div> : <>
      {error && <div className="commercial-notice" role="alert"><p>{error}</p><button disabled={busy} onClick={() => void load()}>Tentar novamente</button></div>}
      {data && <>{!plansOnly && !compactRecovery && <section className="commercial-panel"><h2>{commercialStatuses[data.financial.status ?? "NO_SUBSCRIPTION"] ?? data.financial.status ?? "Sem assinatura"}</h2><p>{!data.financial.requiresAction && !data.trial.expired ? "Acesso comercial permitido pela assinatura." : data.trial.expired ? "Seu período de teste terminou. Escolha um plano para regularizar a assinatura." : "Sua assinatura precisa de regularização para liberar o acesso comercial."}</p><p>Sua sessão permanece autenticada.</p>
        {data.subscription && <><dl className="commercial-details"><div><dt>Plano atual</dt><dd>{data.subscription.planName}</dd></div><div><dt>Intervalo</dt><dd>{data.subscription.billingInterval === "YEARLY" ? "Anual" : "Mensal"}</dd></div><div><dt>Fim do trial</dt><dd>{date(data.subscription.trialEndsAt)}</dd></div><div><dt>Fim do período</dt><dd>{date(data.subscription.currentPeriodEnd)}</dd></div>{data.subscription.graceEndsAt && <div><dt>Fim do período de graça</dt><dd>{date(data.subscription.graceEndsAt)}</dd></div>}<div><dt>Cancelamento ao fim do período</dt><dd>{data.subscription.cancelAtPeriodEnd ? "Solicitado" : "Não solicitado"}</dd></div></dl>{canManage && !recovery && data.subscription.status !== "CANCELED" && <button disabled={busy} onClick={() => void cancel(false)}>Cancelar assinatura imediatamente</button>}{canManage && !recovery && data.subscription.canCancelAtPeriodEnd && <button disabled={busy} onClick={() => void cancel(true)}>Encerrar ao fim do período pago</button>}</>}
      </section>}
      {!canManage ? <p>Solicite a gestão da assinatura a uma pessoa com acesso a todas as unidades da empresa.</p> : data.pendingCheckout ? <PendingPayment payment={data.pendingCheckout} compact={compactRecovery} /> : <form id="escolher-plano" className="commercial-panel commercial-form" onSubmit={checkout}>{!plansOnly && !compactRecovery && <><h2>{quote ? "Regularizar assinatura" : "Escolher um plano"}</h2>{!quote && <p>Confira os recursos e valores disponíveis. As condições finais serão apresentadas antes de iniciar o pagamento.</p>}</>}{compactRecovery && <h2>{quote ? "Regularizar assinatura" : "Escolha seu plano"}</h2>}<fieldset disabled={busy}>
        {quote ? <p>{quote.planName ?? data.subscription?.planName ?? "Plano contratado"} · {quote.billingInterval === "YEARLY" ? "Anual" : "Mensal"} · {gatewayNames[quote.provider]}</p> : <PlanCatalog compact={compactRecovery} plans={(data.plans ?? [])} interval={interval} onInterval={setInterval} selectedId={plan?.id} disabled={busy} onSelect={p => { setPlanId(p.id); setInterval(selectPlanInterval(p, interval)); }} />}
        {(!compactRecovery || checkoutPlan) && <PaymentStep compact={compactRecovery}>{compactRecovery && plan && <h3>Plano selecionado: {plan.name}</h3>}{!quote && <label>Meio de pagamento<select value={gateway} onChange={e => { setGateway(e.target.value); setRecurring(false); setTaxId(""); }} required><option value="">Selecione um provedor</option>{(data.gateways ?? []).filter(g => g.capabilities.checkout).map(g => <option key={g.provider} value={g.provider}>{gatewayNames[g.provider]}{!plansOnly && !compactRecovery ? ` · ${g.environment === "SANDBOX" ? "Sandbox" : "Produção"}` : ""}</option>)}</select></label>}
        {quote && !provider?.capabilities.checkout ? <p>O provedor do contrato está indisponível para regularização no momento.</p> : !(data.gateways ?? []).length && <p>Nenhum provedor habilitado para pagamento no momento.</p>}
        {provider?.capabilities.limitation && <p className="commercial-notice">{provider.capabilities.limitation}</p>}
        {!quote && provider?.capabilities.recurring && <label className="commercial-check"><input type="checkbox" checked={recurring} onChange={e => setRecurring(e.target.checked)} />Pagamento recorrente</label>}
        {checkoutGateway === "ASAAS" && <label>CPF ou CNPJ do pagador<input required inputMode="numeric" autoComplete="off" maxLength={18} value={taxId} onChange={e => setTaxId(e.target.value)} /><small>Enviado apenas para iniciar esta cobrança.</small></label>}
        {checkoutPlan && <p>{checkoutPriceAvailable ? <>Total selecionado: {money(selectedPrice!)}.{!compactRecovery && " O backend valida o valor ao criar a compra."}</> : "Preço não configurado para este intervalo."}</p>}
        <button className="commercial-primary" disabled={!checkoutPlan || !provider || !provider.capabilities.checkout || !checkoutPriceAvailable}>{compactRecovery ? "Continuar para pagamento" : "Iniciar checkout"}</button></PaymentStep>}
      </fieldset></form>}
      </>}
    {!plansOnly && !compactRecovery && !recovery && data && canManage &&
      <SaasAmendmentsPanel key={companyId} companyId={companyId} plans={data.plans ?? []} currentPlanId={data.subscription?.planId} />}
    {!plansOnly && !compactRecovery && <PlanFaq />}{!plansOnly && !compactRecovery && data && canManage && !quote && !data.pendingCheckout && (data.plans ?? []).length > 0 && <section className="k-plans-final"><h2>Pronto para escolher?</h2><p>Revise o plano, o período e o meio de pagamento antes de continuar.</p><a className="k-link-button" href="#escolher-plano">Revisar escolha e continuar</a></section>}</>}{busy && <p role="status">Processando solicitação…</p>}{message && <p className="commercial-notice" role="status">{message}</p>}
  </div>;
}
