# Marketing pages (`/features`, `/faq`, `/support`)

**Purpose:** the go-live pages for the redesign (WIP #257, "go live with new look and content, no payments"). Copy is Clarity's, verbatim: `Actors Lines - Website Features Page Copy`, `... FAQ Page Copy`, `... Support Page Copy` (2026-11-14, RobLife `Deliverables/`). Holly is reviewing the copy: any line she changes must be changed here too, and the change listed in the PR.

**Status:** live from slice 6a (WIP #257): indexable, in `public/sitemap.xml` and `llms.txt`, linked from the public nav (Features, FAQ, Support). The footer links are added after the legal-pages PR lands. No price, trial, licence or Rehearse wording anywhere on these pages (`worker/discoverability.test.ts` checks the meta text).

**Key files**
- `src/pages/FeaturesPage.tsx`, `FaqPage.tsx`, `SupportPage.tsx`: page content (SupportPage copy is static; Features and FAQ render from the DB with defaults as fallback).
- `src/components/marketing/MarketingHead.tsx`: h1 and lead.
- `src/lib/routeMeta.ts`: title and description per route.
- `src/components/ui/Accordion.tsx`: FAQ disclosure rows (native `<details>`, keyboard and screen-reader support built in).
- `src/styles/marketing.css`: tokens only, plus the inline-edit card/toolbar styles.
- `src/content/featuresDefaults.ts`, `src/content/faqDefaults.ts`: default features and FAQ content, used when Supabase is unconfigured, the query fails, or the tables are empty.
- `src/lib/features.ts`, `src/lib/faq.ts`: fetch/save against the DB tables.
- `src/lib/featuresValidation.ts`, `src/lib/faqValidation.ts`: limits and normalisation (pure, unit-tested).
- `src/lib/inlineLinks.ts` + `src/components/ui/RichText.tsx`: safe inline link parsing and rendering (no `dangerouslySetInnerHTML` anywhere).

**Content tables and inline AAL2 admin editing (WIP #326):** `/features` renders from the unified `public.features` table (one row per feature: `slug`, `title`, `description`, `bullets` (string array), `note`, `show_on_front_page`, `sort_order`); `/faq` renders from `public.faq_categories` + `public.faq_items` (`category_id`, `question`, `answer`, `sort_order`). AAL2 admins (same `resolveAdminAccess` gate as the landing page) get an "Admin view" bar on both pages with an inline edit mode: reorder, add, delete (confirm-guarded), edit in place, and save via diffed upsert/delete (`saveFeatures`, `saveFaq`). `/faq` hides empty sections from public visitors; if no feature rows are ticked for the front page, the landing-page features section hides completely. The landing page's bento section now renders the front-page features (`show_on_front_page`) from the same table with a "See all features" CTA, and the front-page bento modal path is retired. Limits: 50 features / 20 bullets each; 30 FAQ sections / 200 questions total; deleting a FAQ section is blocked while it still has questions.

**Zero-orphan bento grid (WIP #326):** `src/components/ui/bentoLayout.ts` picks a grid mode and per-tile placement for any count from 1 up (`single`, `two-col`, `asymmetric`, `six-col`); the 6-column grid fills rows of 3 (`span 2`) and closes with 50/50 rows (`span 3`) so counts like 7, 8, 10, 11 never leave a one-card orphan. Unit-tested over counts 1..15 (`bentoLayout.test.ts`, `FeatureRow.test.ts`).

**Safe inline links (WIP #326):** feature descriptions/bullets/notes and FAQ answers accept `[link text](url)` markdown-style links, parsed by `src/lib/inlineLinks.ts` and rendered as React elements by `RichText`. Allowed: internal paths (`/...`, never `//...`), anchors (`#name`), `https://` URLs, and `mailto:` addresses. Everything else (`javascript:`, `data:`, `http:`, `//evil.com`, control characters) renders literally as plain text, never as a link. The edit UIs show the syntax as a tip above the relevant inputs.

**Full-width FAQ layout (WIP #326):** `/features` and `/faq` are full-bleed routes in `Layout.tsx` and wrap themselves in `<Container size="page">`, so their outer width matches the header/footer guide bars (72rem + gutter) instead of the old `max-w-5xl` column. The `li` max-width clamp in `marketing.css` is scoped to `.al-mkt-list li` (not all `.al-mkt li`), and the accordion panel's `60ch` cap was removed, so FAQ rows, chevrons, dividers and answer text expand to the full container width.

**FAQ structured data:** FAQPage JSON-LD is not added (Clarity: not recommended, Holly point open).

**Go-live:** done in slice 6a. **CTA:** the Landing hero, the Landing Coming-soon band and the Features page CTA are "Apply to join the beta", linking to `/beta` (no mailto; replaces the interim "Tell me when it's ready" mailto). The Support, FAQ and Footer mailtos stay. `/beta` is the Android interest list: applications are reviewed and acceptance follows Google Play closed-testing readiness. **Nav:** signed-out order Features, FAQ, Help, Videos, Support; signed-in members get Videos and Support at the end in the night look only (the standard look header would wrap, D8). **404:** unknown URLs render the NotFound view (noindex, night look); the Worker returns HTTP 404 with the SPA shell for any page path not in `KNOWN_ROUTES` (`worker/routing.ts`, kept in step with `src/App.tsx` by a test), 200 for known paths in any letter case, and no canonical link on the 404. Canonical links lowercase static path segments (`/Features` -> `/features`). Compact Turnstile follows rotation (widget remounts, token cleared). Still open: footer links (legal-pages PR).
