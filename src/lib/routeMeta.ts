// Per-route <title> and meta description, plus the landing page's SoftwareApplication JSON-LD.
// Pure module (no Vite or DOM imports) so the worker test runner can import it. The default
// description must match index.html. Wording is factual and taken from existing site text;
// Clarity owns any change of voice.

export const SITE_URL = "https://actorslines.app";
export const DEFAULT_TITLE = "Actors Lines";
export const DEFAULT_DESCRIPTION =
  "Actors Lines: the Android line-learning app for actors. Scan your script, hide and reveal your lines, and hear the other parts read aloud.";

const SUFFIX = " | Actors Lines";

/** Title of the catch-all 404 view; useRouteMeta keeps it instead of the site default. */
export const NOT_FOUND_TITLE = `Page not found${SUFFIX}`;
/** Attribute NotFound puts on its robots meta so the route-meta effect knows the 404 view is showing. */
export const NOT_FOUND_MARKER = "data-al-notfound";

export type RouteMeta = { title: string; description: string };

export type KbLookup = (slug: string) => { title: string; summary: string } | undefined;

const STATIC_META: Record<string, Partial<RouteMeta>> = {
  "/kb": {
    title: `Knowledge base${SUFFIX}`,
    description: "Line-learning technique, and getting the most from Actors Lines.",
  },
  "/privacy": {
    title: `Privacy Policy${SUFFIX}`,
    description: "What information Actors Lines collects, who handles it, how long we keep it, and your rights.",
  },
  "/delete-account": {
    title: `Delete your account${SUFFIX}`,
    description:
      "How to delete your Actors Lines account and what data is removed immediately or kept for abuse prevention.",
  },
  "/terms": {
    title: `Terms of Use${SUFFIX}`,
    description: "The terms for using the Actors Lines app and website: access, your account, acceptable use and our responsibilities.",
  },
  "/login": {
    title: `Sign in${SUFFIX}`,
    description: "Sign in to your Actors Lines account.",
  },
  "/register": {
    title: `Invite only${SUFFIX}`,
    description: "Actors Lines sign-up is by invitation.",
  },
  "/tutorials": { title: `Tutorials${SUFFIX}` },
  "/pricing": {
    title: `Pricing${SUFFIX}`,
    description:
      "Actors Lines pricing: one-off 6-month licences, never a subscription. Manual renewal — nothing is auto-billed.",
  },
  // WIP #257 marketing pages (copy: Clarity 2026-11-14). Indexable from go-live (WIP #257 slice 6a).
  "/features": {
    title: `Features${SUFFIX}`,
    description:
      "How Actors Lines helps actors learn lines: scan a script, hide and reveal your lines, hear the other parts, check how each line went.",
  },
  "/classics": {
    title: `Free classic plays${SUFFIX}`,
    description:
      "Browse free public-domain plays pre-formatted for instant one-tap import in the Actors Lines app. No AI key needed.",
  },
  "/faq": {
    title: `Frequently asked questions${SUFFIX}`,
    description: "Answers to common questions about Actors Lines: getting started, using the app, and your data.",
  },
  "/beta": {
    title: `Join the beta programme${SUFFIX}`,
    description: "Apply to join the Actors Lines beta programme for Android. Applications are reviewed and accepted applicants are invited. Places are limited.",
  },
  "/support": {
    title: `Support${SUFFIX}`,
    description: "Get help with Actors Lines: guides, email support and how to suggest a feature.",
  },
};

/** Title and description for a pathname. Unknown routes get the site defaults. */
export function routeMeta(pathname: string, kb: KbLookup): RouteMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const article = path.match(/^\/kb\/([^/]+)$/);
  if (article) {
    const found = kb(article[1]);
    if (found) {
      return { title: `${found.title}${SUFFIX}`, description: found.summary || DEFAULT_DESCRIPTION };
    }
    return { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION };
  }
  const entry = STATIC_META[path] ?? {};
  return {
    title: entry.title ?? DEFAULT_TITLE,
    description: entry.description ?? DEFAULT_DESCRIPTION,
  };
}

/**
 * schema.org SoftwareApplication for the landing page. Deliberately has no offers, price, rating,
 * version or review fields (nothing is promised in structured data), and says Android only (the
 * iPhone wording on the site is "being explored").
 */
export function softwareApplicationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Actors Lines",
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_URL}/`,
    image: `${SITE_URL}/assets/logo-mark.png`,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Android",
  };
}

/** JSON for a <script type="application/ld+json"> body; "<" is escaped so the data cannot close the tag. */
export function jsonLdText(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
