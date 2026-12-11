"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

type Toast = { id: number; text: string; tone: "success" | "danger" | "info" };
const ToastContext = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});

/** Toast notifications, bottom-right. Use: const toast = useToast(); toast("Saved", "success"). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const remove = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const show = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const ICON = { success: CheckCircle2, danger: AlertTriangle, info: Info };
  const COLOUR = { success: "text-success", danger: "text-danger", info: "text-info" };
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-20 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 md:bottom-4">
        {toasts.map((t) => {
          const Icon = ICON[t.tone];
          return (
            <div key={t.id} role="status" className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3 shadow-pop">
              <Icon size={18} strokeWidth={1.8} className={`mt-0.5 shrink-0 ${COLOUR[t.tone]}`} aria-hidden />
              <p className="flex-1 text-[14px] text-text">{t.text}</p>
              <button type="button" onClick={() => remove(t.id)} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-md text-text-muted hover:bg-surface-active">
                <X size={16} strokeWidth={1.8} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
