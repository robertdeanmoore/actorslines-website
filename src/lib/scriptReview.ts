// Pure helpers for the script-report screens (WIP #255 P8.3): status wording, queue tabs, flag and
// problem labels, and the review page's single-key shortcuts. No React, no DOM, no network.

export type ScriptState =
  | "uploading" | "received" | "looking" | "scan_redo" | "fixed" | "cannot_support" | "withdrawn" | "closed_no_fix";

export type ScriptReportRow = {
  request_id: number;
  state: ScriptState;
  page_count: number;
  flag_count: number;
  handoff_at: string | null;
  nas_received_at: string | null;
  /** Set only once the outcome is 'fixed'. */
  released_version: string | null;
  reject_reasons: string[];
  purge_requested_at?: string | null;
  /** Set only by the NAS confirm. */
  purged_at?: string | null;
  /** Held values: clients cannot read these columns; admin screens get them from script-admin "held". */
  pending_outcome?: string | null;
  fixed_in_version?: string | null;
  nas_refusal?: string | null;
  email_received: string;
  email_outcome: string;
  received_at: string;
  delete_by: string;
  edition: string | null;
};

/** Clients must name their columns: `select *` is refused (migration 0056). */
export const MEMBER_COLUMNS = "request_id, state, released_version, edition";
export const ADMIN_COLUMNS = `${MEMBER_COLUMNS}, reject_reasons, page_count, flag_count, received_at, handoff_at, ` +
  "nas_received_at, email_received, email_outcome, delete_by, purge_requested_at, purged_at";
export type HeldRow = {
  request_id: number; pending_outcome: string | null; fixed_in_version: string | null; nas_refusal: string | null;
};

/** Why the NAS sent a report back (wording file 9.1). */
export const NAS_REFUSAL_LINES: Record<string, string> = {
  hash: "A file is not the same as the one the website checked.",
  type: "A page is not the kind of picture we accept.",
  size: "A file is too large, or did not arrive whole.",
  image: "A picture is damaged and will not open.",
  schema: "The phone's reading results are not in the form we expect.",
  dimensions: "A picture's size does not match the phone's reading results.",
  files: "A file is missing, or there is one too many.",
};

export type Tone = "neutral" | "info" | "ok" | "warn" | "danger" | "lilac";

/** Status and the line under it (wording file section 1.8). */
export function memberStatus(state: ScriptState, version: string | null): { label: string; line: string; tone: Tone } {
  const v = version ?? "";
  switch (state) {
    case "uploading":
      return { label: "Not finished sending", line: "The app has not finished sending this report. Open the app while you are online to finish.", tone: "warn" };
    case "received":
      return { label: "Received", line: "We have your report. It is waiting for a first look.", tone: "neutral" };
    case "looking":
      return { label: "Being looked at", line: "Your pages are on our own server, waiting for a closer look or being worked on.", tone: "info" };
    case "scan_redo":
      return { label: "Scan needs redoing", line: "We need you to send this again. See the message below for what to do.", tone: "warn" };
    case "fixed":
      return { label: `Fixed in version ${v}`, line: `Update the app to version ${v} or later, then import the script again.`, tone: "ok" };
    case "cannot_support":
      return { label: "Cannot support", line: "Actors Lines cannot read this kind of script. See the message below.", tone: "danger" };
    case "withdrawn":
      return { label: "Withdrawn", line: "You withdrew this report. We are deleting the pages and your description, or have already done so.", tone: "neutral" };
    case "closed_no_fix":
      return { label: "Closed without a fix", line: "We reached the end of the time we keep pages and have deleted them.", tone: "neutral" };
  }
}

const OPEN_STATES: ScriptState[] = ["uploading", "received", "looking"];
export const isOpen = (state: ScriptState): boolean => OPEN_STATES.includes(state);

export type QueueTab = "look" | "waiting" | "nas" | "closed";
export const QUEUE_TABS: { key: QueueTab; label: string }[] = [
  { key: "look", label: "To look at" },
  { key: "waiting", label: "Waiting for our server" },
  { key: "nas", label: "On our server" },
  { key: "closed", label: "Closed" },
];

export function queueTab(r: Pick<ScriptReportRow, "state" | "handoff_at" | "nas_received_at">): QueueTab {
  if (!isOpen(r.state)) return "closed";
  if (r.nas_received_at) return "nas";
  return r.handoff_at ? "waiting" : "look";
}

export const CHECK_LABELS: Record<string, string> = {
  dark_area: "Dark area",
  black_edges: "Black edge",
  skew: "At an angle",
  spread: "Two pages side by side",
  low_resolution: "Small picture",
  blank: "Blank",
  blur: "Blurred",
};

export const PROBLEM_LABELS: Record<string, string> = {
  speaker_names: "Speaker names",
  split_or_joined: "Lines split or joined",
  directions_as_speech: "Directions read as speech",
  words_wrong: "Words missing or wrong",
  wrong_order: "Wrong order",
  other: "Something else",
};

export type PageChecks = Record<string, unknown>;

export function pageFlags(checks: PageChecks): string[] {
  return Object.keys(CHECK_LABELS).filter((k) => (checks[k] as { flag?: boolean } | undefined)?.flag === true)
    .map((k) => CHECK_LABELS[k]);
}

export function pageProblems(checks: PageChecks): string[] {
  const p = checks.problems;
  return Array.isArray(p) ? p.map((x) => PROBLEM_LABELS[x as string]).filter(Boolean) : [];
}

/** The problem types ticked anywhere in a report, once each. */
export function reportProblems(pages: { page_checks: PageChecks }[]): string[] {
  return [...new Set(pages.flatMap((p) => pageProblems(p.page_checks)))];
}

export type KeyAction = "next-page" | "prev-page" | "zoom" | "fit" | "reject" | "approve" | "next-report" | "prev-report" | "help";

export type KeyContext = {
  /** Focus is in a text box, select or other control that takes typing. */
  inField: boolean;
  dialogOpen: boolean;
  /** The "single-key shortcuts" switch. "?" still works when off, so it can be turned on again. */
  enabled: boolean;
  zoomed: boolean;
  modifier: boolean;
};

export function keyAction(key: string, c: KeyContext): KeyAction | null {
  if (c.inField || c.dialogOpen || c.modifier) return null;
  if (key === "?") return "help";
  if (!c.enabled) return null;
  // Arrows pan a zoomed page instead of turning it.
  if (key === "j" || (key === "ArrowRight" && !c.zoomed)) return "next-page";
  if (key === "k" || (key === "ArrowLeft" && !c.zoomed)) return "prev-page";
  const map: Record<string, KeyAction> = { z: "zoom", "0": "fit", r: "reject", a: "approve", n: "next-report", p: "prev-report" };
  return map[key] ?? null;
}

export const ZOOM_STEPS = [1, 1.5, 2.5, 4];
export const nextZoom = (z: number): number => ZOOM_STEPS[(ZOOM_STEPS.indexOf(z) + 1) % ZOOM_STEPS.length];

/** The notice after an action that can send email. "Emailed" only when it was. */
export function outcomeNotice(r: Record<string, unknown>): string {
  if (r.purge) return "Our server has been asked to delete the pages. The email goes once it has.";
  if (r.email === "sent") return "Done. The member has been emailed.";
  if (r.email === "held") return "Saved. Nothing is sent until the pages are deleted.";
  if (r.email === "failed") return "Saved, but the email did not send.";
  return "Saved. No email has been sent.";
}

/** True when the message was edited for a different set of reasons. */
export function messageIsStale(editedFor: readonly string[] | null, reasons: readonly string[]): boolean {
  return editedFor !== null && editedFor.join() !== reasons.join();
}

/** Said where the pages were, once the website has no copy. */
export function pagesGoneNote(
  r: Pick<ScriptReportRow, "nas_received_at" | "purge_requested_at" | "purged_at" | "delete_by">,
): string {
  if (!r.nas_received_at || r.purged_at) return "Pages deleted.";
  if (r.purge_requested_at) return "The website copy is deleted. Waiting for our server to delete its copy.";
  return "The website copy is deleted. The pages may still be on our own server.";
}

type EmailState = Pick<ScriptReportRow, "state" | "email_outcome">;
export const canResend = (r: EmailState): boolean => r.state !== "withdrawn" && r.email_outcome === "failed";

/** Waiting on Robert: an email not sent, or a fix not yet announced. */
export function needsYou(r: EmailState & Pick<ScriptReportRow, "purge_requested_at" | "pending_outcome">): boolean {
  if (r.state === "withdrawn") return false;
  if (r.pending_outcome === "fixed" || r.email_outcome === "failed") return true;
  return r.email_outcome === "held" && !r.purge_requested_at && !isOpen(r.state);
}

type Result = { data: unknown; error: unknown };
type Table = { select(columns: string): PromiseLike<Result> & { order(column: string): PromiseLike<Result> } };

/** The script queue's three reads. Fails quietly (for example before the migrations are applied). */
export async function loadScriptQueue(
  client: { from(table: string): unknown },
  held: () => Promise<{ data: { held: HeldRow[] } | null; error: string | null }>,
): Promise<{ rows: (ScriptReportRow & { title: string; problems: string[] })[]; failed: boolean }> {
  const table = (name: string) => client.from(name) as Table;
  try {
    const [reports, pages, kept] = await Promise.all([
      table("script_reports").select(`${ADMIN_COLUMNS}, enhancement_requests(title)`).order("request_id"),
      table("script_report_pages").select("request_id, page_checks"),
      held(),
    ]);
    if (reports.error || pages.error || kept.error) return { rows: [], failed: true };
    const byReport = new Map<number, { page_checks: PageChecks }[]>();
    for (const p of (pages.data ?? []) as { request_id: number; page_checks: PageChecks }[]) {
      byReport.set(p.request_id, [...(byReport.get(p.request_id) ?? []), p]);
    }
    const heldById = new Map((kept.data?.held ?? []).map((h) => [h.request_id, h]));
    const found = (reports.data ?? []) as (ScriptReportRow & { enhancement_requests?: { title: string } })[];
    return {
      failed: false,
      rows: found.map((r) => ({
        ...r, ...heldById.get(r.request_id), title: r.enhancement_requests?.title ?? "",
        problems: reportProblems(byReport.get(r.request_id) ?? []),
      })),
    };
  } catch {
    return { rows: [], failed: true };
  }
}

/** Which admin screen a request gets. No row and no error: hidden from this session (migration 0056), or gone. */
export function adminRoute(r: { data: unknown; error: unknown }): "failed" | "hidden" | "script" | "ordinary" {
  if (r.error) return "failed";
  if (!r.data) return "hidden";
  return (r.data as { kind?: string | null }).kind === "script" ? "script" : "ordinary";
}

export type GateState = "failed" | "ok" | "code" | "enrol";
export function gateState(
  r: { data: { currentLevel: string | null; nextLevel: string | null } | null; error: unknown },
): GateState {
  if (r.error || !r.data) return "failed";
  if (r.data.currentLevel === "aal2") return "ok";
  return r.data.nextLevel === "aal2" ? "code" : "enrol";
}

export const noticeTone = (r: Record<string, unknown>): "error" | "success" => (r.email === "failed" ? "error" : "success");

/** Where the admin queue's last view is kept, so "← Queue" returns to it. */
export const QUEUE_MEMORY_KEY = "al-admin-queue";

/** The queue address for a remembered query string. Only known values are used; none means a direct link. */
export function queueAddress(stored: string | null): string {
  if (stored === "") return "/admin";
  const p = new URLSearchParams(stored ?? "");
  const kind = ["support", "enhancement", "script"].find((k) => k === p.get("kind")) ?? "script";
  const tab = [...QUEUE_TABS.map((t) => t.key), "needs"].find((t) => t === p.get("tab"));
  return `/admin?kind=${kind}${tab ? `&tab=${tab}` : ""}`;
}
