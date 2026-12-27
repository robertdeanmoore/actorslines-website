// Website side of the script-report timers (WIP #255 P8.2). Runs in the daily lifecycle job.
//   - Website copies are deleted at day 178 from receipt whatever the state, so the daily run always
//     lands before the 180-day promise.
//   - An upload never completed is cleared after 7 days.
//   - A report already finished (withdrawn, closed, turned down) that still has files is cleared.
//   - Queued storage paths (queued more than 3 hours ago) are removed again; deletion records older than 12 months are dropped.
// Counts only in logs.

export const WEBSITE_DELETE_DAYS = 178;
export const UNFINISHED_DAYS = 7;
export const DELETION_RECORD_DAYS = 365;
const DAY = 86_400_000;
const FINISHED = ["withdrawn", "closed_no_fix", "scan_redo", "cannot_support", "fixed"];

export type SweepRow = { request_id: number; state: string; received_at: string; has_files: boolean };
export type SweepAction = { requestId: number; close: boolean; notify: boolean };

/** What to do with one report today, or null to leave it. */
export function sweepAction(row: SweepRow, nowMs: number): SweepAction | null {
  const age = nowMs - Date.parse(row.received_at);
  if (!Number.isFinite(age)) return null;
  const finished = FINISHED.includes(row.state);
  if (age >= WEBSITE_DELETE_DAYS * DAY && !finished) {
    return { requestId: row.request_id, close: true, notify: row.state !== "uploading" };
  }
  if (row.state === "uploading" && age >= UNFINISHED_DAYS * DAY) return { requestId: row.request_id, close: true, notify: false };
  if (row.has_files && (finished || age >= WEBSITE_DELETE_DAYS * DAY)) {
    return { requestId: row.request_id, close: false, notify: false };
  }
  return null;
}

export interface SweepStore {
  /** Every report that has files, or is not yet finished. */
  candidates(): Promise<SweepRow[]>;
  deleteFiles(requestId: number): Promise<boolean>;
  /** state -> closed_no_fix, hand-off cancelled, request closed. */
  closeNoFix(requestId: number): Promise<boolean>;
  notifyClosed(requestId: number): Promise<boolean>;
  queuedPaths(limit: number): Promise<string[]>;
  removeObjects(paths: string[]): Promise<boolean>;
  ackPaths(paths: string[]): Promise<boolean>;
  purgeDeletionRecords(beforeIso: string): Promise<boolean>;
}

export async function runScriptSweep(store: SweepStore, nowMs: number): Promise<{ closed: number; cleared: number; filesRemoved: number; errors: number }> {
  const out = { closed: 0, cleared: 0, filesRemoved: 0, errors: 0 };
  const step = async (work: () => Promise<boolean>): Promise<boolean> => {
    try {
      if (await work()) return true;
    } catch { /* counted below */ }
    out.errors++;
    return false;
  };

  let rows: SweepRow[] = [];
  await step(async () => { rows = await store.candidates(); return true; });
  for (const row of rows) {
    const action = sweepAction(row, nowMs);
    if (!action) continue;
    // Files first: if this fails the report stays open and is tried again tomorrow.
    if (row.has_files) {
      if (!(await step(() => store.deleteFiles(action.requestId)))) continue;
      out.cleared++;
    }
    if (!action.close) continue;
    if (!(await step(() => store.closeNoFix(action.requestId)))) continue;
    out.closed++;
    if (action.notify) await step(() => store.notifyClosed(action.requestId));
  }

  await step(async () => {
    for (let pass = 0; pass < 20; pass++) {
      const paths = await store.queuedPaths(100);
      if (paths.length === 0) return true;
      if (!(await store.removeObjects(paths)) || !(await store.ackPaths(paths))) return false;
      out.filesRemoved += paths.length;
    }
    return true;
  });
  await step(() => store.purgeDeletionRecords(new Date(nowMs - DELETION_RECORD_DAYS * DAY).toISOString()));
  return out;
}

export function closedNoFixEmail(name: string, id: number, title: string): { subject: string; text: string } {
  return {
    subject: `Your script report, number ${id}: closed without a fix`,
    text: `Hello ${name},\n\nWe have had your pages from "${title}" for as long as we allow ourselves to keep them, so we have ` +
      "deleted them. I am sorry that we did not get you a fix in that time.\n\nIf the script still does not import in the latest " +
      "version of the app, please report it again.\n\nRobert\nActors Lines",
  };
}
