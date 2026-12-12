import { api, jsonBody } from "./api";
import type { EvolutionConnection } from "./evolution";

// Contracts checked against kalend-api develop: communication module, services and Prisma schema.
export type ProviderName = "SMTP" | "META" | "EVOLUTION" | "GMAIL" | "PUSH_PENDING";
export type Channel = "EMAIL" | "WHATSAPP" | "PUSH";
export type Environment = "SANDBOX" | "PRODUCTION";
export interface CommunicationProvider {
  provider: ProviderName; scope: "GLOBAL"; environment: Environment | "DEV"; enabled: boolean;
  config: Record<string, string>; configured: boolean; status: string; revision: number;
  adapterAvailable: boolean; lastVerifiedAt: string | null; lastSentAt: string | null; lastError: string | null;
}
export interface CommunicationEvent { event: string; variables: string[] }
export interface InternalTemplate {
  id: string; event: string; channel: Channel; provider: ProviderName; enabled: boolean;
  content: Record<string, string>; revision: number;
  approvalStatus?: string | null; metaStatus?: string | null; metaTemplateId?: string | null;
  metaSubmissionState?: string | null; metaSubmittedName?: string | null;
  metaSubmittedAt?: string | null; metaSyncedAt?: string | null; metaStatusAt?: string | null;
  metaRejectionReason?: string | null;
}
export interface EffectiveCompanyTemplate {
  event: string; channel: Channel; enabled: boolean; content: Record<string, string>;
  source: "GLOBAL" | "COMPANY"; hasOverride: boolean; revision: number;
}
export interface MetaTemplate {
  id: string; externalId: string; name: string; language: string; category: string; status: string;
  components: { type: string; text?: string; format?: string }[]; syncedAt: string;
}
export interface Outbox {
  id: string; event: string; expandedAt: string | null; lastError: string | null; createdAt: string;
}
export interface OutboxFailure {
  id: string; event: string; companyId: string | null; expandedAt: null;
  lastError: string; createdAt: string;
}
export interface Delivery {
  id: string; outboxId: string; channel: Channel; provider: ProviderName; environment: Environment;
  recipientMasked: string; status: string; attempts: number; nextAttemptAt: string; lastError: string | null; createdAt: string;
}
export interface CommunicationLog {
  id: string; deliveryId: string | null; outboxId: string | null; action: string;
  code: string | null; attempt: number | null; createdAt: string;
}
export const providerNames: Record<ProviderName, string> = {
  SMTP: "E-mail SMTP", META: "WhatsApp — Meta Cloud API", EVOLUTION: "WhatsApp — Evolution API", GMAIL: "Gmail", PUSH_PENDING: "Push Web",
};
export const channelNames: Record<Channel, string> = { EMAIL: "E-mail", WHATSAPP: "WhatsApp", PUSH: "Push Web" };
export const providerChannels: Record<ProviderName, Channel> = { SMTP: "EMAIL", GMAIL: "EMAIL", META: "WHATSAPP", EVOLUTION: "WHATSAPP", PUSH_PENDING: "PUSH" };
const states: Record<string, string> = {
  NOT_CONFIGURED: "Não configurado", PENDING_VALIDATION: "Validação pendente", CONNECTED: "Conectado", FAILED: "Falha",
  PENDING: "Pendente", SENDING: "Enviando", ACCEPTED: "Aceito pelo provedor", DELIVERED: "Entregue", READ: "Lido", RETRY: "Aguardando nova tentativa",
  UNSENDABLE: "Não enviável", UNCERTAIN: "Resultado incerto", SKIPPED: "Ignorado", APPROVED: "Aprovado", REJECTED: "Rejeitado",
};
export const stateLabel = (state: string) => states[state] ?? state;
export function providerState(row?: CommunicationProvider) {
  if (!row) return "Estado não retornado pela API";
  if (row.provider === "GMAIL") return "Em breve · OAuth ainda não configurado";

  return stateLabel(row.status);
}
export const availableProvider = (p: ProviderName) => p !== "GMAIL";
export const providerFields: Record<ProviderName, [string, string][]> = {
  SMTP: [["host", "Host"], ["username", "Usuário"], ["fromName", "Nome do remetente"], ["fromEmail", "E-mail do remetente"], ["replyTo", "Responder para (opcional)"]],
  META: [["phoneNumberId", "ID do número de telefone"], ["businessAccountId", "ID da conta empresarial"], ["graphVersion", "Versão Graph autorizada no backend"]],
  EVOLUTION: [], GMAIL: [], PUSH_PENDING: [["subject", "Contato VAPID (mailto:email)"], ["publicKey", "Chave pública VAPID"]],
};
export const secretFields: Record<ProviderName, [string, string][]> = {
  SMTP: [["password", "Nova senha SMTP"]], META: [["accessToken", "Novo access token"], ["appSecret", "Novo app secret"], ["verifyToken", "Novo verify token"]],
  EVOLUTION: [], GMAIL: [], PUSH_PENDING: [["privateKey", "Nova chave privada VAPID (somente escrita)"]],
};
export function providerPatch(provider: ProviderName, config: Record<string, string>, secrets: Record<string, string>, environment: Environment) {
  if (provider === "EVOLUTION") throw new Error("A configuração Evolution é gerenciada pelo servidor.");
  const cleanConfig = Object.fromEntries([...providerFields[provider].map(([key]) => key), ...(provider === "SMTP" ? ["port", "secure"] : [])].map(key => [key, config[key] ?? ""]));
  if (provider === "SMTP" && !cleanConfig.replyTo.trim()) delete cleanConfig.replyTo;
  const cleanSecrets = Object.fromEntries(secretFields[provider].filter(([key]) => !!secrets[key]).map(([key]) => [key, secrets[key]]));
  return { config: cleanConfig, environment, ...(Object.keys(cleanSecrets).length ? { secrets: cleanSecrets } : {}) };
}
export function safeQr(value: unknown) { return typeof value === "string" && value.length <= 200000 && /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(value) ? value : null; }
export function canReprocess(row: Delivery) { return row.status === "RETRY" && row.attempts < 5; }
export function previewText(text: string, variables: string[]) {
  return text.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => variables.includes(key) ? `[${key}]` : match);
}
export function metaParameters(content: Record<string, string>): string[] {
  try { const parsed: unknown = JSON.parse(content.metaParameters || "[]"); return Array.isArray(parsed) && parsed.every(item => typeof item === "string") ? parsed : []; } catch { return []; }
}
export type MetaReference = { id: string; name: string; language: string; parameters: string[] };
export type TemplatePatch = { provider?: ProviderName; enabled: boolean; content: { text: string; subject?: string; title?: string; url?: string; icon?: string; actionText?: string; name?: string; language?: string; category?: string; examples?: Record<string, string> } | MetaReference };
export const communication = {
  providers: (signal?: AbortSignal) => api<CommunicationProvider[]>("/communication/providers", { signal }),
  events: (signal?: AbortSignal) => api<CommunicationEvent[]>("/communication/events", { signal }),
  templates: (signal?: AbortSignal) => api<InternalTemplate[]>("/communication/templates", { signal }),
  companyTemplates: (signal?: AbortSignal) => api<EffectiveCompanyTemplate[]>("/communication/company/templates", { signal }),
  metaTemplates: (signal?: AbortSignal) => api<MetaTemplate[]>("/communication/meta/templates", { signal }),
  outbox: (signal?: AbortSignal) => api<Outbox[]>("/communication/outbox", { signal }),
  outboxFailures: (signal?: AbortSignal) => api<OutboxFailure[]>("/communication/outbox/failures", { signal }),
  deliveries: (signal?: AbortSignal) => api<Delivery[]>("/communication/deliveries", { signal }),
  failures: (signal?: AbortSignal) => api<Delivery[]>("/communication/failures", { signal }),
  logs: (signal?: AbortSignal) => api<CommunicationLog[]>("/communication/logs", { signal }),
  patchProvider: (p: ProviderName, body: ReturnType<typeof providerPatch> | { enabled: boolean }) => api<CommunicationProvider>(`/communication/providers/${p}`, { method: "PATCH", ...jsonBody(body) }),
  test: (p: ProviderName) => api<{ connected: boolean; sendTested: false }>(`/communication/providers/${p}/test`, { method: "POST" }),
  sendTest: (p: ProviderName, template?: MetaReference, number?: string) => api<{ accepted: boolean; delivered: false }>(`/communication/providers/${p}/send-test`, { method: "POST", ...jsonBody(template ? { template } : p === "EVOLUTION" && number ? { number } : {}) }),
  pair: () => api<EvolutionConnection>("/communication/providers/EVOLUTION/pair", { method: "POST" }),
  saveTemplate: (event: string, channel: Channel, body: TemplatePatch) => api<InternalTemplate>(`/communication/templates/${encodeURIComponent(event)}/${channel}`, { method: "PATCH", ...jsonBody(body) }),
  saveCompanyTemplate: (event: string, channel: Channel, body: { enabled: boolean; content: { text: string; subject?: string; title?: string } }) => api<EffectiveCompanyTemplate>(`/communication/company/templates/${encodeURIComponent(event)}/${channel}`, { method: "PATCH", ...jsonBody(body) }),
  restoreCompanyTemplate: (event: string, channel: Channel) => api<EffectiveCompanyTemplate>(`/communication/company/templates/${encodeURIComponent(event)}/${channel}`, { method: "DELETE" }),
  syncMeta: (after?: string) => api<{ synced: number; after: string | null }>("/communication/meta/templates/sync", { method: "POST", ...jsonBody(after ? { after } : {}) }),
  createMeta: (templateId: string) => api<{ template: InternalTemplate; alreadySubmitted: boolean; syncRequired: true }>("/communication/meta/templates", { method: "POST", ...jsonBody({ templateId }) }),
  reprocess: (id: string) => api<{ queued: true }>(`/communication/deliveries/${encodeURIComponent(id)}/reprocess`, { method: "POST" }),
};

export const eventLabels: Record<string, string> = {"OP_GIFT_CARD_READY":"Cartão-presente disponível","OP_CLIENT_SUBSCRIPTION_PAID":"Ciclo do clube pago","OP_CLIENT_SUBSCRIPTION_DECLINED":"Pagamento do clube recusado","OP_CLIENT_SUBSCRIPTION_DUE":"Renovação manual do clube","OP_PACKAGE_CREDITED":"Pacote liberado após pagamento","OP_PACKAGE_USED":"Sessão de pacote utilizada","OP_PACKAGE_RESTORED":"Sessão de pacote restaurada","OP_APPOINTMENT_CONFIRMATION":"Confirme seu atendimento","OP_WAITLIST_AVAILABLE":"Horário disponível na lista de espera","OP_BOOKING_REQUESTED":"Solicitação recebida","OP_BOOKING_CONFIRMED":"Agendamento confirmado","OP_BOOKING_REJECTED":"Solicitação recusada","OP_ATTENDANCE_STARTED":"Atendimento iniciado","OP_SERVICE_COMPLETED":"Serviço concluído","OP_RECEIPT_RECORDED":"Recebimento registrado","OP_SALE_PAID":"Atendimento finalizado","OP_SALE_CANCELLED":"Comanda cancelada","OP_REFUND_RECORDED":"Estorno registrado","OP_COMMISSION_PAID":"Comissão paga","OP_FOLLOW_UP":"Follow-up por serviço","OP_LOYALTY_CONFIRMED":"Pontos confirmados","OWNER_WELCOME": "Boas-vindas ao proprietário", "TRIAL_STARTED": "Período de teste iniciado", "TRIAL_EXPIRING": "Período de teste próximo do fim", "TRIAL_EXPIRED": "Período de teste encerrado", "PAYMENT_PENDING": "Pagamento pendente", "PAYMENT_APPROVED": "Pagamento aprovado", "PAYMENT_FAILED": "Falha no pagamento", "PAYMENT_OVERDUE": "Pagamento em atraso", "SUBSCRIPTION_GRACE_PERIOD": "Assinatura em período de tolerância", "SUBSCRIPTION_SUSPENDED": "Assinatura suspensa", "SUBSCRIPTION_REACTIVATED": "Assinatura reativada", "SUBSCRIPTION_CANCELLED": "Assinatura cancelada", "SECURITY_PASSWORD_CHANGED": "Senha alterada"};
export const eventLabel = (event: string) => eventLabels[event] ?? event;
