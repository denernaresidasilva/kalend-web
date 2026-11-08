"use client";
import { useEffect, useRef, useState } from "react";
import { UpdateBusyError, watchEditedFields, withSafeUpdate } from "@/lib/pwa-update";
import { clearLocalPush } from "@/lib/push/lifecycle";
import { watchInstall, type InstallEvent } from "@/lib/push/install";
export function PwaProvider() {
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);
  const fields = useRef<ReturnType<typeof watchEditedFields> | null>(null);
  const updatingRef = useRef(false);
  useEffect(() => {
    fields.current = watchEditedFields(document);
    const unwatch = watchInstall((event, hint) => { setInstall(event); setIos(hint); });
    let alive = true;
    let reg: ServiceWorkerRegistration | undefined;
    let worker: ServiceWorker | null = null;
    const inspect = () => { if (alive && reg?.waiting) setWaiting(reg.waiting); };
    const state = () => { if (worker?.state === "installed") inspect(); };
    const update = () => { worker?.removeEventListener("statechange", state); worker = reg?.installing ?? null; worker?.addEventListener("statechange", state); };
    const check = () => { if (reg) void reg.update().catch(() => {}); };
    const sessionEnd = () => { void clearLocalPush().catch(() => {
      if (alive) setError("A sessão foi encerrada. Não foi possível limpar a inscrição local; confira as permissões deste navegador.");
    }); };
    if (window.isSecureContext && navigator.serviceWorker) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(value => {
        if (!alive) return;
        reg = value; inspect(); update(); reg.addEventListener("updatefound", update);
      }).catch(() => { if (alive) setError("Não foi possível preparar o aplicativo. Recarregue para tentar novamente."); });
    }
    window.addEventListener("focus", check);
    window.addEventListener("kalend:session-ended", sessionEnd);
    return () => { fields.current?.dispose(); fields.current = null; alive = false; unwatch(); reg?.removeEventListener("updatefound", update); worker?.removeEventListener("statechange", state); window.removeEventListener("focus", check); window.removeEventListener("kalend:session-ended", sessionEnd); };
  }, []);
  async function installApp() {
    if (!install) return;
    const event = install; setInstall(null);
    try { await event.prompt(); await event.userChoice; } catch { setError("Não foi possível instalar. Tente pelo menu do navegador."); }
  }
  async function updateApp() {
    if (!waiting || updatingRef.current) return;
    updatingRef.current = true; setUpdating(true); setError("");
    try {
      await withSafeUpdate(async () => {
        if (fields.current?.hasEdits() && !window.confirm("Há campos preenchidos nesta página que podem não ter sido salvos. Atualizar recarregará a página. Deseja continuar?")) return;
        if (waiting.state === "redundant") { setWaiting(null); throw new Error("stale worker"); }
        await new Promise<void>((_resolve, reject) => {
          // Hold the exclusive lock until navigation destroys this document.
          // On failure, remove the listener before releasing the lock.
          const changed = () => window.location.reload();
          const timer = window.setTimeout(() => {
            navigator.serviceWorker.removeEventListener("controllerchange", changed);
            reject(new Error("update timeout"));
          }, 15000);
          if (waiting.state === "activated") { window.location.reload(); return; }
          navigator.serviceWorker.addEventListener("controllerchange", changed, { once: true });
          try { waiting.postMessage({ type: "KALEND_UPDATE" }); }
          catch (error) { window.clearTimeout(timer); navigator.serviceWorker.removeEventListener("controllerchange", changed); reject(error); }
        });
      });
    } catch (error) {
      setError(error instanceof UpdateBusyError
        ? "Conclua as gravações em todas as abas antes de atualizar. Se este navegador não permitir a atualização segura, salve seu trabalho e recarregue manualmente."
        : "Não foi possível concluir a atualização. Seu trabalho permanece nesta página. Tente novamente depois de salvar.");
    } finally { updatingRef.current = false; setUpdating(false); }
  }

  if (!install && !ios && !waiting && !error) return null;
  return <aside className="pwa-banner" aria-label="Aplicativo Kalend">
    {install && <button type="button" onClick={() => void installApp()}>Instalar Kalend</button>}
    {ios && <p>Para instalar o Kalend, use Compartilhar → Adicionar à Tela de Início no navegador compatível.</p>}
    {waiting && <><p>Há uma atualização do Kalend. Salve seu trabalho antes de atualizar.</p><button type="button" disabled={updating} onClick={() => void updateApp()}>{updating ? "Atualizando aplicativo…" : "Atualizar aplicativo"}</button></>}
    {error && <p role="status">{error}</p>}
  </aside>;
}
