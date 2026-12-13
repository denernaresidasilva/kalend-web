"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, jsonBody } from "@/lib/api";
import { eventLabels, salesDefaults, type SalesContent } from "@/lib/system-pages";
import { SalesMedia } from "@/components/landing/sales-media";
import { AdminSection } from "@/components/admin-section";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/commercial";

type PageRow = { key: string; name: string; type: string; url: string; editable: boolean; status: string; updatedAt: string | null; publishedAt: string | null };
type Editor = { id: string; version: number; draft: SalesContent; published: SalesContent | null; visible: boolean; revisions: { id: string; number: number; actorId: string; createdAt: string }[] };
type Plan = { id: string; name: string; isPublic: boolean; isActive: boolean; trialEnabled: boolean; monthlyPriceCents: number };
type Offer = { id?: string; planId: string; name: string; days: number; startsAt: string; endsAt: string | null; enabled: boolean; maxActivations: number | null; activations?: number; endAction: string; checkoutTarget: string };
type Funnel = { since: string; startedWithoutCompletionAfter24h: number; events: { kind: string; counts: Array<{ environment: string | null; count: number }> }[] };

const fields = [
  ["title", "Título", 140], ["subtitle", "Subtítulo", 180], ["description", "Descrição", 600],
  ["seoTitle", "Título SEO", 70], ["seoDescription", "Descrição SEO", 180], ["ctaLabel", "Texto do botão", 64],
] as const;
const sections = [
  ["benefits", "Benefícios"], ["features", "Funcionalidades"], ["testimonials", "Depoimentos"],
  ["faq", "Perguntas frequentes"], ["pricing", "Planos e preços"], ["communication", "Comunicação"],
  ["devices", "Dispositivos"], ["audience", "Para quem é"], ["steps", "Como funciona"],
] as const;
const destinations = ["#planos", "#funcionalidades", "#faq", "/planos", "/"];
const editorLists = ["benefits", "features", "testimonials", "faq"] as const;
const formatDate = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
const blankOffer: Offer = { planId: "", name: "", days: 7, startsAt: "", endsAt: null, enabled: false, maxActivations: null, endAction: "OFFER_CHECKOUT", checkoutTarget: "/conta/planos" };
const dateInput = (value: string | null) => value
  ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  : "";

export function SystemPagesPanel() {
  const [tab, setTab] = useState("pages");
  const [rows, setRows] = useState<PageRow[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [content, setContent] = useState<SalesContent>(salesDefaults);
  const [offer, setOffer] = useState<Offer>(blankOffer);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<"DESKTOP" | "MOBILE" | null>(null);
  const [publishedPreview, setPublishedPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);

  async function load() {
    const [catalog, state, trialOffers, currentPlans, metrics] = await Promise.all([
      api<PageRow[]>("/system-pages"),
      api<{ page: Editor | null }>("/system-pages/sales"),
      api<Offer[]>("/system-pages/offers"),
      api<Plan[]>("/plans"),
      api<Funnel>("/system-pages/funnel"),
    ]);
    setRows(catalog);
    setEditor(state.page);
    setContent(state.page?.draft ?? salesDefaults);
    setOffers(trialOffers);
    setPlans(currentPlans);
    setFunnel(metrics);
    setReady(true);
  }

  useEffect(() => {
    const timer = setTimeout(() => void load().catch((err: Error) => setError(err.message)), 0);
    return () => clearTimeout(timer);
  }, []);

  async function execute(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      await load();
      setMessage(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir a operação.");
    } finally { setBusy(false); }
  }

  const filtered = useMemo(() => rows.filter(row =>
    (!filter || row.type === filter) &&
    (!statusFilter || row.status === statusFilter) &&
    `${row.name} ${row.url}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR").trim()),
  ), [rows, query, filter, statusFilter]);

  function versionAction(action: string, revisionId?: string) {
    const descriptions: Record<string, string> = {
      PUBLISH: "Publicar o rascunho salvo?", UNPUBLISH: "Retirar a página de vendas do ar?",
      RESTORE_DRAFT: "Substituir o rascunho pela versão selecionada?",
    };
    if (!window.confirm(descriptions[action])) return;
    void execute(() => api("/system-pages/sales/versions", {
      method: "POST", ...jsonBody({ action, revisionId, version: editor?.version }),
    }), action === "RESTORE_DRAFT" ? "Versão restaurada como rascunho." : action === "PUBLISH" ? "Página publicada." : "Página despublicada.");
  }

  function saveOffer(event: FormEvent) {
    event.preventDefault();
    const payload = {
      planId: offer.planId, name: offer.name, days: offer.days,
      startsAt: offer.startsAt, endsAt: offer.endsAt, enabled: offer.enabled,
      maxActivations: offer.maxActivations, endAction: offer.endAction,
      checkoutTarget: offer.checkoutTarget, requiresCard: false, eligibility: "NEW_EMAIL",
    };
    void execute(async () => {
      await api(`/system-pages/offers${offer.id ? `/${offer.id}` : ""}`, { method: offer.id ? "PUT" : "POST", ...jsonBody(payload) });
      setOffer(blankOffer);
    }, "Oferta salva.");
  }

  const shown = publishedPreview ? editor?.published : content;
  return <AdminSection><main className="commercial-page k-system-pages">
    <header className="commercial-heading"><h1>Páginas do Sistema</h1><Link href="/super-admin/logs">Central de Logs</Link></header>
    <nav className="k-actions" aria-label="Páginas do Sistema">
      {Object.entries({ pages: "Páginas", offers: "Ofertas de teste", funnel: "Funil comercial" }).map(([key, label]) =>
        <Button key={key} variant={tab === key ? "primary" : "secondary"} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</Button>)}
    </nav>
    {error && <p role="alert">{error} <button type="button" onClick={() => void execute(async () => undefined, "Dados atualizados.")}>Recarregar</button></p>}
    {message && <p role="status">{message}</p>}
    {!ready && !error && <p role="status">Carregando páginas…</p>}
    {ready && tab === "pages" && <>
      <div className="k-actions k-system-filters">
        <label>Pesquisar<input value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label>Tipo<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Todos</option>{[...new Set(rows.map(row => row.type))].map(type => <option key={type}>{type}</option>)}</select></label>
        <label>Status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">Todos</option><option value="PUBLISHED">Publicada</option><option value="UNPUBLISHED">Despublicada</option></select></label>
      </div>
      <div className="k-table-scroll" role="region" aria-label="Páginas cadastradas" tabIndex={0}><table><thead><tr>{["Página", "Tipo", "URL", "Status", "Alteração", "Publicação", "Ações"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
        {filtered.map(row => <tr key={row.key}><th scope="row">{row.name}</th><td>{row.type}</td><td>{row.url}</td><td>{row.status === "PUBLISHED" ? "Publicada" : "Despublicada"}</td><td>{formatDate(row.updatedAt)}</td><td>{formatDate(row.publishedAt)}</td>
          <td><div className="k-actions">{row.status === "PUBLISHED" && <Link href={row.url} target="_blank" rel="noreferrer">Visualizar</Link>}{row.editable && <Button variant="secondary" onClick={() => setEditing(value => !value)}>{editing ? "Fechar editor" : "Editar"}</Button>}</div></td></tr>)}
      </tbody></table>{!filtered.length && <p>Nenhuma página corresponde aos filtros.</p>}</div>
      {editing && <section className="commercial-panel"><h2>Página de vendas</h2>
        <form className="k-system-form" onSubmit={event => { event.preventDefault(); void execute(() => api("/system-pages/sales", { method: "PUT", ...jsonBody({ version: editor?.version ?? 0, content }) }), "Rascunho salvo."); }}>
          {fields.map(([key, label, limit]) => <label key={key}>{label}{key.toLowerCase().includes("description")
            ? <textarea required rows={3} maxLength={limit} value={content[key]} onChange={event => setContent({ ...content, [key]: event.target.value })} />
            : <input required maxLength={limit} value={content[key]} onChange={event => setContent({ ...content, [key]: event.target.value })} />}</label>)}
          <label>Destino do botão<select value={content.ctaTarget} onChange={event => setContent({ ...content, ctaTarget: event.target.value })}>{destinations.map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Imagem publicada<input value={content.image ?? ""} placeholder="/commercial/apresentacao.webp" onChange={event => setContent({ ...content, image: event.target.value || null })} /></label>
          <label>Vídeo publicado<input value={content.video ?? ""} placeholder="/commercial/apresentacao.mp4" onChange={event => setContent({ ...content, video: event.target.value || null })} /></label>
          <fieldset><legend>Seções visíveis</legend>{sections.map(([key, label]) =>
            <label key={key}><input type="checkbox" checked={!content.hiddenSections.includes(key)} onChange={() => setContent({ ...content, hiddenSections: content.hiddenSections.includes(key) ? content.hiddenSections.filter(value => value !== key) : [...content.hiddenSections, key] })} />{label}</label>)}</fieldset>
          {editorLists.map(key => <fieldset key={key}><legend>{sections.find(section => section[0] === key)?.[1]}</legend>
            {content[key].map((card, index) => <div className="k-system-card-editor" key={index}>
              <label>Título<input required maxLength={100} value={card.title} onChange={event => setContent({ ...content, [key]: content[key].map((value, i) => i === index ? { ...value, title: event.target.value } : value) })} /></label>
              <label>Texto<textarea required maxLength={600} value={card.body} onChange={event => setContent({ ...content, [key]: content[key].map((value, i) => i === index ? { ...value, body: event.target.value } : value) })} /></label>
              <Button type="button" variant="secondary" onClick={() => setContent({ ...content, [key]: content[key].filter((_, i) => i !== index) })}>Remover</Button>
            </div>)}
            <Button type="button" variant="secondary" disabled={content[key].length >= 12} onClick={() => setContent({ ...content, [key]: [...content[key], { title: "", body: "" }] })}>Adicionar bloco</Button>
          </fieldset>)}
          <div className="k-actions">
            <Button type="submit" loading={busy}>Salvar rascunho</Button>
            <Button type="button" variant="secondary" disabled={!editor || busy} onClick={() => versionAction("PUBLISH")}>Publicar rascunho salvo</Button>
            <Button type="button" variant="secondary" disabled={!editor?.visible || busy} onClick={() => versionAction("UNPUBLISH")}>Despublicar</Button>
            <Button type="button" variant="secondary" onClick={() => { setPublishedPreview(false); setPreview("DESKTOP"); }}>Pré-visualizar rascunho</Button>
            {!!editor?.published && <Button type="button" variant="secondary" onClick={() => { setPublishedPreview(true); setPreview("DESKTOP"); }}>Ver versão publicada</Button>}
          </div>
        </form>
        {preview && shown && <section><div className="k-actions">
          <Button variant="secondary" aria-pressed={preview === "DESKTOP"} onClick={() => setPreview("DESKTOP")}>Desktop</Button>
          <Button variant="secondary" aria-pressed={preview === "MOBILE"} onClick={() => setPreview("MOBILE")}>Mobile</Button>
          <Button variant="secondary" onClick={() => setPreview(null)}>Fechar prévia</Button>
        </div><div className={`k-sales-preview k-sales-preview-${preview.toLowerCase()} lp-root`}><div className="k-sales-preview-inner">
          <header><small>{shown.subtitle}</small><h2>{shown.title}</h2><p>{shown.description}</p><span className="lp-button">{shown.ctaLabel}</span></header>
          {(shown.image || shown.video) && <SalesMedia content={shown} />}
          {editorLists.filter(key => !shown.hiddenSections.includes(key)).map(key => shown[key].length > 0 && <section key={key}><h3>{sections.find(section => section[0] === key)?.[1]}</h3>{shown[key].map((card, index) => <article key={index}><b>{card.title}</b><p>{card.body}</p></article>)}</section>)}
        </div></div></section>}
        <h3>Histórico de publicações</h3>
        {editor?.revisions.length ? <ul>{editor.revisions.map(row => <li key={row.id}>Versão {row.number} · {formatDate(row.createdAt)} · Administrador {row.actorId} <Button variant="secondary" disabled={busy} onClick={() => versionAction("RESTORE_DRAFT", row.id)}>Restaurar como rascunho</Button></li>)}</ul> : <p>A página ainda não tem versões administradas.</p>}
        {editor && <Link href={`/super-admin/logs?correlationId=${editor.id}`}>Consultar alterações na Central de Logs</Link>}
      </section>}
    </>}
    {ready && tab === "offers" && <section className="commercial-panel"><h2>Ofertas de teste grátis</h2>
      <p>Elegibilidade por e-mail novo. A contratação sempre exige confirmação do cliente no checkout.</p>
      <form className="k-system-form" onSubmit={saveOffer}>
        <label>Nome da oferta<input required maxLength={100} value={offer.name} onChange={event => setOffer({ ...offer, name: event.target.value })} /></label>
        <label>Plano<select required value={offer.planId} onChange={event => setOffer({ ...offer, planId: event.target.value })}><option value="">Selecione</option>{plans.filter(plan => plan.id === offer.planId || plan.isActive && plan.isPublic && plan.trialEnabled).map(plan => <option value={plan.id} key={plan.id}>{plan.name} · {money(plan.monthlyPriceCents)} / mês</option>)}</select></label>
        <label>Dias de teste<input required type="number" min={1} max={365} value={offer.days} onChange={event => setOffer({ ...offer, days: Number(event.target.value) })} /></label>
        <label>Início da campanha<input required type="datetime-local" value={dateInput(offer.startsAt)} onChange={event => setOffer({ ...offer, startsAt: event.target.value ? new Date(event.target.value).toISOString() : "" })} /></label>
        <label>Fim da campanha<input type="datetime-local" value={dateInput(offer.endsAt)} onChange={event => setOffer({ ...offer, endsAt: event.target.value ? new Date(event.target.value).toISOString() : null })} /></label>
        <label>Limite de ativações<input type="number" min={Math.max(1, offer.activations ?? 0)} value={offer.maxActivations ?? ""} onChange={event => setOffer({ ...offer, maxActivations: event.target.value ? Number(event.target.value) : null })} /></label>
        <label>Ao terminar<select value={offer.endAction} onChange={event => setOffer({ ...offer, endAction: event.target.value })}><option value="OFFER_CHECKOUT">Expirar e apresentar contratação</option><option value="EXPIRE">Expirar e abrir a conta</option></select></label>
        <label>Destino da contratação<select value={offer.checkoutTarget} onChange={event => setOffer({ ...offer, checkoutTarget: event.target.value })}><option value="/conta/planos">Planos da conta</option><option value="/conta/regularizar">Regularizar assinatura</option></select></label>
        <label><input type="checkbox" checked={offer.enabled} onChange={event => setOffer({ ...offer, enabled: event.target.checked })} />Campanha ativa</label>
        <p>Cartão no início está indisponível. Os testes ofertados são gratuitos e sem cobrança automática.</p>
        <div className="k-actions"><Button loading={busy} type="submit">{offer.id ? "Salvar alterações" : "Criar oferta"}</Button>{offer.id && <Button type="button" variant="secondary" onClick={() => setOffer(blankOffer)}>Nova oferta</Button>}<Link href="/super-admin/planos">Gerenciar catálogo de planos</Link></div>
      </form>
      <ul>{offers.map(row => <li key={row.id}><b>{row.name}</b> · {row.days} dias · {row.enabled ? "Ativa conforme janela" : "Pausada"} · {row.activations ?? 0}{row.maxActivations !== null ? `/${row.maxActivations}` : ""} ativações <Button variant="secondary" onClick={() => setOffer(row)}>Editar</Button> {row.id && <Link href={`/super-admin/logs?correlationId=${row.id}`}>Histórico</Link>}</li>)}</ul>
    </section>}
    {ready && tab === "funnel" && funnel && <section className="commercial-panel"><h2>Funil comercial · últimos 30 dias</h2>
      <p>Os eventos de navegação abrangem visitantes que aceitaram a medição. Pagamentos de sandbox aparecem separados.</p>
      <dl className="k-grid">{funnel.events.map(event => <div className="k-card" key={event.kind}><dt>{eventLabels[event.kind] ?? event.kind}</dt><dd>{event.counts.length ? event.counts.map(row => `${row.count}${row.environment ? ` (${row.environment === "SANDBOX" ? "sandbox" : "produção"})` : ""}`).join(" · ") : "0"}</dd></div>)}
        <div className="k-card"><dt>Iniciados sem conclusão após 24 horas</dt><dd>{funnel.startedWithoutCompletionAfter24h}</dd></div>
      </dl><Link href="/super-admin/logs">Investigar eventos e falhas</Link></section>}
  </main></AdminSection>;
}
