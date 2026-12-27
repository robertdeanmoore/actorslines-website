// Admin review of script problem reports (WIP #255 P8.3). Separate from every member-facing function.
//
//   POST { action, request_id, ... }   Authorization: the admin's own session JWT
//   action: links | reject | approve | outcome | send-fixed | resend | delete-files
//
// Authorisation: public.is_admin_aal2() is run with the caller's own JWT (admin role and second factor),
// on every call, before anything else. Only then is the service-role client used.
// Secrets (names only): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, BREVO_API_KEY, MAIL_FROM.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { runReview, type Caller } from "./review.ts";
import { supabaseReviewStore } from "./review_store.ts";

const ALLOWED_ORIGINS = new Set(["https://actorslines.app", "https://www.actorslines.app"]);

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://actorslines.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    Vary: "Origin",
  };
}

async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const [fromName, fromEmail] =
    (Deno.env.get("MAIL_FROM") ?? "Actors Lines <hello@actorslines.app>")
      .match(/^(.*) <(.*)>$/)?.slice(1) ?? ["Actors Lines", "hello@actorslines.app"];
  const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: fromName, email: fromEmail }, to: [{ email: to }], subject, textContent: text }),
  });
  if (!resp.ok) console.error(`[script-admin] brevo send failed status=${resp.status}`);
  return resp.ok;
}

Deno.serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (status: number, payload: unknown) =>
    new Response(JSON.stringify(payload), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  try {
    const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await asCaller.auth.getUser();
    const caller: Caller = { signedIn: !!user, adminAal2: false };
    if (user) {
      const { data, error } = await asCaller.rpc("is_admin_aal2");
      caller.adminAal2 = !error && data === true;
    }
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const r = await runReview(
      { store: supabaseReviewStore(admin), mail: sendEmail, now: () => Date.now() },
      caller, await req.json().catch(() => null));
    return json(r.status, r.body);
  } catch (e) {
    console.error(`[script-admin] failed: ${e instanceof Error ? e.message : "unknown"}`);
    return json(500, { error: "That did not work, and nothing has changed. Try again." });
  }
});
