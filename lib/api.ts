import { withPendingMutation } from "./pwa-update";
import { parseCommercialIssue, type CommercialIssue } from "./commercial-errors";
// Public API base is supplied at build time. Never fall back to production.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL?.trim() || "").replace(/\/+$/, "");
const actionMessages: Record<string, string> = {
  CHECKOUT_PLAN_CAPACITY_EXCEEDED: "O plano escolhido tem limites menores que o uso atual da empresa. Escolha um plano compatível ou ajuste os recursos ativos antes de pagar.",
  SAAS_AMOUNT_BELOW_GATEWAY_MINIMUM: "O valor proporcional ficou abaixo do mínimo do provedor. Escolha outro adicional ou cote para o próximo ciclo.",
  SAAS_TERM_TOO_CLOSE_TO_END: "O período pago está perto do fim. Aguarde o próximo ciclo para esta compra.",
  SAAS_CHANGE_AT_PERIOD_END_REQUIRED: "Este plano deve ser contratado para o próximo período para preservar seus benefícios pagos.",
  SAAS_AMENDMENT_ALREADY_PAID: "Já existe uma alteração paga deste tipo para este período.",
  SAAS_PAID_CHANGE_REFUND_REQUIRED: "Este período foi pago. O cancelamento depende da confirmação de estorno.",
  CHECKOUT_PRICE_CHANGED: "O valor mudou. Revise o preço atualizado antes de continuar.",
  PAGE_VERSION_CHANGED: "Outra sessão atualizou a página. Recarregue o rascunho antes de salvar.",
  PAGE_TARGET_HIDDEN: "O destino do botão aponta para uma seção oculta. Ajuste a seção ou o destino.",
  PAGE_ASSET_NOT_PUBLISHED: "A imagem ou o vídeo ainda não foi liberado no catálogo de mídia.",
  TRIAL_OFFER_PLAN_UNAVAILABLE: "Escolha um plano público, ativo e habilitado para teste.",
  TRIAL_OFFER_ACTIVATIONS_CONFLICT: "A oferta já tem ativações. Confira o limite e mantenha o plano vinculado.",
  COMPANY_BILLING_ACCESS_REQUIRED: "A gestão da assinatura exige acesso a todas as unidades da empresa.",
  UNIT_ACCESS_CHANGED: "A política de unidades mudou. Recarregue antes de salvar.",
  UNIT_ACCESS_PENDING_WORK: "Há compromissos ou atendimentos nas unidades removidas. Acompanhe esses registros antes de limitar o profissional.",
  COMPANY_SETTINGS_ACCESS_REQUIRED: "Esta configuração compartilhada exige permissão para administrar todas as unidades.",
  UNIT_CONTEXT_CHANGED: "A unidade selecionada mudou. Atualize a página antes de continuar.",
  UNIT_ACCESS_REQUIRED: "Selecione uma unidade autorizada para continuar.",
  NO_ACTIVE_COMPANY: "Esta conta não possui uma empresa vinculada.",
  GLOBAL_PROVIDER_DISABLED: "O uso do WhatsApp para comunicação está desabilitado. Habilite o envio antes do teste.",
  CONNECTION_NOT_OPEN: "WhatsApp não conectado ou sessão fechada. Reconecte antes de enviar.",
  TEST_RECIPIENT_UNAVAILABLE: "Informe um telefone válido com DDI no seu perfil para receber o teste.",
  EVOLUTION_UNAVAILABLE: "A Evolution está indisponível.",
  EVOLUTION_TIMEOUT: "A Evolution não respondeu no prazo.",
  EVOLUTION_AUTH_FAILED: "A autenticação da Evolution é inválida.",
  EVOLUTION_FORBIDDEN: "A Evolution recusou o acesso à instância global.",
  EVOLUTION_RATE_LIMITED: "A Evolution limitou os envios. Aguarde antes de repetir.",
  EVOLUTION_INVALID_RESPONSE: "A Evolution retornou uma resposta inválida.",
  INTEGRATION_STATE_UNAVAILABLE: "Não foi possível verificar o estado da conexão WhatsApp.",
  INVALID_PHONE: "O telefone do destinatário é inválido.",
  INTEGRATION_BUSY: "A conexão está ocupada. Aguarde e tente novamente.",
  MESSAGE_ACCEPTANCE_UNKNOWN: "Não foi possível confirmar o envio. Verifique o destinatário antes de repetir.",
  SEND_TEST_FAILED_OR_UNCERTAIN: "Não foi possível confirmar o envio da mensagem de teste.",
  CONNECTION_TEST_REQUIRED: "Valide a conexão antes de habilitar o canal.",
};
const messages: Record<number, string> = {
  400: "Confira os campos informados e tente novamente.",
  401: "Sessão encerrada. Entre novamente.",
  403: "Acesso não autorizado. Verifique sua permissão e a origem de acesso.",
  404: "Registro não encontrado.",
  409: "A operação conflita com o estado atual do registro.",
  422: "Confira os campos informados e tente novamente.",
  429: "Muitas tentativas. Aguarde antes de tentar novamente.",
  500: "Não foi possível concluir a operação. Tente novamente mais tarde.",
  503: "Serviço ou integração indisponível. Tente novamente mais tarde.",
};
export class ApiError extends Error {
  constructor(public status: number, public issue?: CommercialIssue, public errorCode?: string) { super(issue ? (issue.code === "PLAN_LIMIT_REACHED" ? "O limite do plano foi atingido." : issue.code === "SUBSCRIPTION_REQUIRED" ? "Sua assinatura precisa de regularização." : "Recurso indisponível no plano atual.") : (errorCode && actionMessages[errorCode]) || messages[status] || "Não foi possível conectar ao serviço. Tente novamente."); }
}
let refreshFlight: Promise<void> | null = null;
let generation = 0;
let ended = false;
let channel: BroadcastChannel | undefined;
function syncChannel() {
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined" && !channel) {
    channel = new BroadcastChannel("kalend-session");
    channel.onmessage = ({ data }) => {
      if (data === "unit-changed" && typeof window !== "undefined") window.dispatchEvent(new Event("kalend:unit-changed"));
      if (data === "tenant-changed" && typeof window !== "undefined") window.dispatchEvent(new Event("kalend:tenant-changed"));
      if (data === "refreshed") generation++;
      if (data === "ended") endSession(false);
      if (data === "signed-in") { ended = false; generation++; window.dispatchEvent(new Event("kalend:signed-in")); }
    };
  }
  return channel;
}
function redirectToLogin(search = "") {
  if (typeof window !== "undefined" && !["/", "/planos", "/lp", "/termos", "/privacidade", "/ativar-cliente", "/confirmar-agendamento", "/recuperar-senha", "/convite-equipe"].includes(window.location.pathname) && !window.location.pathname.startsWith("/agendar/") && !window.location.pathname.startsWith("/avaliacoes/")) {
    window.location.replace(`/${search}`);
  }
}
export function endSession(broadcast = true) {
  ended = true;
  if (broadcast) syncChannel()?.postMessage("ended");
  if (typeof window !== "undefined") window.dispatchEvent(new Event("kalend:session-ended"));
}
export function sessionStarted() {
  ended = false;
  generation++;
  syncChannel()?.postMessage("signed-in");
}
async function transport(path: string, init: RequestInit = {}) {
  if (!API_URL) throw new Error("Configure NEXT_PUBLIC_API_URL para conectar à API DEV.");
  try {
    return await fetch(`${API_URL}${path}`, { ...init, credentials: "include", cache: "no-store" });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0);
  }
}
async function refresh(observed: number) {
  if (ended) throw new ApiError(401);
  if (observed !== generation) return;
  if (!refreshFlight) {
    const rotate = async () => {
      if (ended) throw new ApiError(401);
      if (observed !== generation) return;
      // A tab may have rotated while we waited for the shared lock. Probe access first.
      const probe = await transport("/auth/me");
      if (probe.ok) return;
      if (probe.status !== 401) {
        const body = await probe.json().catch(() => null);
        const code = body?.code ?? body?.message?.code;
        throw new ApiError(probe.status, undefined, typeof code === "string" ? code : undefined);
      }
      const response = await transport("/auth/refresh", { method: "POST" });
      if (!response.ok) throw new ApiError(response.status);
      generation++;
      syncChannel()?.postMessage("refreshed");
    };
    // Without cross-tab locks, fail closed instead of risking refresh replay.
    refreshFlight = (typeof navigator !== "undefined" && navigator.locks
      ? Promise.resolve(navigator.locks.request("kalend-session-rotation", rotate)).then(() => undefined)
      : Promise.reject(new ApiError(401)))
      .catch((error) => {
        endSession();
        redirectToLogin(error instanceof ApiError && error.errorCode === "NO_ACTIVE_COMPANY" ? "?reason=no-active-company" : "");
        throw error;
      })
      .finally(() => { refreshFlight = null; });
  }
  return refreshFlight;
}
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return withPendingMutation(init.method, () => performApiFetch(path, init));
}
async function performApiFetch(path: string, init: RequestInit): Promise<Response> {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid API path");
  syncChannel();
  const observed = generation;
  const canRefresh = !["/auth/login", "/auth/refresh", "/auth/logout", "/auth/logout-all", "/plans/public"].includes(path);
  const authMutation = ["/auth/login", "/auth/logout", "/auth/logout-all"].includes(path);
  let response = authMutation && typeof navigator !== "undefined" && navigator.locks
    ? await navigator.locks.request("kalend-session-rotation", () => transport(path, init))
    : await transport(path, init);
  if (response.status === 401 && canRefresh) {
    await refresh(observed);
    response = await transport(path, init);
    if (response.status === 401) { endSession(); redirectToLogin(); }
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const issue = response.status === 403 ? parseCommercialIssue(body) : undefined;
    if (issue && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("kalend:commercial-issue", { detail: issue }));
    const candidateCode = body?.errorCode ?? body?.code ?? body?.message?.code ?? body?.message;
    const errorCode = typeof candidateCode === "string" && /^[A-Z_]{1,80}$/.test(candidateCode) ? candidateCode : undefined;
    if (response.status === 403 && errorCode === "TENANT_ACCESS_REQUIRED") tenantChanged();
    if (response.status === 403 && errorCode === "UNIT_ACCESS_REQUIRED" && typeof window!=="undefined") window.dispatchEvent(new Event("kalend:unit-access-required"));
    if (errorCode === "UNIT_CONTEXT_CHANGED") unitChanged();
    if (response.status === 403 && errorCode === "NO_ACTIVE_COMPANY") {
      endSession();
      if (path !== "/auth/login") redirectToLogin("?reason=no-active-company");
    }
    throw new ApiError(response.status, issue, errorCode);
  }
  return response;
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  return response.status === 204 ? undefined as T : response.json();
}
export function jsonBody(value: unknown): RequestInit {
  return { headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}

export function tenantChanged() {
  syncChannel()?.postMessage("tenant-changed");
  if (typeof window !== "undefined") window.dispatchEvent(new Event("kalend:tenant-changed"));
}
// A unit change does not invalidate the company's commercial gate or unmount its forms.
export function unitChanged(){
  syncChannel()?.postMessage("unit-changed");
  if(typeof window!=="undefined")window.dispatchEvent(new Event("kalend:unit-changed"));
}
// Serialize tenant selection and commercial requests across tabs, without transmitting credentials.
export async function withTenantLock<T>(work: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) throw new Error("Use um navegador compatível com sessões seguras para gerenciar a assinatura.");
  return navigator.locks.request("kalend-tenant-context", work);
}
export async function tenantApi<T>(companyId: string, path: string, init?: RequestInit, expectedUserId?: string, expectedUnitId: string | null = null): Promise<T> {
  return withTenantLock(async () => {
    const tenant = await api<{ selectedCompanyId: string | null; selectedUnitId?: string | null; user: { id: string } }>("/auth/me");
    if (!companyId || (expectedUserId !== undefined && tenant.user.id !== expectedUserId)) { tenantChanged(); throw new Error("A sessão mudou. Atualize a página antes de continuar."); }
    if (tenant.selectedCompanyId !== companyId) { tenantChanged(); throw new Error("A empresa selecionada mudou em outra aba. Atualize a página."); }
    // A caller captures its unit when rendering. Legacy callers remain bound to main.
    // The server independently compares this expectation with the live session.
    const operational = /^\/(operations|booking|business-intelligence|campaigns|resources|reviews|intake|assistant)(?:\/|$)/.test(path.split(/[?#]/, 1)[0]);
    if (!operational) return api<T>(path, init);
    if ((tenant.selectedUnitId ?? null) !== expectedUnitId) { unitChanged(); throw new ApiError(409, undefined, "UNIT_CONTEXT_CHANGED"); }
    const headers: Record<string, string> = {};
    const add = (value: string, key: string) => { if (key.toLowerCase() !== "x-kalend-unit") headers[key] = value; };
    const source = init?.headers;
    if (Array.isArray(source)) source.forEach(([key, value]) => add(value, key));
    else if (source && typeof (source as Headers).forEach === "function") (source as Headers).forEach(add);
    else if (source) Object.entries(source).forEach(([key, value]) => add(value, key));
    headers["X-Kalend-Unit"] = expectedUnitId ?? "main";
    return api<T>(path, { ...init, headers });
  });
}
