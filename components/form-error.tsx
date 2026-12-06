"use client";

import { useEffect, useRef } from "react";

/** Visible, announced error that is scrolled into view and focused each time a new one arrives (`n` changes). */
export function FormError({ error, n, focus = true }: { error?: string; n?: number; focus?: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // With per-field errors the first invalid field gets focus instead (useFocusFirstError).
    if (!error || !ref.current || !focus) return;
    ref.current.scrollIntoView({ block: "center", behavior: "smooth" });
    ref.current.focus({ preventScroll: true });
  }, [error, n, focus]);
  if (!error) return null;
  return (
    <p ref={ref} tabIndex={-1} role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive outline-none">
      {error}
    </p>
  );
}
