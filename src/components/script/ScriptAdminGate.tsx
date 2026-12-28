import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import MfaStepUp from "../MfaStepUp";
import { Container } from "../ui/Layout";
import Callout from "../ui/Callout";
import { LoadingState, ErrorState } from "../ui/States";
import { gateState, type GateState } from "../../lib/scriptReview";

/**
 * Script reports are readable only with the second factor. A password-only (or trusted-device) admin session
 * would otherwise see an empty queue with no explanation. Script screens only: the site-wide admin step (#321)
 * is separate, and when it has run this passes straight through.
 */
export default function ScriptAdminGate({ children, onStepUp }: { children: ReactNode; onStepUp?: () => void }) {
  const [state, setState] = useState<"checking" | GateState>("checking");
  const check = useCallback(async () => {
    setState("checking");
    try {
      setState(gateState(await supabase.auth.mfa.getAuthenticatorAssuranceLevel()));
    } catch {
      setState("failed");
    }
  }, []);
  useEffect(() => { void check(); }, [check]);

  if (state === "ok") return <>{children}</>;
  return (
    <Container size="detail">
      {state === "checking" && <LoadingState label="Loading…" />}
      {state === "failed" && <ErrorState message="Could not check your sign-in." onRetry={() => void check()} />}
      {state === "code" && (
        <MfaStepUp intro="Enter the 6-digit code from your authenticator app to see script reports."
          onDone={() => { void check().then(onStepUp); }} />
      )}
      {state === "enrol" && (
        <Callout tone="warning">Script reports need two-step sign-in. Turn it on in <Link to="/profile">your profile</Link>.</Callout>
      )}
    </Container>
  );
}
