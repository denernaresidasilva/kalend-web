"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { Alert } from "@/components/ui/alert";
import { jsonBody, tenantApi } from "@/lib/api";
import { downloadCsv } from "@/lib/csv-download";

type Customer = { id: string; name: string; email: string | null; phone: string | null; userId: string | null; updatedAt: string };
type DirectoryCustomer = Customer & { _count?: { mergedProfiles: number }; mergedProfiles?: Array<{ secondary: Customer }> };
type MergePreview = { primary: Customer & { _count: { requests: number; posSales: number } }; secondary: MergePreview["primary"]; previewVersion: string; hasPendingInvitation: boolean };
type Directory = { customers: DirectoryCustomer[]; canEdit: boolean; nextCursor: string | null };
type Scope = { companyId: string; userId: string; unitId: string | null };

export function CustomerDirectory() {
  const { profile, loading } = useAuth();
  const companyId = profile?.selectedCompanyId;
  const membership = profile?.memberships.find(item => item.company.id === companyId);
  if (loading) return <p role="status">Verificando acesso…</p>;
  if (!profile || !companyId || !membership || !["OWNER", "ADMIN", "RECEPTIONIST"].includes(membership.role))
    return <p>Acesso não autorizado ao cadastro de clientes.</p>;
  const unitId = profile.selectedUnitId ?? null;
  return <DirectoryContent key={JSON.stringify([companyId, profile.user.id, unitId])} companyId={companyId} userId={profile.user.id} unitId={unitId} />;
}

function DirectoryContent({ companyId, userId, unitId }: Scope) {
  const [draftSearch, setDraftSearch] = useState("");
  const [filter, setFilter] = useState({ search: "", revision: 0 });
  const [page, setPage] = useState<Directory | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [primary, setPrimary] = useState<Customer | null>(null);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const path = "/booking/customers";

  useEffect(() => {
    let live = true;
    void tenantApi<Directory>(companyId, path + "/directory", {
      method: "POST", ...jsonBody({ search: filter.search }),
    }, userId, unitId).then(value => { if (live) setPage(value); })
      .catch(cause => { if (live) setError(cause instanceof Error ? cause.message : "Não foi possível carregar os clientes."); });
    return () => { live = false; };
  }, [companyId, filter, path, userId, unitId]);

  async function more() {
    if (!page?.nextCursor) return;
    setBusy(true);
    setError("");
    try {
      const next = await tenantApi<Directory>(companyId, path + "/directory", {
        method: "POST", ...jsonBody({ search: filter.search, cursor: page.nextCursor }),
      }, userId, unitId);
      setPage({ ...next, customers: [...page.customers, ...next.customers] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar mais clientes.");
    } finally { setBusy(false); }
  }

  async function exportContacts() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { customers } = await tenantApi<{ customers: Array<Pick<Customer, "name" | "email" | "phone">> }>(
        companyId, path + "/directory/export", { method: "POST", ...jsonBody({ search: filter.search }) }, userId, unitId,
      );
      downloadCsv("kalend-clientes.csv", [["Nome", "E-mail", "Telefone"], ...customers.map(row => [row.name, row.email, row.phone])]);
      setNotice("Exportação preparada.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível exportar os contatos.");
    } finally { setBusy(false); }
  }

  async function merge(secondary: Customer, confirmation?: MergePreview) {
    if (!primary || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const pair = { primaryId: primary.id, secondaryId: secondary.id };
      if (confirmation) {
        await tenantApi(companyId, path + "/merge", {
          method: "POST", ...jsonBody({ ...pair, previewVersion: confirmation.previewVersion }),
        }, userId, unitId);
        setPreview(null);
        setPrimary(null);
        setPage(null);
        setFilter(current => ({ ...current, revision: current.revision + 1 }));
        setNotice("Cadastros reunidos no CRM.");
      } else {
        setPreview(await tenantApi<MergePreview>(companyId, path + "/merge/preview", {
          method: "POST", ...jsonBody(pair),
        }, userId, unitId));
      }
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : "Não foi possível mesclar os cadastros.");
    } finally { setBusy(false); }
  }

  async function save(customer: Customer, form: HTMLFormElement) {
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await tenantApi<Customer>(companyId, path + "/" + customer.id, {
        method: "PATCH", ...jsonBody({
          name: fields.get("name"),
          email: customer.userId ? customer.email : fields.get("email") || null,
          phone: fields.get("phone") || null,
          expectedUpdatedAt: customer.updatedAt,
        }),
      }, userId, unitId);
      setPage(current => current && { ...current, customers: current.customers.map(row => row.id === updated.id
        ? { ...row, ...updated }
        : { ...row, mergedProfiles: row.mergedProfiles?.map(link => link.secondary.id === updated.id ? { secondary: updated } : link) },
      ) });
      setEdited(null);
      setNotice("Cadastro atualizado.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível editar o cadastro.");
    } finally { setBusy(false); }
  }

  function contactEditor(customer: Customer) {
    return edited === customer.id ?
        <form className="k-ops-form" onSubmit={event => { event.preventDefault(); void save(customer, event.currentTarget); }}>
          <label>Nome do cliente<input name="name" defaultValue={customer.name} maxLength={160} required /></label>
          <label>E-mail do cliente<input name="email" type="email" defaultValue={customer.email ?? ""} maxLength={254} disabled={!!customer.userId} /></label>
          <label>Telefone do cliente<input name="phone" type="tel" defaultValue={customer.phone ?? ""} maxLength={32} /></label>
          {customer.userId && <p>O e-mail pertence à conta ativada do cliente.</p>}
          <button className="k-button-primary" disabled={busy}>Salvar cadastro</button>
          <button className="k-button-secondary" type="button" disabled={busy} onClick={() => setEdited(null)}>Cancelar edição</button>
        </form> : <button type="button" className="k-button-secondary" disabled={busy} onClick={() => setEdited(customer.id)}>Editar cadastro de {customer.name}</button>;
  }

  return <main className="k-ops-page">
    <Link href="/conta">← Minha conta</Link>
    <h1>Clientes</h1>
    <form className="k-ops-form" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setPage(null); setError(""); setNotice(""); setEdited(null); setPreview(null);
      setFilter(old => ({ search: String(fields.get("search") ?? "").trim(), revision: old.revision + 1 }));
    }}>
      <label>Nome, e-mail ou telefone<input name="search" type="search" maxLength={120} value={draftSearch} onChange={event => setDraftSearch(event.target.value)} /></label>
      <button className="k-button-primary" disabled={busy}>Buscar clientes</button>
    </form>
    {error && <Alert tone="danger">{error}</Alert>}
    {notice && <p role="status">{notice}</p>}
    {!page && !error && <p role="status">Consultando clientes…</p>}
    {page?.canEdit && <button type="button" className="k-button-secondary" disabled={busy} onClick={() => void exportContacts()}>Exportar resultados em CSV</button>}
    {primary && <section className="k-card" aria-label="Mesclagem de clientes">
      <p>Cadastro principal selecionado: {primary.name}. Escolha um cadastro secundário.</p>
      <button type="button" disabled={busy} onClick={() => { setPrimary(null); setPreview(null); }}>Cancelar mesclagem</button>
      {preview && <>
        <h2>Prévia da mesclagem</h2>
        <dl>
          <dt>Principal</dt><dd>{preview.primary.name} · {preview.primary.email ?? "Sem e-mail"} · {preview.primary.phone ?? "Sem telefone"}</dd>
          <dt>Secundário</dt><dd>{preview.secondary.name} · {preview.secondary.email ?? "Sem e-mail"} · {preview.secondary.phone ?? "Sem telefone"}</dd>
          <dt>Histórico do secundário</dt><dd>{preview.secondary._count.requests} agendamentos e {preview.secondary._count.posSales} comandas no cadastro de origem</dd>
        </dl>
        <p>O cadastro principal reúne os contatos no CRM. Históricos, benefícios, consentimentos e permissões permanecem vinculados à origem.</p>
        {preview.hasPendingInvitation && <p>O convite de acesso pendente do cadastro secundário será revogado.</p>}
        <button type="button" className="k-button-primary" disabled={busy} onClick={() => void merge(preview.secondary, preview)}>Confirmar mesclagem</button>
      </>}
    </section>}
    {page?.customers.length === 0 && <p>Nenhum cliente encontrado.</p>}
    {page?.customers.map(customer => <article className="k-card" key={customer.id}>
      <h2>{customer.name}</h2>
      <p>{[customer.email, customer.phone].filter(Boolean).join(" · ") || "Contato não registrado"}</p>
      {!!customer.mergedProfiles?.length && <details>
        <summary>Cadastros reunidos ({customer._count?.mergedProfiles})</summary>
        <ul>{customer.mergedProfiles.map(({ secondary }) => <li key={secondary.id}>
          {secondary.name} · {[secondary.email, secondary.phone].filter(Boolean).join(" · ") || "Contato não registrado"}
          {page.canEdit && contactEditor(secondary)}
        </li>)}</ul>
      </details>}
      {page.canEdit && <button type="button" className="k-button-secondary" disabled={busy || primary?.id === customer.id}
        onClick={() => {
          if (primary) { void merge(customer); return; }
          setPrimary(customer); setPreview(null); setEdited(null); setError("");
          setDraftSearch(customer.name);
          setFilter(old => ({ search: customer.name, revision: old.revision + 1 }));
        }}>{primary ? `Usar ${customer.name} como secundário` : `Buscar possíveis duplicados de ${customer.name}`}</button>}
      {page.canEdit && contactEditor(customer)}
    </article>)}
    {page?.nextCursor && <button type="button" className="k-button-secondary" disabled={busy} onClick={() => void more()}>Carregar mais clientes</button>}
  </main>;
}
