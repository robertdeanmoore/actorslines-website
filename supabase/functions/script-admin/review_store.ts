// Supabase side of `ReviewStore`. Service-role client only; runReview has checked the caller first.

import type { Guard, Held, ReviewFile, ReviewReport, ReviewStore } from "./review.ts";

const BUCKET = "script-reports";
const COLUMNS = "request_id, author_id, state, received_at, handoff_at, nas_received_at, pending_outcome, " +
  "fixed_in_version, email_outcome, reject_reasons, purge_requested_at, purged_at, held_email";

// deno-lint-ignore no-explicit-any
export function supabaseReviewStore(admin: any): ReviewStore {
  const must = <T>(r: { data: T; error: { code?: string } | null }): T => {
    if (r.error) throw new Error(`db ${r.error.code ?? "unknown"}`);
    return r.data;
  };
  const files = async (requestId: number) => must(await admin.from("script_report_files")
    .select("page_no, role, storage_path").eq("request_id", requestId).order("id")) as ReviewFile[];
  return {
    async find(requestId) {
      const row = must(await admin.from("script_reports").select(`${COLUMNS}, enhancement_requests(title)`)
        .eq("request_id", requestId).maybeSingle()) as (ReviewReport & { enhancement_requests?: { title: string } }) | null;
      return row ? { ...row, title: row.enhancement_requests?.title ?? "" } : null;
    },
    async held() {
      return must(await admin.from("script_reports").select("request_id, pending_outcome, fixed_in_version, nas_refusal")
        .or("pending_outcome.not.is.null,nas_refusal.not.is.null")) as Held[];
    },
    async change(requestId, guard: Guard, patch) {
      let q = admin.from("script_reports").update(patch).eq("request_id", requestId).in("state", guard.states);
      if (guard.handoff === "none") q = q.is("handoff_at", null);
      if (guard.handoff === "set") q = q.not("handoff_at", "is", null);
      if (guard.nas === "set") q = q.not("nas_received_at", "is", null);
      if (guard.pending) q = q.eq("pending_outcome", guard.pending);
      if (guard.purge === "none") q = q.is("purge_requested_at", null);
      if (guard.email === "held") q = q.eq("email_outcome", "held");
      return (must(await q.select("request_id")) as unknown[]).length === 1;
    },
    async closeRequest(requestId) {
      return !(await admin.from("enhancement_requests").update({ status: "closed" }).eq("id", requestId)).error;
    },
    files,
    async signedLinks(paths, seconds) {
      if (paths.length === 0) return new Map();
      const data = must(await admin.storage.from(BUCKET).createSignedUrls(paths, seconds)) as
        { path: string | null; signedUrl: string }[];
      return new Map(data.filter((d) => d.path && d.signedUrl).map((d) => [d.path as string, d.signedUrl]));
    },
    async deleteFiles(requestId) {
      // Confirmed by the storage itself: another job may have dropped the rows and left the objects.
      const folder = `script/${requestId}`;
      const stored = async () => (must(await admin.storage.from(BUCKET).list(folder, { limit: 100 })) as { name: string }[])
        .map((o) => `${folder}/${o.name}`);
      const paths = [...new Set([...(await files(requestId)).map((f) => f.storage_path), ...(await stored())])];
      if (paths.length === 0) return true;
      if ((await admin.storage.from(BUCKET).remove(paths)).error || (await stored()).length > 0) return false;
      // The delete trigger queues each path, so the daily job removes again after upload links expire.
      return !(await admin.from("script_report_files").delete().eq("request_id", requestId)).error;
    },
    async addSystemMessage(requestId, text) {
      return !(await admin.from("request_messages")
        .insert({ request_id: requestId, author_kind: "system", body: text.slice(0, 4000) })).error;
    },
    async systemMessages(requestId) {
      const rows = must(await admin.from("request_messages").select("body").eq("request_id", requestId)
        .eq("author_kind", "system").order("created_at", { ascending: false }).order("id", { ascending: false })) as
        { body: string }[];
      return rows.map((r) => r.body);
    },
    async member(userId) {
      const email = (await admin.auth.admin.getUserById(userId)).data?.user?.email ?? null;
      const { data } = await admin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
      return { email, name: (data as { display_name?: string } | null)?.display_name || "there" };
    },
  };
}
