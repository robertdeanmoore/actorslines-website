// Inlet pipe edge function. Deploy: `supabase functions deploy inlet --no-verify-jwt` (bearer is
// INLET_TOKEN, not a user JWT; only this function is deployed that way). Logic and tests: core.ts.
// Secrets: INLET_TOKEN (fails closed with 503 when unset), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// SCRIPT_INLET_PUBLIC_KEY (script-report routes only; see script_routes.ts).
// BREVO_API_KEY, MAIL_FROM: the one member email sent after the NAS confirms a purge (as in submit-request-app).

import { handleInlet } from "./core.ts";
import { messageFields } from "./email_brand.ts";

async function mail(to: string, subject: string, text: string): Promise<boolean> {
  const [fromName, fromEmail] =
    (Deno.env.get("MAIL_FROM") ?? "Actors Lines <hello@actorslines.app>").match(/^(.*?)\s*<(.+)>$/)?.slice(1) ??
      ["Actors Lines", Deno.env.get("MAIL_FROM")!];
  const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: fromName, email: fromEmail }, to: [{ email: to }], ...messageFields({ subject, text }, "applicant") }),
  });
  await resp.body?.cancel().catch(() => {});
  return resp.ok;
}

Deno.serve((req) =>
  handleInlet(req, {
    token: Deno.env.get("INLET_TOKEN"),
    supabaseUrl: Deno.env.get("SUPABASE_URL")!,
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    fetchFn: fetch,
    scriptPublicKey: Deno.env.get("SCRIPT_INLET_PUBLIC_KEY"),
    mail,
  }));
