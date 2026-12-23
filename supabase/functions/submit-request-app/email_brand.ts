// Shared brand wrapper for Actors Lines emails (WIP #269 F6; all templates since WIP #321).
// Pure (no Deno APIs). A function must not import from outside its own directory, so every function that sends
// mail keeps a byte-identical copy; beta-decide/email_brand.test.ts asserts they stay equal and none bypasses it.
//
// Input is the plain-text email the templates already produce. Output adds a branded HTML body
// (small logo, brand-colour rule, signature with the website link) and a matching text signature.

export const BRAND_SITE_URL = "https://actorslines.app";
/** Existing public asset, the same file the website header uses (public/assets/logo-mark.png). */
export const BRAND_LOGO_URL = `${BRAND_SITE_URL}/assets/logo-mark.png`;
/** Brand purple, `--al-brand` in src/styles/tokens.css. */
export const BRAND_COLOUR = "#5C1BAD";
const INK = "#2B2A26"; // --al-paper-ink
const MUTED = "#5A544C"; // --al-paper-muted

export type PlainEmail = { subject: string; text: string };
export type BrandedEmail = PlainEmail & { html: string };

export const TEXT_SIGNATURE = `\n--\nActors Lines\n${BRAND_SITE_URL}\n`;

export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Turns bare http(s) URLs in already-escaped text into links, leaving trailing punctuation outside. */
function linkify(escaped: string): string {
  return escaped.replace(/https?:\/\/[^\s<]+/g, (url) => {
    const m = url.match(/^(.*?)([.,;:!?)]*)$/s);
    const href = m?.[1] ?? url;
    const tail = m?.[2] ?? "";
    return `<a href="${href}" style="color:${BRAND_COLOUR};">${href}</a>${tail}`;
  });
}

function paragraphs(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((block) =>
      `<p style="margin:0 0 16px 0;line-height:1.5;">${linkify(escapeHtml(block)).replaceAll("\n", "<br>")}</p>`
    )
    .join("\n");
}

export function brandEmail(email: PlainEmail): BrandedEmail {
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#FBF7EF;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF7EF;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-top:4px solid ${BRAND_COLOUR};font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${INK};"><tr><td style="padding:24px;">
<p style="margin:0 0 20px 0;"><a href="${BRAND_SITE_URL}"><img src="${BRAND_LOGO_URL}" alt="Actors Lines" width="40" height="39" style="border:0;display:block;"></a></p>
${paragraphs(email.text)}
<hr style="border:0;border-top:1px solid ${BRAND_COLOUR};margin:24px 0 12px 0;">
<p style="margin:0;font-size:13px;color:${MUTED};">Actors Lines<br><a href="${BRAND_SITE_URL}" style="color:${BRAND_COLOUR};">actorslines.app</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject: email.subject, text: email.text.replace(/\s+$/, "\n") + TEXT_SIGNATURE, html };
}

/**
 * Mail body fields for the provider. `audience: "applicant"` gets the branded HTML part. `"admin"` mail
 * (it carries applicant free text) is text only, so a planted URL never becomes a link (Holly C1).
 */
export function messageFields(
  email: PlainEmail,
  audience: "applicant" | "admin",
): { subject: string; textContent: string; htmlContent?: string } {
  if (audience === "admin") return { subject: email.subject, textContent: email.text };
  const b = brandEmail(email);
  return { subject: b.subject, textContent: b.text, htmlContent: b.html };
}
