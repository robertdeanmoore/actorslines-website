import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { LoadingState, ErrorState } from "../../components/ui/States";
import { Container } from "../../components/ui/Layout";
import AdminRequestPage from "./AdminRequestPage";
import AdminScriptReportPage from "./AdminScriptReportPage";
import ScriptAdminGate from "../../components/script/ScriptAdminGate";
import { adminRoute, queueAddress, QUEUE_MEMORY_KEY } from "../../lib/scriptReview";
import LinkButton from "../../components/ui/LinkButton";

/** A script report has its own screen: none of the support or enhancement controls may appear on it. */
export default function AdminRequestRoute() {
  const { id } = useParams();
  const [found, setFound] = useState<{ id: string; route: "hidden" | "script" | "ordinary" } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    supabase.from("enhancement_requests").select("kind").eq("id", id).maybeSingle().then((result) => {
      if (cancelled) return;
      const route = adminRoute(result);
      if (route === "failed") setFailed(true);
      else setFound({ id: id!, route });
    });
    return () => { cancelled = true; };
  }, [id, attempt]);

  // Never fall through to the ordinary page until the type is known.
  if (failed) {
    return <Container size="detail"><ErrorState message="Could not load this request." onRetry={() => setAttempt((n) => n + 1)} /></Container>;
  }
  if (!found || found.id !== id) return <Container size="detail"><LoadingState label="Loading…" /></Container>;
  // Hidden until the second factor is given: ask for it, then look again. Still nothing: it does not exist.
  if (found.route === "hidden") {
    return (
      <ScriptAdminGate key={id} onStepUp={() => { setFound(null); setAttempt((n) => n + 1); }}>
        <Container size="detail">
          <ErrorState title="Not found" message="There is no request with that number." />
          <LinkButton to={queueAddress(sessionStorage.getItem(QUEUE_MEMORY_KEY))} variant="ghost">Back to queue</LinkButton>
        </Container>
      </ScriptAdminGate>
    );
  }
  return found.route === "script" ? <ScriptAdminGate key={id}><AdminScriptReportPage requestId={Number(id)} /></ScriptAdminGate> : <AdminRequestPage />;
}
