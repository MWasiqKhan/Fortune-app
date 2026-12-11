"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./ui/Modal";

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
    if (state) confirmRef.current?.focus();
  }, [state]);

  const dialog = (
    <Modal
      open={Boolean(state)}
      onClose={() => close(false)}
      title={state?.title ?? ""}
      footer={
        <>
          <button className="btn-secondary" onClick={() => close(false)}>
            {state?.cancelLabel ?? "Cancel"}
          </button>
          <button ref={confirmRef} className={state?.danger ? "btn-danger" : "btn-primary"} onClick={() => close(true)}>
            {state?.confirmLabel ?? "OK"}
          </button>
        </>
      }
    >
      {state?.message}
    </Modal>
  );

  return [dialog, ask];
}
