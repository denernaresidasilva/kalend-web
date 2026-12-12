"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
import { Alert } from "@/components/ui/alert";

type GatewayStatus = {
  gateway: "MERCADO_PAGO";
  environment: "SANDBOX" | "PRODUCTION";
  configured: boolean;
  webhookSecretConfigured: boolean;
  status: string;
  lastValidatedAt: string | null;
  recurringEnabled: boolean;
  limitation: string;
};

const statusLabel: Record<string, string> = {
  NOT_CONFIGURED: "Não configurado",
  PENDING_VALIDATION: "Aguardando validação completa",
  FAILED: "Validação falhou",
  CONNECTED: "Credencial validada; webhook ainda não homologado",
};

function httpStatus(error: unknown) {
  return typeof error === "object" && error !== null && "status" in error
    ? (error as { status?: unknown }).status
    : undefined;
}

export function ClientServiceGatewaySettings({
  companyId,
  userId,
  unitId = null,
}: {
  companyId: string;
  userId: string;
  unitId?: string | null;
}) {
  const [state, setState] = useState<GatewayStatus | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [environment, setEnvironment] = useState<"SANDBOX" | "PRODUCTION">(
    "SANDBOX",
  );
  const [credentials, setCredentials] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    return tenantApi<GatewayStatus>(
      companyId,
      "/operations/client-subscriptions/gateway",
      undefined,
      userId,
      unitId,
    );
  }, [companyId, userId, unitId]);

  useEffect(() => {
    let live = true;
    void load()
      .then((value) => {
        if (live) {
          setState(value);
          setEnvironment(value.environment);
        }
      })
      .catch((cause: unknown) => {
        if (!live) return;
        if (httpStatus(cause) === 404) setUnavailable(true);
        else setError(cause instanceof Error ? cause.message : "Falha ao carregar o gateway.");
      });
    return () => {
      live = false;
    };
  }, [load]);

  if (unavailable || (!state && !error)) return null;
  if (!state) return <Alert tone="danger">{error}</Alert>;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await tenantApi<GatewayStatus>(
        companyId,
        "/operations/client-subscriptions/gateway",
        {
          method: "POST",
          ...jsonBody({ environment, credentials, webhookSecret }),
        },
        userId,
        unitId,
      );
      setState(value);
      setCredentials("");
      setWebhookSecret("");
      form.reset();
      setNotice("Credenciais salvas de forma criptografada. Recorrência continua desabilitada.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar as credenciais.");
    } finally {
      setBusy(false);
    }
  }

  async function testCredentials() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await tenantApi<{
        credentials: string;
        webhook: string;
        integrationStatus: string;
        externalChargeCreated: boolean;
      }>(
        companyId,
        "/operations/client-subscriptions/gateway/test",
        { method: "POST" },
        userId,
        unitId,
      );
      const value = await load();
      setState(value);
      setNotice(
        result.credentials === "VALIDATED_READ_ONLY" &&
          result.webhook === "CONFIGURED_UNVERIFIED" &&
          !result.externalChargeCreated
          ? "Credencial válida em consulta sem cobrança. Webhook segue sem validação até receber um evento assinado."
          : "A validação não comprovou todos os requisitos da integração.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível validar a credencial.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="k-package-settings">
      <summary>Gateway das mensalidades de serviços</summary>
      <p>
        Esta conexão pertence a esta empresa e é separada do faturamento SaaS do
        KALEND. A recorrência no cartão está restrita ao sandbox. Configure os eventos de assinatura e pagamento autorizado no Mercado Pago para o caminho <code>/webhooks/client-services/{companyId}</code> da API.
      </p>
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {state && (
        <p>
          Mercado Pago · {state.environment === "SANDBOX" ? "Sandbox" : "Produção"} ·{" "}
          {statusLabel[state.status] ?? state.status}
          {state.configured ? " · credencial salva" : " · credencial ausente"}
          {state.webhookSecretConfigured ? " · segredo de webhook salvo" : ""}
          {state.recurringEnabled ? " · checkout de teste habilitado" : ""}
        </p>
      )}
      <form className="k-ops-form" onSubmit={save}>
        <label>
          Ambiente
          <select
            value={environment}
            onChange={(event) =>
              setEnvironment(event.target.value as "SANDBOX" | "PRODUCTION")
            }
          >
            <option value="SANDBOX">Sandbox</option>
            <option value="PRODUCTION">Produção</option>
          </select>
        </label>
        <label>
          Token privado da conta do estabelecimento
          <input
            type="password"
            autoComplete="new-password"
            required
            maxLength={16384}
            value={credentials}
            onChange={(event) => setCredentials(event.target.value)}
          />
        </label>
        <label>
          Segredo de assinatura do webhook
          <input
            type="password"
            autoComplete="new-password"
            required
            maxLength={16384}
            value={webhookSecret}
            onChange={(event) => setWebhookSecret(event.target.value)}
          />
        </label>
        <p>
          Os valores são enviados somente à API autenticada e não são exibidos
          depois de salvos. Não informe dados de cartão aqui.
        </p>
        <button className="k-button-primary" disabled={busy}>
          Salvar credenciais
        </button>
        <button
          type="button"
          className="k-button-secondary"
          disabled={busy || !state?.configured || !state.webhookSecretConfigured}
          onClick={() => void testCredentials()}
        >
          Validar credencial sem cobrança
        </button>
      </form>
      <p>{state?.limitation}</p>
    </details>
  );
}
