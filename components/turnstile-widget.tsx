"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, o: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve();
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = SRC;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", () => resolve());
    s.addEventListener("error", () => reject());
  });
}

/**
 * Renders Cloudflare Turnstile and writes the single-use token into a hidden `cf-turnstile-response` input.
 * Change `resetKey` after every submit: a token can be used once.
 */
export function TurnstileWidget({ resetKey = 0 }: { resetKey?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useRef<string | undefined>(undefined);

  useEffect(() => {
    let dead = false;
    loadScript()
      .then(() => {
        if (dead || !box.current || !window.turnstile || id.current) return;
        id.current = window.turnstile.render(box.current, {
          sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
          size: "flexible",
          "response-field": false, // we keep the token in our own hidden input, so the form has exactly one
          callback: (t: string) => { if (input.current) input.current.value = t; },
          "expired-callback": () => { if (input.current) input.current.value = ""; },
          "error-callback": () => { if (input.current) input.current.value = ""; },
        });
      })
      .catch(() => {});
    return () => {
      dead = true;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (resetKey > 0 && id.current) {
      if (input.current) input.current.value = "";
      window.turnstile?.reset(id.current);
    }
  }, [resetKey]);

  return (
    <>
      <div ref={box} className="min-h-[65px]" />
      <input ref={input} type="hidden" name="cf-turnstile-response" />
    </>
  );
}
