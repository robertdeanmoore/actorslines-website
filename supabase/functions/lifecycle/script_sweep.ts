// Website side of the script-report timers (WIP #255 P8.2). Runs in the daily lifecycle job.
//   - Website copies are deleted at day 178 from receipt whatever the state, so the daily run always
//     lands before the 180-day promise.
//   - An upload not completed within a day has its stored files removed (the phone can send them again);
//     after 7 days the report is closed and cleared.
//   - A report already finished (withdrawn, closed, turned down) that still has files is cleared.
//   - Queued storage paths are removed on every run, and stay queued until 3 hours old; deletion records older than 12 months are dropped.
// Counts only in logs.

export const WEBSITE_DELETE_DAYS = 178;
export const UNFINISHED_DAYS = 7;
export const STALE_UPLOAD_DAYS = 1;
/** Longer than a signed upload link lives (two hours). */
export const QUEUE_SETTLE_MS = 3 * 3_600_000;
export const DELETION_RECORD_DAYS = 365;
const DAY = 86_400_000;
const FINISHED = ["withdrawn", "closed_no_fix", "scan_redo", "cannot_support", "fixed"];

export type SweepRow = { request_id: number; state: string; received_at: string; has_files: boolean };
export type SweepAction = { requestId: number; close: boolean; notify: boolean; uploadsOnly?: boolean };
export type QueuedPath = { path: string; queuedAt: string };

/** What to do with one report today, or null to leave it. */
export function sweepAction(row: SweepRow, nowMs: number): SweepAction | null {
  const age = nowMs - Date.parse(row.received_at);
  if (!Number.isFinite(age)) return null;
  const finished = FINISHED.includes(row.state);
  if (age >= WEBSITE_DELETE_DAYS * DAY && !finished) {
    return { requestId: row.request_id, close: true, notify: row.state !== "uploading" };
  }
  if (row.state === "uploading" && age >= UNFINISHED_DAYS * DAY) return { requestId: row.request_id, close: true, notify: false };
  if (row.has_files && row.state === "uploading" && age >= STALE_UPLOAD_DAYS * DAY) {
    return { requestId: row.request_id, close: false, notify: false, uploadsOnly: true };
  }
  if (row.has_files && (finished || age >= WEBSITE_DELETE_DAYS * DAY)) {
    return { requestId: row.request_id, close: false, notify: false };
  }
  return null;
}

export interface SweepStore {
  /** Every report that has files, or is not yet finished. */
  candidates(): Promise<SweepRow[]>;
  deleteFiles(requestId: number): Promise<boolean>;
  /** The report's state now, or null if it has gone. */
  currentState(requestId: number): Promise<string | null>;
  /** Removes the stored objects of an unfinished report and keeps its rows. */
  removeUploads(requestId: number): Promise<boolean>;
  /** state -> closed_no_fix, hand-off cancelled, request closed. */
  closeNoFix(requestId: number): Promise<boolean>;
  notifyClosed(requestId: number): Promise<boolean>;
  /** Oldest first. */
  queuedPaths(limit: number): Promise<QueuedPath[]>;
  removeObjects(paths: string[]): Promise<boolean>;
  ackPaths(paths: string[]): Promise<boolean>;
  purgeDeletionRecords(beforeIso: string): Promise<boolean>;
}

export async function runScriptSweep(store: SweepStore, nowMs: number): Promise<{
  closed: number; cleared: number; uploadsCleared: number; emailed: number; filesRemoved: number; errors: number;
}> {
  const out = { closed: 0, cleared: 0, uploadsCleared: 0, emailed: 0, filesRemoved: 0, errors: 0 };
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
    if (action.uploadsOnly) {
      // The list was read at the start of the run: a phone may have finished its upload since.
      await step(async () => {
        if ((await store.currentState(action.requestId)) !== "uploading") return true;
        if (!(await store.removeUploads(action.requestId))) return false;
        out.uploadsCleared++;
        return true;
      });
      continue;
    }
    // Files first: if this fails the report stays open and is tried again tomorrow.
    if (row.has_files) {
      if (!(await step(() => store.deleteFiles(action.requestId)))) continue;
      out.cleared++;
    }
    if (!action.close) continue;
    if (!(await step(() => store.closeNoFix(action.requestId)))) continue;
    out.closed++;
    if (action.notify && await step(() => store.notifyClosed(action.requestId))) out.emailed++;
  }

  // Every queued object goes now, so a deleted account's files last until the next run at most. The entry
  // stays until a signed upload link can no longer put the file back.
  await step(async () => {
    const queued = await store.queuedPaths(1000);
    for (let i = 0; i < queued.length; i += 100) {
      const chunk = queued.slice(i, i + 100);
      if (!(await store.removeObjects(chunk.map((q) => q.path)))) return false;
      out.filesRemoved += chunk.length;
      const settled = chunk.filter((q) => nowMs - Date.parse(q.queuedAt) >= QUEUE_SETTLE_MS).map((q) => q.path);
      if (settled.length && !(await store.ackPaths(settled))) return false;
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
