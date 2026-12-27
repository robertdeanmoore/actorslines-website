// Supabase side of `SweepStore` (service role). Rules live in script_sweep.ts.

import { closedNoFixEmail, type SweepRow, type SweepStore } from "./script_sweep.ts";

const BUCKET = "script-reports";
const PAGE = 1000;

// deno-lint-ignore no-explicit-any
export function supabaseSweepStore(admin: any, sendEmail: (to: string, subject: string, text: string) => Promise<boolean>): SweepStore {
  const must = <T>(r: { data: T; error: { code?: string } | null }): T => {
    if (r.error) throw new Error(`db ${r.error.code ?? "unknown"}`);
    return r.data;
  };
  const all = async <T>(query: () => { range(from: number, to: number): PromiseLike<{ data: T[] | null; error: { code?: string } | null }> }) => {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const got = must(await query().range(from, from + PAGE - 1)) ?? [];
      rows.push(...got);
      if (got.length < PAGE) return rows;
    }
  };
  return {
    async candidates(): Promise<SweepRow[]> {
      const reports = await all<{ request_id: number; state: string; received_at: string }>(() =>
        admin.from("script_reports").select("request_id, state, received_at").order("request_id"));
      const files = await all<{ request_id: number }>(() => admin.from("script_report_files").select("request_id").order("id"));
      const withFiles = new Set(files.map((f) => f.request_id));
      return reports.map((r) => ({ ...r, has_files: withFiles.has(r.request_id) }));
    },
    async deleteFiles(requestId) {
      // The delete trigger queues each path; the queue drain below removes the objects in the same run.
      const { data, error } = await admin.from("script_report_files").delete().eq("request_id", requestId).select("storage_path");
      if (error) return false;
      const paths = (data as { storage_path: string }[]).map((r) => r.storage_path);
      return paths.length === 0 || !(await admin.storage.from(BUCKET).remove(paths)).error;
    },
    async closeNoFix(requestId) {
      const rep = await admin.from("script_reports").update({
        state: "closed_no_fix", handoff_at: null, pending_outcome: null, closed_at: new Date().toISOString(),
      }).eq("request_id", requestId);
      if (rep.error) return false;
      return !(await admin.from("enhancement_requests").update({ status: "closed" }).eq("id", requestId)).error;
    },
    async notifyClosed(requestId) {
      const req = must(await admin.from("enhancement_requests").select("title, author_id").eq("id", requestId).maybeSingle()) as
        { title: string; author_id: string } | null;
      if (!req) return false;
      const email = (await admin.auth.admin.getUserById(req.author_id)).data?.user?.email;
      if (!email) return false;
      const profile = must(await admin.from("profiles").select("display_name").eq("id", req.author_id).maybeSingle()) as
        { display_name?: string } | null;
      const m = closedNoFixEmail(profile?.display_name || "there", requestId, req.title);
      await admin.from("request_messages").insert({ request_id: requestId, author_kind: "system", body: m.text });
      const sent = await sendEmail(email, m.subject, m.text).catch(() => false);
      await admin.from("script_reports").update({ email_outcome: sent ? "sent" : "failed" }).eq("request_id", requestId);
      return sent;
    },
    async currentState(requestId) {
      const row = must(await admin.from("script_reports").select("state").eq("request_id", requestId).maybeSingle()) as
        { state: string } | null;
      return row?.state ?? null;
    },
    async removeUploads(requestId) {
      const rows = must(await admin.from("script_report_files").select("storage_path").eq("request_id", requestId)) as
        { storage_path: string }[];
      return rows.length === 0 || !(await admin.storage.from(BUCKET).remove(rows.map((r) => r.storage_path))).error;
    },
    async queuedPaths(limit) {
      const rows = must(await admin.from("script_file_deletions").select("storage_path, queued_at").order("queued_at")
        .limit(limit)) as { storage_path: string; queued_at: string }[];
      return rows.map((r) => ({ path: r.storage_path, queuedAt: r.queued_at }));
    },
    async removeObjects(paths) {
      return !(await admin.storage.from(BUCKET).remove(paths)).error;
    },
    async ackPaths(paths) {
      return !(await admin.from("script_file_deletions").delete().in("storage_path", paths)).error;
    },
    async purgeDeletionRecords(beforeIso) {
      return !(await admin.from("script_report_deletions").delete().lt("deleted_at", beforeIso)).error;
    },
  };
}
