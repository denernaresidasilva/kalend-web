// Memory-only coordination. Never retain request bodies, field values or credentials.
const LOCK = "kalend-pwa-write";
let pending = 0;
export function pendingMutations() { return pending; }
export async function withPendingMutation<T>(method: string | undefined, work: () => Promise<T>): Promise<T> {
  if (["GET", "HEAD", "OPTIONS"].includes((method || "GET").toUpperCase())) return work();
  pending++;
  try {
    return typeof navigator !== "undefined" && navigator.locks
      ? await navigator.locks.request(LOCK, { mode: "shared" }, work)
      : await work();
  } finally { pending--; }
}
export class UpdateBusyError extends Error {}
// ifAvailable never queues an unexpected reload behind a slow financial write.
export async function withSafeUpdate(work: () => Promise<void>): Promise<void> {
  if (pending) throw new UpdateBusyError();
  if (typeof navigator !== "undefined" && navigator.locks) {
    await navigator.locks.request(LOCK, { mode: "exclusive", ifAvailable: true }, async lock => {
      if (!lock || pending) throw new UpdateBusyError();
      await work();
    });
  } else {
    // Cross-tab exclusion cannot be guaranteed on this browser. A manual reload
    // remains available after the user finishes work in all tabs.
    throw new UpdateBusyError();
  }
}
export function watchEditedFields(doc: Document, ignored?: Element | null) {
  const changed = new Set<Element>();
  const edited = (event: Event) => {
    const target = event.target;
    if (target instanceof Element && !ignored?.contains(target) && target.matches("input:not([type=hidden]):not([type=submit]):not([type=button]),textarea,select,[contenteditable=true]")) changed.add(target);
  };
  const reset = (event: Event) => {
    if (event.target instanceof Element) for (const field of changed) if (event.target.contains(field)) changed.delete(field);
  };
  doc.addEventListener("input", edited, true); doc.addEventListener("change", edited, true); doc.addEventListener("reset", reset, true);
  return {
    hasEdits() { for (const field of changed) if (!field.isConnected) changed.delete(field); return changed.size > 0; },
    dispose() { doc.removeEventListener("input", edited, true); doc.removeEventListener("change", edited, true); doc.removeEventListener("reset", reset, true); changed.clear(); },
  };
}
