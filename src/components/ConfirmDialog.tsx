"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Ask = { title: string; message?: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean };

/**
 * In-page confirmation dialog (instead of the browser's confirm()).
 *   const [dialog, ask] = useConfirm();
 *   if (!(await ask({ title: "Delete this book?", confirmLabel: "Delete", danger: true }))) return;
 *   ...  and render {dialog} somewhere in the component.
 */
export function useConfirm(): [React.ReactNode, (a: Ask) => Promise<boolean>] {
  const [state, setState] = useState<(Ask & { resolve: (ok: boolean) => void }) | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const ask = useCallback((a: Ask) => new Promise<boolean>((resolve) => setState({ ...a, resolve })), []);
  const close = useCallback(
    (ok: boolean) => {
      state?.resolve(ok);
      setState(null);
    },
    [state],
  );

  useEffect(() => {
    if (!state) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, close]);

  const dialog = state ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => close(false)} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title" className="font-serif text-lg font-bold">
          {state.title}
        </h2>
        {state.message && <div className="mt-2 text-sm text-ink-soft">{state.message}</div>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button className="btn-outline py-2" onClick={() => close(false)}>
            {state.cancelLabel ?? "Cancel"}
          </button>
          <button ref={confirmRef} className={`${state.danger ? "btn-danger" : "btn-primary"} py-2`} onClick={() => close(true)}>
            {state.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return [dialog, ask];
}
