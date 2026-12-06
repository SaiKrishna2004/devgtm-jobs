"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Ctx = { ready: boolean; signedIn: boolean; stages: Map<string, string>; set: (jobId: string, stage: string | null) => void };
const SavedCtx = createContext<Ctx>({ ready: false, signedIn: false, stages: new Map(), set: () => {} });
export const useSaved = () => useContext(SavedCtx);

/**
 * Which jobs the signed-in visitor has saved or tracks, loaded once in the browser (their own rows, under RLS), so the
 * public pages stay cacheable and every Save button knows its state without a query per card.
 */
export function SavedProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ ready: boolean; signedIn: boolean; stages: Map<string, string> }>({ ready: false, signedIn: false, stages: new Map() });
  useEffect(() => {
    let live = true;
    (async () => {
      const supabase = createClient();
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return live && setState({ ready: true, signedIn: false, stages: new Map() });
      const { data } = await supabase.from("saved_jobs").select("job_id, stage");
      if (live) setState({ ready: true, signedIn: true, stages: new Map((data ?? []).map((r) => [r.job_id, r.stage])) });
    })();
    return () => { live = false; };
  }, []);
  const set = useCallback((jobId: string, stage: string | null) => {
    setState((p) => {
      const m = new Map(p.stages);
      if (stage === null) m.delete(jobId); else m.set(jobId, stage);
      return { ...p, stages: m };
    });
  }, []);
  const value = useMemo(() => ({ ...state, set }), [state, set]);
  return <SavedCtx.Provider value={value}>{children}</SavedCtx.Provider>;
}
