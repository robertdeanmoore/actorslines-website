// Pure rules for Robert's review of a script report (WIP #255 P8.3): reasons, the three outcome emails and
// their pages line. No Deno APIs and no imports: the website imports this file too, so the preview Robert
// reads is the text that is sent. Strings are the P8 wording file, sections 2.2 to 2.5.
// No script title in any subject line; no description or script text in any email.

export type OutcomeState = "scan_redo" | "cannot_support" | "fixed";

/** Codes allowed by the reject_reasons check in migrations 0056 and 0057. */
export type ReasonCode =
  | "dark" | "off_glass" | "blur" | "skew" | "personal_details" | "handwritten"
  | "two_speakers" | "screenplay" | "alphabet" | "not_a_script" | "other" | "files_damaged";

export type Reason = { code: ReasonCode; label: string; outcome: "scan_redo" | "cannot_support"; paragraph: string };

export const REASONS: Reason[] = [
  { code: "dark", label: "Too dark", outcome: "scan_redo", paragraph: "Parts of the scan are very dark, so the words there are hidden. This often happens when light gets in around a book or a shadow falls across the page. Try again with the lid pressed down, or in good, even light if you are using a camera." },
  { code: "off_glass", label: "Not flat on the glass, or page cut off", outcome: "scan_redo", paragraph: "Part of the page is missing or curved in the scan, because the page was not flat on the glass or not fully on it. Try again with the whole page inside the scan area and the book pressed flat. One page at a time is often easier." },
  { code: "blur", label: "Blurred", outcome: "scan_redo", paragraph: "The letters in the scan are blurred, so the app cannot tell them apart. Try again at about 300 DPI, with the page still until the scan finishes." },
  { code: "skew", label: "At an angle", outcome: "scan_redo", paragraph: "The scan is at an angle, so lines of text run into each other. Try again with the edge of the page lined up with the edge of the glass." },
  { code: "personal_details", label: "Contains personal details", outcome: "scan_redo", paragraph: "At least one page shows someone's personal details, so we have deleted the pages and will not work from them. Please send the report again without that page, or with those details covered before you scan it." },
  { code: "handwritten", label: "Handwritten", outcome: "cannot_support", paragraph: "The pages are handwritten, and the app reads printed text only. If you can get a printed or typed copy, that should import. Otherwise you can type the lines in." },
  { code: "two_speakers", label: "Unsupported: two speakers side by side", outcome: "cannot_support", paragraph: "The script prints two speakers side by side, and the app cannot separate them. You can type those parts in, or use an edition that prints one speaker after another." },
  { code: "screenplay", label: "Unsupported: screenplay", outcome: "cannot_support", paragraph: "This is laid out as a screenplay. The app reads stage plays. You can convert it to a stage play layout first, or type the lines in." },
  { code: "alphabet", label: "Unsupported alphabet", outcome: "cannot_support", paragraph: "The script is in an alphabet the app does not read. It reads the Latin alphabet only, the one used for English." },
  { code: "not_a_script", label: "Not a script", outcome: "cannot_support", paragraph: "These pages do not look like a play script, so the app has no speakers and lines to find. If the wrong pages were picked, please send the report again with the right ones." },
  { code: "other", label: "Other (or handwritten notes on a printed page)", outcome: "scan_redo", paragraph: "" },
  { code: "files_damaged", label: "Files arrived damaged", outcome: "scan_redo", paragraph: "Some of the files were damaged on their way to us, so we could not open them. This is not your fault, and it does not mean anything is wrong with your scan." },
];

export const HANDWRITTEN_NOTES_PARAGRAPH =
  "The handwritten notes are getting mixed up with the printed words. A clean copy, or a page with the notes rubbed out, should read better.";

export const MAX_MESSAGE = 2500;
export const VERSION_RE = /^[0-9]{1,4}(\.[0-9A-Za-z-]{1,10}){0,3}$/;

export const isReasonCode = (v: unknown): v is ReasonCode => REASONS.some((r) => r.code === v);

/** Reasons with an email of their own (wording 2.2a, 2.2b). Each is used alone, its wording cannot be
 *  edited, and the email says the pages are deleted, so it waits until any server copy is gone. */
export const ALONE = ["personal_details", "files_damaged"] as const;
export type EmailKind = OutcomeState | (typeof ALONE)[number];
export const aloneReason = (codes: readonly string[]): (typeof ALONE)[number] | null =>
  ALONE.find((c) => codes.includes(c)) ?? null;
export const emailKind = (state: OutcomeState, codes: readonly string[]): EmailKind =>
  state === "scan_redo" ? aloneReason(codes) ?? state : state;

/** A reason with its own email stands alone; otherwise the chosen codes, without repeats. */
export function normaliseReasons(codes: ReasonCode[]): ReasonCode[] {
  const alone = aloneReason(codes);
  if (alone) return [alone];
  return REASONS.map((r) => r.code).filter((c) => codes.includes(c));
}

/** Any "cannot support" reason wins: asking for a new scan would not help. */
export function outcomeFor(codes: ReasonCode[]): "scan_redo" | "cannot_support" {
  return REASONS.some((r) => r.outcome === "cannot_support" && codes.includes(r.code)) ? "cannot_support" : "scan_redo";
}

/** The reason paragraphs the message box starts with. */
export function defaultMessage(codes: ReasonCode[]): string {
  const chosen = normaliseReasons(codes);
  const outcome = outcomeFor(chosen);
  return REASONS.filter((r) => chosen.includes(r.code) && r.outcome === outcome && r.paragraph)
    .map((r) => r.paragraph).join("\n\n");
}

const DAY = 86_400_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** 90 days after closing or 180 days after receipt, whichever is sooner. */
export function deleteByAfterClose(receivedAt: string, nowMs: number): number {
  return Math.min(Date.parse(receivedAt) + 180 * DAY, nowMs + 90 * DAY);
}

export function longDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function pagesLine(onOurServer: boolean, deleteByMs: number): string {
  return onOurServer
    ? `We will delete the pages you sent by ${longDate(deleteByMs)}. System snapshots may hold a copy for up to 7 days more. You can ask us to delete them sooner.`
    : "We have deleted the pages you sent.";
}

export const reportLink = (id: number): string => `https://actorslines.app/requests/${id}`;

export type EmailInput = {
  name: string; id: number; title: string;
  /** The editable reason paragraphs (scan_redo, cannot_support). */
  message?: string;
  version?: string;
  onOurServer: boolean;
  deleteByMs: number;
};

export function outcomeSubject(state: EmailKind | "closed_no_fix", id: number, version = ""): string {
  const head = `Your script report, number ${id}: `;
  if (state === "personal_details" || state === "files_damaged") return head + "please send it again";
  if (state === "scan_redo") return head + "the scan needs redoing";
  if (state === "cannot_support") return head + "we cannot support this script";
  if (state === "fixed") return head + `fixed in version ${version}`;
  return head + "closed without a fix";
}

const SEND_AGAIN = "The app does not keep a copy after you send a report";

export function outcomeEmail(state: EmailKind, e: EmailInput): { subject: string; text: string } {
  const end = `Your report is here: ${reportLink(e.id)}\n\nRobert\nActors Lines`;
  const tail = `${pagesLine(e.onOurServer, e.deleteByMs)}\n\n${end}`;
  const paragraph = (code: ReasonCode) => REASONS.find((r) => r.code === code)!.paragraph;
  let text: string;
  if (state === "personal_details") {
    // Never the "we will delete by" line here: the pages are already gone.
    const snapshots = e.onOurServer ? "System snapshots may hold a copy for up to 7 days more.\n\n" : "";
    text = `Hello ${e.name},\n\nThank you for your report about "${e.title}". We looked at the pages, but we cannot work from ` +
      `them as they are.\n\n${paragraph(state)}\n\n${SEND_AGAIN}. Import the script again first, then tap Report this import.` +
      `\n\n${snapshots}${end}`;
  } else if (state === "files_damaged") {
    text = `Hello ${e.name},\n\nThank you for your report about "${e.title}". ${paragraph(state)}\n\n` +
      `Please send the report again. ${SEND_AGAIN}, so import the script again first, then tap Report this import.\n\n` +
      `We have deleted the pages you sent.\n\n${end}`;
  } else if (state === "scan_redo") {
    text = `Hello ${e.name},\n\nThank you for your report about "${e.title}". We looked at the pages. The app cannot read them well ` +
      `because of the scan itself.\n\n${e.message ?? ""}\n\nWhen you have a new scan, import it again. If it still goes wrong, tap ` +
      `Report this import and we will look again.\n\n${tail}`;
  } else if (state === "cannot_support") {
    text = `Hello ${e.name},\n\nThank you for your report about "${e.title}". We looked at the pages. I am sorry, but Actors Lines ` +
      `cannot read this kind of script.\n\n${e.message ?? ""}\n\n${tail}`;
  } else {
    text = `Hello ${e.name},\n\nThe problem you reported with "${e.title}" is fixed in Actors Lines version ${e.version}. Thank you ` +
      `for sending the pages. They helped us find it.\n\nTo use the fix:\n1. Update Actors Lines to version ${e.version} or later.\n` +
      "2. Import the script again. The fix does not change a script you have already imported.\n" +
      "3. Check the result before you save, as always.\n\n" +
      `If it still goes wrong, tap Report this import and mention report ${e.id}.\n\n${tail}`;
  }
  return { subject: outcomeSubject(state, e.id, e.version), text };
}

/** A sentence only that outcome's email contains, to find it again in the thread for a resend. */
export const OUTCOME_MARKER: Record<EmailKind | "closed_no_fix", string> = {
  personal_details: "but we cannot work from them as they are.",
  files_damaged: "Some of the files were damaged on their way to us",
  scan_redo: "The app cannot read them well because of the scan itself.",
  cannot_support: "Actors Lines cannot read this kind of script.",
  fixed: "is fixed in Actors Lines version",
  closed_no_fix: "for as long as we allow ourselves to keep them",
};
