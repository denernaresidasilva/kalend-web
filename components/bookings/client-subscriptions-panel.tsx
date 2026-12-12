"use client";
import { useEffect, useRef, useState } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { money } from "@/lib/money";
import { ClientServiceGatewaySettings } from "./client-service-gateway-settings";
type Enrollment = {
  id: string;
  definitionId: string;
  agreements?: { status: string; amountCents: number; startsAt: string }[];
  status: string;
  suspensionReason: string | null;
  nextRenewalAt: string;
  company: { timezone: string };
  customer: { name: string };
  definition: {
    name: string;
    cycleMonths: number;
    discountBps: number;
    loyaltyBonusPoints: number;
    terms: string;
    product: { priceCents: number };
  };
  cycles: Array<{
    id: string;
    ordinal: number;
    startsAt: string;
    endsAt: string;
    status: string;
    paidAt: string | null;
    payments?: {
      channel: string;
      amountCents: number;
      refundedCents?: number;
      status: string;
    }[];
  }>;
  events: Array<{ type: string; reason: string; createdAt: string }>;
};
const labels: Record<string, string> = {
  ACTIVE: "Ativo",
  SUSPENDED: "Suspenso",
  CANCELLED: "Cancelado",
  PAID: "Pago",
  DUE: "Aguardando pagamento",
  APPROVED: "Aprovado",
  DECLINED: "Recusado",
  PROCESSING: "Em processamento",
  PENDING: "Pendente",
  REFUNDED: "Estornado",
  CREATING: "Preparando checkout",
  CARD_RENEWAL_PAID: "Renovação no cartão",
  CARD_RENEWAL_DUE: "Aguardando pagamento",
  REFUND_REVIEW: "Revisão após estorno",
  SUSPEND: "Suspensão",
  RESUME: "Reativação",
  CANCEL: "Cancelamento",
  MANUAL_RENEWAL_PAID: "Ciclo pago",
  MANUAL_RENEWAL_DUE: "Renovação pendente",
};
export function ClientSubscriptionsPanel({
  companyId,
  userId,
  unitId = null,
  own = false,
  manager = false,
  revision = 0,
}: {
  companyId: string;
  userId: string;
  unitId?: string | null;
  own?: boolean;
  manager?: boolean;
  revision?: number;
}) {
  type Offer = {
    id: string;
    name: string;
    terms: string;
    description: string;
    product: { priceCents: number };
  };
  type Report = {
    active: number;
    monthlyCents: number;
    payments: {
      channel: string;
      status: string;
      _count: { _all: number };
      _sum: { amountCents: number; refundedCents?: number };
    }[];
  };
  const [offers, setOffers] = useState<Offer[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDetailsElement>(null);
  const [loadError, setLoadError] = useState("");
  const [rows, setRows] = useState<Enrollment[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    if (own)
      void tenantApi<Offer[]>(
        companyId,
        "/operations/client-subscriptions/offers",
        undefined,
        userId,
        unitId,
      )
        .then((v) => {
          if (live) setOffers(v);
        })
        .catch(() => {
          if (live) setOffers([]);
        });
    if (manager && !own)
      void tenantApi<Report>(
        companyId,
        "/operations/client-subscriptions/revenue",
        undefined,
        userId,
        unitId,
      )
        .then((v) => {
          if (live) setReport(v);
        })
        .catch(() => {
          if (live) setReport(null);
        });
    void tenantApi<Enrollment[]>(
      companyId,
      "/operations/client-subscriptions" + (own ? "/mine" : ""),
      undefined,
      userId,
      unitId,
    )
      .then((r) => {
        if (live) {
          setRows(r);
          if (
            own &&
            r.some(
              (x) =>
                x.suspensionReason === "OVERDUE" ||
                x.cycles.some(
                  (c) =>
                    c.status === "DUE" &&
                    c.payments?.some((p) => p.status === "DECLINED"),
                ),
            )
          )
            dialog.current?.showModal?.();
          setLoadError("");
        }
      })
      .catch((e) => {
        if (live)
          setLoadError(
            e instanceof Error ? e.message : "Falha ao carregar clubes.",
          );
      });
    return () => {
      live = false;
    };
  }, [companyId, userId, unitId, own, manager, revision, refresh]);
  async function card(path: string, amountCents?: number) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await tenantApi<{ checkoutUrl?: string }>(
        companyId,
        "/operations/client-subscriptions/" + path,
        {
          method: "POST",
          ...jsonBody(amountCents ? { accepted: true, amountCents } : {}),
        },
        userId,
        unitId,
      );
      if (amountCents) {
        const url = new URL(result.checkoutUrl ?? "");
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          !/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname)
        )
          throw Error("Destino de pagamento inválido.");
        window.location.assign(url.href);
      } else if (path.endsWith("/sync-card"))
        setNotice(
          "Consulta concluída. Confira a situação dos ciclos no histórico.",
        );
      else
        setNotice(
          "Cobrança automática cancelada. Para trocar o cartão, autorize uma nova renovação. O período pago foi preservado.",
        );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível atualizar a cobrança.",
      );
    } finally {
      setBusy(false);
      setRefresh((n) => n + 1);
    }
  }
  function checkout(path: string, amount: number) {
    return (
      <form
        className="k-ops-form"
        onSubmit={(e) => {
          e.preventDefault();
          void card(path, amount);
        }}
      >
        <label>
          <input type="checkbox" required /> Aceito os termos do clube e a
          renovação mensal de {money(amount)} no ambiente de testes do Mercado
          Pago.
        </label>
        <button className="k-button-secondary" disabled={busy}>
          Autorizar cartão de teste no Mercado Pago
        </button>
      </form>
    );
  }
  async function change(id: string, action: string, reason: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await tenantApi(
        companyId,
        "/operations/client-subscriptions/" +
          id +
          (own ? "/cancel" : "/change"),
        {
          method: "POST",
          ...jsonBody({
            ...(!own ? { action } : {}),
            reason,
            idempotencyKey: crypto.randomUUID(),
          }),
        },
        userId,
        unitId,
      );
      setRefresh((n) => n + 1);
      setNotice(
        "Alteração registrada. O histórico de pagamentos permanece disponível.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível alterar o clube.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      {own && (
        <dialog
          ref={dialog}
          aria-labelledby="club-payment-title"
          style={{
            margin: "auto",
            maxWidth: "min(92vw,28rem)",
            border: 0,
            borderRadius: 16,
            padding: 24,
          }}
        >
          <h2 id="club-payment-title">Confira sua mensalidade</h2>
          <p>
            Há uma renovação pendente ou recusada. Os benefícios do novo ciclo
            dependem da confirmação do pagamento.
          </p>
          <form method="dialog" className="k-ops-form">
            <button
              className="k-button-secondary"
              onClick={() => {
                if (panel.current) {
                  panel.current.open = true;
                  panel.current.scrollIntoView();
                }
              }}
            >
              Ver opções de renovação
            </button>
            <button>Fechar</button>
          </form>
        </dialog>
      )}
      <details ref={panel} className="k-package-settings">
        <summary>Clubes e renovações dos clientes</summary>
        {manager && !own && (
          <ClientServiceGatewaySettings
            companyId={companyId}
            userId={userId}
            unitId={unitId}
          />
        )}
        <p>
          Cada período libera benefícios após a confirmação do pagamento.
          Antecipações valem a partir do início do ciclo.
        </p>
        {manager && !own && report && (
          <section>
            <h3>Receita dos clubes</h3>
            <p>
              {report.active} contratos automáticos ativos com período pago ·{" "}
              {money(report.monthlyCents)} por mês em sandbox.
            </p>
            <h4>Pagamentos criados nos últimos 30 dias</h4>
            {report.payments.map((p) => (
              <p key={p.channel + p.status}>
                {p.channel === "PDV" ? "PDV" : "Cartão de teste"} ·{" "}
                {labels[p.status] ?? p.status} · {p._count._all} ·{" "}
                {money(p._sum.amountCents)}
                {p._sum.refundedCents
                  ? " · estornos " +
                    money(p._sum.refundedCents) +
                    " · saldo " +
                    money(p._sum.amountCents - p._sum.refundedCents)
                  : ""}
              </p>
            ))}
            <small>
              Valores brutos por situação. As vendas do PDV já constam no caixa.
              Os testes de cartão não compõem a receita real.
            </small>
          </section>
        )}
        {own &&
          offers
            .filter((o) => !rows.some((r) => r.definitionId === o.id))
            .map((o) => (
              <article key={o.id} className="k-package-wallet">
                <h3>{o.name}</h3>
                <p>{o.description}</p>
                <p>{o.terms}</p>
                {checkout("offers/" + o.id + "/checkout", o.product.priceCents)}
              </article>
            ))}
        {loadError && <Alert tone="danger">{loadError}</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}
        {rows.length === 0 && <p>Nenhum clube encontrado.</p>}
        {rows.map((r) => {
          const agreement = r.agreements?.[0];
          const date = (v: string) =>
            new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: r.company.timezone,
            }).format(new Date(v));
          return (
            <article key={r.id} className="k-package-wallet">
              <h3>{r.definition.name}</h3>
              <p>
                {r.customer.name} · {labels[r.status] ?? r.status}
                {r.suspensionReason === "OVERDUE"
                  ? " · período pago encerrado"
                  : ""}
              </p>
              <p>
                {agreement
                  ? "Cartão de teste · " +
                    (labels[agreement.status] ?? agreement.status)
                  : "Renovação no PDV"}{" "}
                ·{" "}
                {money(
                  agreement?.amountCents ?? r.definition.product.priceCents,
                )}{" "}
                por {r.definition.cycleMonths} mês(es).
              </p>
              <p>
                Desconto em serviços: {r.definition.discountBps / 100}% · pontos
                adicionais por atendimento elegível:{" "}
                {r.definition.loyaltyBonusPoints}.
              </p>
              <p>
                Próxima renovação prevista em {date(r.nextRenewalAt)}.{" "}
                {!agreement &&
                  "Para renovar presencialmente, solicite o pagamento no balcão."}
              </p>
              <p>{r.definition.terms}</p>
              {own &&
                offers.some((o) => o.id === r.definitionId) &&
                r.status !== "CANCELLED" &&
                r.suspensionReason !== "MANUAL" &&
                (!agreement || agreement.status === "PENDING") &&
                checkout(r.id + "/checkout", r.definition.product.priceCents)}
              {(manager || own) && agreement && (
                <button
                  type="button"
                  disabled={busy}
                  className="k-button-secondary"
                  onClick={() => void card(r.id + "/sync-card")}
                >
                  Consultar pagamentos no Mercado Pago
                </button>
              )}
              {(manager || own) && agreement && (
                <form
                  className="k-ops-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void card(r.id + "/stop-card");
                  }}
                >
                  <label>
                    <input type="checkbox" required /> Encerrar a cobrança
                    automática. Para mudar de cartão será necessário autorizar
                    uma nova cobrança.
                  </label>
                  <button
                    className="k-button-secondary"
                    disabled={busy || agreement.status === "CREATING"}
                  >
                    Cancelar cobrança no cartão
                  </button>
                </form>
              )}
              <details>
                <summary>Períodos e histórico</summary>
                {r.cycles.map((c) => (
                  <p key={c.id}>
                    Ciclo {c.ordinal}: {date(c.startsAt)} até {date(c.endsAt)} ·{" "}
                    {labels[c.status] ?? c.status}
                    {c.payments?.map((p, i) => (
                      <span key={i}>
                        {" "}
                        · {p.channel === "PDV"
                          ? "PDV"
                          : "Mercado Pago (teste)"}{" "}
                        · {labels[p.status] ?? p.status} ·{" "}
                        {money(p.amountCents)}
                        {p.refundedCents
                          ? " · estorno de " + money(p.refundedCents)
                          : ""}
                      </span>
                    ))}
                    {c.paidAt ? " · pagamento em " + date(c.paidAt) : ""}
                  </p>
                ))}
                {r.events.map((e, i) => (
                  <p key={i}>
                    {date(e.createdAt)} · {labels[e.type] ?? e.type} ·{" "}
                    {e.reason}
                  </p>
                ))}
              </details>
              {(manager || (own && !agreement)) && (
                <form
                  className="k-ops-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void change(
                      r.id,
                      own ? "CANCEL" : String(f.get("action")),
                      String(f.get("reason")),
                    );
                  }}
                >
                  {!own && (
                    <label>
                      Ação no clube
                      <select name="action">
                        <option value="SUSPEND">Suspender benefícios</option>
                        <option value="RESUME">
                          Reativar período pago vigente
                        </option>
                        {!agreement && (
                          <option value="CANCEL">Cancelar renovação</option>
                        )}
                      </select>
                    </label>
                  )}
                  <label>
                    Motivo da alteração
                    <input name="reason" required maxLength={1000} />
                  </label>
                  <p>
                    O cancelamento encerra renovações; o período já pago
                    continua válido até o vencimento. Estornos são tratados
                    separadamente no PDV. A suspensão interrompe benefícios até
                    reativação.
                  </p>
                  <button
                    className="k-button-secondary"
                    disabled={busy || (own && r.status === "CANCELLED")}
                  >
                    {own
                      ? "Cancelar renovação do clube"
                      : "Registrar alteração do clube"}
                  </button>
                </form>
              )}
            </article>
          );
        })}
      </details>
    </Card>
  );
}
