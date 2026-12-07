"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";

type ToastInput = {
  title: string;
  description?: string;
  /** One optional action, e.g. Undo. */
  action?: { label: string; onClick: () => void };
  variant?: "default" | "error";
};
type ToastItem = ToastInput & { id: number; path: string };

const Ctx = createContext<(t: ToastInput) => void>(() => {});

/** The one place every action confirms itself. Polite live region for success, assertive for errors. */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const path = usePathname();
  const pathRef = useRef(path);
  // A toast belongs to the page it was raised on: leaving that page drops it (no stale "Undo" for a role you left).
  useEffect(() => {
    pathRef.current = path;
    setItems((l) => l.filter((t) => t.path === path));
  }, [path]);

  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback((t: ToastInput) => {
    const id = next.current++;
    setItems((l) => [...l.slice(-2), { ...t, id, path: typeof window === "undefined" ? pathRef.current : window.location.pathname }]);
  }, []);
  const value = useMemo(() => toast, [toast]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-end" data-testid="toasts">
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {items.filter((t) => t.variant !== "error").map((t) => <Toast key={t.id} t={t} onDone={dismiss} />)}
        </div>
        <div role="alert" aria-live="assertive" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {items.filter((t) => t.variant === "error").map((t) => <Toast key={t.id} t={t} onDone={dismiss} />)}
        </div>
      </div>
    </Ctx.Provider>
  );
}

function Toast({ t, onDone }: { t: ToastItem; onDone: (id: number) => void }) {
  useEffect(() => {
    const id = setTimeout(() => onDone(t.id), t.action ? 8000 : 5000);
    return () => clearTimeout(id);
  }, [t, onDone]);
  return (
    <div className="pointer-events-auto flex min-h-14 w-full max-w-sm items-center gap-3 rounded-lg border bg-background px-3 py-3 text-sm shadow-lg" data-testid="toast">
      <div className="min-w-0 flex-1">
        <p className={t.variant === "error" ? "font-medium text-destructive" : "font-medium"}>{t.title}</p>
        {t.description && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{t.description}</p>}
      </div>
      {t.action && (
        <button
          type="button"
          onClick={() => { t.action!.onClick(); onDone(t.id); }}
          className="min-h-9 shrink-0 rounded-md px-2 font-medium text-brand underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" onClick={() => onDone(t.id)} className="-m-1 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
