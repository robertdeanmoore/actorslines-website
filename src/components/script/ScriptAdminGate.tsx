import { useCallback, useEffect, useState, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import MfaStepUp from "../MfaStepUp";
import { Container } from "../ui/Layout";
import Callout from "../ui/Callout";
import { LoadingState } from "../ui/States";

/**
 * Script reports are readable only with the second factor. A password-only (or trusted-device) admin session
 * would otherwise see an empty queue with no explanation. Script screens only: the site-wide admin step (#321)
 * is separate, and when it has run this passes straight through.
 */
export default function ScriptAdminGate({ children, onStepUp }: { children: ReactNode; onStepUp?: () => void }) {
  const [state, setState] = useState<"checking" | "ok" | "code" | "enrol">("checking");
  const check = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setState(data?.currentLevel === "aal2" ? "ok" : data?.nextLevel === "aal2" ? "code" : "enrol");
  }, []);
  useEffect(() => { void check(); }, [check]);

  if (state === "ok") return <>{children}</>;
  return (
    <Container size="detail">
      {state === "checking" && <LoadingState label="Loading…" />}
      {state === "code" && (
        <MfaStepUp intro="Enter the 6-digit code from your authenticator app to see script reports."
          onDone={() => { void check().then(onStepUp); }} />
      )}
      {state === "enrol" && (
        <Callout tone="warning">Script reports need two-step sign-in. Turn it on in your profile.</Callout>
      )}
    </Container>
  );
}
