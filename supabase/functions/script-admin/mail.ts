// Sending one branded member email through Brevo. Gives up rather than hang: an unsent email is recorded and can
// be resent, a request killed while waiting cannot.

import { messageFields } from "./email_brand.ts";

export function brevoMail(fetchFn: typeof fetch, apiKey: string, mailFrom: string, timeoutMs = 10_000) {
  return async (to: string, subject: string, text: string): Promise<boolean> => {
    const [name, email] = mailFrom.match(/^(.*) <(.*)>$/)?.slice(1) ?? ["Actors Lines", "hello@actorslines.app"];
    try {
      const resp = await fetchFn("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ sender: { name, email }, to: [{ email: to }], ...messageFields({ subject, text }, "applicant") }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!resp.ok) console.error(`[script-admin] brevo send failed status=${resp.status}`);
      return resp.ok;
    } catch {
      console.error("[script-admin] brevo send failed or timed out");
      return false;
    }
  };
}
