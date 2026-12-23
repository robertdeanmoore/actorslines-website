import { useEffect, useState } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { AUTH_LOAD_ERROR, AUTH_LOAD_TIMEOUT_MS, withTimeout } from "./authLoad";
import { decideAdminGate, type AdminGate } from "./adminGate";
import { supabase } from "../lib/supabase";
import { isNightTheme } from "../lib/theme";
import { useNoindex } from "../lib/useNoindex";
import MfaStepUp from "../components/MfaStepUp";
import Card from "../components/ui/Card";
import { Container } from "../components/ui/Layout";
import { ErrorState, LoadingState } from "../components/ui/States";

/** Also marks every signed-in page (admin included, being nested) noindex (ADR-0186). */
export function RequireAuth() {
  useNoindex();
  const { session, profile, loading, needsMfa, error, retry } = useAuth();
  const location = useLocation();
  const night = isNightTheme();
  if (loading)
    return night ? (
      <Container size="detail">
        <LoadingState label="Loading..." />
      </Container>
    ) : (
      <p className="p-8 text-center text-gray-500">Loading…</p>
    );
  if (error)
    return (
      <Container size="detail">
        <ErrorState
          title="Could not load your account"
          message={error}
          onRetry={() => void retry()}
        />
        <p className="mt-4 text-center">
          <Link to="/login" state={{ from: location }}>Sign in again</Link>
        </p>
      </Container>
    );
  if (!session || needsMfa)
    return <Navigate to="/login" state={{ from: location }} replace />;
  if (!profile)
    return night ? (
      <Container size="detail">
        <LoadingState label="Loading..." />
      </Container>
    ) : (
      <p className="p-8 text-center text-gray-500">Loading profile…</p>
    );
  return <Outlet />;
}

/**
 * Admin role plus an aal2 session. The answer is kept per user, not per render: a background token refresh
 * re-checks quietly and must not unmount the page, or a half-written form would be lost.
 */
export function RequireAdmin() {
  const { session, profile, loading } = useAuth();
  const [checked, setChecked] = useState<{ userId: string; gate: AdminGate } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const userId = session?.user.id ?? null;
  const token = session?.access_token ?? null;
  const isAdminRole = profile?.role === "admin";

  useEffect(() => {
    if (!userId || !isAdminRole) return;
    let current = true;
    void withTimeout(supabase.auth.mfa.getAuthenticatorAssuranceLevel(), AUTH_LOAD_TIMEOUT_MS, "Checking admin access")
      .then(decideAdminGate, (): AdminGate => "error")
      .then((gate) => {
        if (!current) return;
        // A failed background re-check keeps an open page open; the server still refuses anything below aal2.
        setChecked((prev) => gate === "error" && prev?.userId === userId && prev.gate === "admin" ? prev : { userId, gate });
      });
    return () => { current = false; };
  }, [userId, token, isAdminRole, attempt]);

  if (!loading && !isAdminRole) return <Navigate to="/" replace />;
  const gate = checked !== null && checked.userId === userId ? checked.gate : null;
  if (loading || gate === null)
    return isNightTheme() ? (
      <Container size="detail">
        <LoadingState label="Loading..." />
      </Container>
    ) : (
      <p className="p-8 text-center text-gray-500">Loading…</p>
    );
  if (gate === "admin") return <Outlet />;
  if (gate === "error")
    return (
      <Container size="detail">
        <ErrorState
          title="Could not check your admin access"
          message={AUTH_LOAD_ERROR}
          onRetry={() => { setChecked(null); setAttempt((n) => n + 1); }}
        />
      </Container>
    );
  return (
    <Container size="form">
      <Card as="section">
        <h1 className="al-auth__title">Admin pages need your authenticator code</h1>
        {gate === "stepup" ? (
          <MfaStepUp
            intro="Enter the 6-digit code from your authenticator app to open the admin pages."
            onDone={() => setAttempt((n) => n + 1)}
          />
        ) : (
          <p>
            Your account has no authenticator app yet. <Link to="/profile">Set one up on your profile</Link>, then
            come back to this page.
          </p>
        )}
      </Card>
    </Container>
  );
}
