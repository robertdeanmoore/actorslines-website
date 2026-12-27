import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { LoadingState, ErrorState } from "../../components/ui/States";
import { Container } from "../../components/ui/Layout";
import AdminRequestPage from "./AdminRequestPage";
import AdminScriptReportPage from "./AdminScriptReportPage";
import ScriptAdminGate from "../../components/script/ScriptAdminGate";

/** A script report has its own screen: none of the support or enhancement controls may appear on it. */
export default function AdminRequestRoute() {
  const { id } = useParams();
  const [found, setFound] = useState<{ id: string; kind: string | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    supabase.from("enhancement_requests").select("kind").eq("id", id).maybeSingle().then(({ data, error }) => {
      if (cancelled) return;
      if (error) setFailed(true);
      else setFound({ id: id!, kind: (data as { kind?: string } | null)?.kind ?? null });
    });
    return () => { cancelled = true; };
  }, [id, attempt]);

  // Never fall through to the ordinary page until the type is known.
  if (failed) {
    return <Container size="detail"><ErrorState message="Could not load this request." onRetry={() => setAttempt((n) => n + 1)} /></Container>;
  }
  if (!found || found.id !== id) return <Container size="detail"><LoadingState label="Loading…" /></Container>;
  return found.kind === "script" ? <ScriptAdminGate key={id}><AdminScriptReportPage requestId={Number(id)} /></ScriptAdminGate> : <AdminRequestPage />;
}
