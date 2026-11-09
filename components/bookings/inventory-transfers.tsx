"use client";
import { useEffect, useRef, useState } from "react";
import { tenantApi, jsonBody } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
type Props = { companyId: string; userId: string; unitId: string | null; manager: boolean;
  timezone: string; revision: number; products: Array<{ id: string; name: string; unit: string; stockManaged: boolean; stockMilli: number }>;
  onChanged: () => void };
type Entry = { id: string; product: { name: string; unit: string }; sourceName: string;
  targetName: string; outgoing: boolean; quantityMilli: number; reason: string; createdAt: string };
type History = { items: Entry[]; nextCursor: string | null };
export function InventoryTransfers(props: Props) {
  return <TransferContent key={[props.companyId, props.userId, props.unitId ?? "main"].join(":")} {...props} />;
}
function TransferContent({ companyId, userId, unitId, manager, timezone, revision, products, onChanged }: Props) {
  const [open, setOpen] = useState(false), [units, setUnits] = useState<Array<{ id: string; name: string }>>([]),
    [history, setHistory] = useState<History | null>(null), [error, setError] = useState(""),
    [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [refresh, setRefresh] = useState(0);
  const keys = useRef(new Map<string, string>()), live = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([
      tenantApi<History>(companyId, "/operations/inventory/transfers", undefined, userId, unitId),
      manager ? tenantApi<{ units: Array<{ id: string; name: string }> }>(companyId, "/operations/inventory/transfer-units", undefined, userId, unitId) : Promise.resolve({ units: [] }),
    ]).then(([result, options]) => { if (active) { setHistory(result); setUnits(options.units); setError(""); } })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Falha ao carregar transferências."); });
    return () => { active = false; };
  }, [open, companyId, userId, unitId, manager, revision, refresh]);
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const data = new FormData(form), quantityText = String(data.get("quantity")).trim(), quantityMilli = Math.round(Number(quantityText) * 1000);
    if (!/^\d+(?:\.\d{1,3})?$/.test(quantityText) || !Number.isSafeInteger(quantityMilli) || quantityMilli < 1 || quantityMilli > 1000000000) {
      setError("Informe uma quantidade positiva com até três casas decimais."); return;
    }
    const body = { targetUnitId: String(data.get("targetUnitId")), productId: String(data.get("productId")),
      quantityMilli, reason: String(data.get("reason")).trim(), confirmed: data.get("confirmed") === "on" };
    const signature = JSON.stringify(body);
    if (!keys.current.has(signature)) keys.current.set(signature, crypto.randomUUID());
    setBusy(true); setError(""); setNotice("");
    try {
      await tenantApi(companyId, "/operations/inventory/transfers", { method: "POST",
        ...jsonBody({ ...body, idempotencyKey: keys.current.get(signature) }) }, userId, unitId);
      if (!live.current) return;
      keys.current.delete(signature); form.reset(); setRefresh(n => n + 1); onChanged();
      setNotice("Transferência registrada nas duas unidades.");
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : "Falha ao registrar transferência."); }
    finally { if (live.current) setBusy(false); }
  }
  async function more() {
    if (!history?.nextCursor || busy) return;
    const cursor = history.nextCursor; setBusy(true); setError("");
    try {
      const page = await tenantApi<History>(companyId, "/operations/inventory/transfers?cursor=" + encodeURIComponent(cursor), undefined, userId, unitId);
      if (live.current) setHistory(current => current?.nextCursor === cursor ? { items: [...current.items, ...page.items], nextCursor: page.nextCursor } : current);
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : "Falha ao carregar histórico."); }
    finally { if (live.current) setBusy(false); }
  }
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Transferências entre unidades</summary>
    {open && <>
      <p>Registre a movimentação física após conferir origem e destino. Lote, custo e validade são preservados. Para devolver, registre uma transferência no sentido inverso.</p>
      {error && <Alert tone="danger">{error}</Alert>}{notice && <Alert tone="success">{notice}</Alert>}
      {!history ? <p role="status">Carregando transferências…</p> : <>
        {manager && (units.length ? <form className="k-ops-form" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
          <fieldset disabled={busy}><legend>Nova transferência</legend>
            <label>Produto<select aria-label="Produto" name="productId" required defaultValue=""><option value="" disabled>Selecione</option>
              {products.filter(p => p.stockManaged && p.stockMilli > 0).map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
            </select></label>
            <label>Destino<select aria-label="Destino" name="targetUnitId" required defaultValue=""><option value="" disabled>Selecione</option>
              {units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select></label>
            <label>Quantidade<input name="quantity" type="number" min="0.001" max="1000000" step="0.001" required /></label>
            <label>Motivo<textarea name="reason" minLength={1} maxLength={1000} required /></label>
            <label><input name="confirmed" type="checkbox" required />Conferi a transferência física entre as unidades.</label>
            <button type="submit">Registrar transferência</button>
          </fieldset>
        </form> : <p>Não há outra unidade operacional autorizada para receber estoque.</p>)}
        {history.items.length === 0 ? <p>Nenhuma transferência registrada nesta unidade.</p> : <ul>
          {history.items.map(item => <li key={item.id}>
            <strong>{item.product.name}</strong> — {new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(item.quantityMilli / 1000)} {item.product.unit}
            <p>{item.sourceName} → {item.targetName}</p>
            <p>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone }).format(new Date(item.createdAt))} · {item.reason}</p>
          </li>)}
        </ul>}
        {history.nextCursor && <button type="button" disabled={busy} onClick={() => void more()}>Carregar mais transferências</button>}
      </>}
    </>}
  </details>;
}
