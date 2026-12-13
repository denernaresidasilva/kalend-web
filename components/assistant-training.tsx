"use client";

import { useState, type FormEvent } from "react";
import { jsonBody, tenantApi } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";

type Training = {
  version: string;
  standard: string;
  customized: boolean;
  preferences: {
    name: string; welcome: string; formality: string; style: string;
    emojis: boolean; preferences: string; instructions: string;
  };
};

const fields = {
  description: "Descrição detalhada", benefits: "Benefícios",
  characteristics: "Características", care: "Cuidados",
  restrictions: "Restrições", important: "Informações importantes",
};
type KnowledgeField = keyof typeof fields;
type Knowledge = Partial<Record<KnowledgeField, string>> & {
  visible: boolean;
  faqs: Array<{ question: string; answer: string }>;
};
type Item = { id: string; name: string; aiKnowledge: Knowledge | null };
type Catalog = { services: Item[]; products: Item[]; canEdit: boolean };

export function AssistantTraining({ companyId, userId, unitId, owner }: {
  companyId: string; userId: string; unitId: string | null; owner: boolean;
}) {
  const [training, setTraining] = useState<Training>();
  const [catalog, setCatalog] = useState<Catalog>();
  const [selected, setSelected] = useState("");
  const [faqs, setFaqs] = useState<Knowledge["faqs"]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const api = <T,>(path: string, body?: unknown) =>
    tenantApi<T>(companyId, "/assistant/" + path, body === undefined ? undefined : {
      method: "PUT", ...jsonBody(body),
    }, userId, unitId);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setSuccess("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Operação indisponível."); }
    finally { setBusy(false); }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      setTraining(await api<Training>("training", {
        ...Object.fromEntries(form), emojis: form.get("emojis") === "on",
      }));
      setSuccess("Treinamento salvo.");
      setEditing(false);
    });
  };
  const search = (query = "") => run(async () => {
    setCatalog(await api<Catalog>("knowledge?q=" + encodeURIComponent(query)));
    setSelected("");
  });
  const [kind, id] = selected.split(":");
  const item = (kind === "service" ? catalog?.services : catalog?.products)?.find(row => row.id === id);
  const selectItem = (key: string) => {
    setSelected(key);
    const [type, itemId] = key.split(":");
    const record = (type === "service" ? catalog?.services : catalog?.products)?.find(row => row.id === itemId);
    setFaqs(record?.aiKnowledge?.faqs ?? []);
  };
  const saveKnowledge = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      const saved = await api<{ aiKnowledge: Knowledge }>(`knowledge/${kind}/${id}`, {
        ...Object.fromEntries(form), visible: form.get("visible") === "on", faqs,
      });
      if (catalog) {
        const key = kind === "service" ? "services" : "products";
        setCatalog({ ...catalog, [key]: catalog[key].map(row => row.id === id ? { ...row, aiKnowledge: saved.aiKnowledge } : row) });
      }
      setSuccess("Conhecimento salvo.");
    });
  };
  const values = training?.preferences;

  return <>
    <Card>
      <h2>Treinamento da Secretária IA</h2>
      <button className="k-button-secondary" type="button" disabled={busy} onClick={() => void run(async () => {
        setTraining(await api<Training>("training"));
        setEditing(owner);
      })}>{owner ? "Editar treinamento" : "Ver treinamento"}</button>
      {training && <details><summary>Treinamento padrão · versão {training.version}</summary><p>{training.standard}</p></details>}
      {training && editing && values && <form key={JSON.stringify(training)} className="k-ops-form" onSubmit={save}>
        <label>Nome da secretária<input name="name" required maxLength={80} defaultValue={values.name} /></label>
        <label>Saudação<textarea name="welcome" required maxLength={1000} defaultValue={values.welcome} /></label>
        <label>Formalidade<select name="formality" defaultValue={values.formality}>
          <option value="ACOLHEDORA">Acolhedora</option><option value="FORMAL">Formal</option><option value="NEUTRA">Neutra</option>
        </select></label>
        <label>Estilo<select name="style" defaultValue={values.style}>
          <option value="OBJETIVO">Objetivo</option><option value="DETALHADO">Detalhado</option>
        </select></label>
        <label><input name="emojis" type="checkbox" defaultChecked={values.emojis} /> Usar emojis</label>
        <label>Preferências de atendimento<textarea name="preferences" maxLength={500} defaultValue={values.preferences} /></label>
        <label>Instruções complementares<textarea name="instructions" maxLength={700} defaultValue={values.instructions} /></label>
        <div className="k-actions">
          <button className="k-button-primary" disabled={busy}>Salvar treinamento</button>
          <button className="k-button-secondary" type="button" disabled={busy || !training.customized} onClick={() => void run(async () => {
            setTraining(await api<Training>("training", { restore: true }));
            setSuccess("Treinamento padrão restaurado.");
          })}>Restaurar padrão</button>
        </div>
      </form>}
    </Card>
    <Card>
      <h2>Serviços, produtos e perguntas frequentes</h2>
      <form className="k-ops-form" onSubmit={event => {
        event.preventDefault();
        void search(String(new FormData(event.currentTarget).get("search") ?? ""));
      }}>
        <label>Buscar serviço ou produto<input name="search" type="search" maxLength={80} /></label>
        <button className="k-button-secondary" disabled={busy}>Buscar no catálogo</button>
      </form>
      {catalog && <label>Item do catálogo<select value={selected} onChange={event => selectItem(event.target.value)}>
        <option value="">Selecione</option>
        <optgroup label="Serviços">{catalog.services.map(row => <option key={row.id} value={"service:" + row.id}>{row.name}</option>)}</optgroup>
        <optgroup label="Produtos">{catalog.products.map(row => <option key={row.id} value={"product:" + row.id}>{row.name}</option>)}</optgroup>
      </select></label>}
      {item && <form key={selected} className="k-ops-form" onSubmit={saveKnowledge}>
        <fieldset disabled={busy || !catalog?.canEdit}>
          <label><input name="visible" type="checkbox" defaultChecked={item.aiKnowledge?.visible ?? false} /> Visível para a Secretária IA</label>
          {(Object.entries(fields) as [KnowledgeField, string][]).map(([field, label]) => <label key={field}>{label}
            <textarea name={field} maxLength={field === "description" ? 1200 : 800} defaultValue={item.aiKnowledge?.[field] ?? ""} />
          </label>)}
          {faqs.map((faq, index) => <fieldset key={index}>
            <label>Pergunta<input required maxLength={240} value={faq.question} onChange={event => setFaqs(faqs.map((row, i) => i === index ? { ...row, question: event.target.value } : row))} /></label>
            <label>Resposta<textarea required maxLength={800} value={faq.answer} onChange={event => setFaqs(faqs.map((row, i) => i === index ? { ...row, answer: event.target.value } : row))} /></label>
            <button type="button" onClick={() => setFaqs(faqs.filter((_, i) => i !== index))}>Remover pergunta</button>
          </fieldset>)}
          <div className="k-actions">
            <button type="button" className="k-button-secondary" disabled={faqs.length >= 12} onClick={() => setFaqs([...faqs, { question: "", answer: "" }])}>Adicionar pergunta</button>
            <button className="k-button-primary">Salvar conhecimento</button>
          </div>
        </fieldset>
      </form>}
    </Card>
    {error && <Alert tone="danger">{error}</Alert>}
    {success && <p role="status">{success}</p>}
  </>;
}
