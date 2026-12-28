// Supabase side of `ScriptStore`. Service-role client only; callers check ownership first (script_intake.ts).

import type { OwnReport, ScriptStore, StoredFile, StoredReport } from "./script_intake.ts";
import { WITHDRAWN_DESCRIPTION } from "./script_policy.ts";

const BUCKET = "script-reports";

// deno-lint-ignore no-explicit-any
export function supabaseScriptStore(admin: any, supabaseUrl: string, serviceKey: string): ScriptStore {
  const must = <T>(r: { data: T; error: { code?: string } | null }): T => {
    if (r.error) throw new Error(`db ${r.error.code ?? "unknown"}`);
    return r.data;
  };
  const toReport = (row: Record<string, unknown> | null): StoredReport | null => {
    if (!row) return null;
    const req = row.enhancement_requests as { title: string } | null;
    return { ...(row as unknown as StoredReport), title: req?.title ?? "" };
  };
  const reportQuery = () => admin.from("script_reports")
    .select("request_id, author_id, state, page_count, email_received, enhancement_requests(title)");

  return {
    async listOwn(userId) {
      // Service role: the author filter here is what keeps other members' reports out.
      const rows = must(await admin.from("script_reports")
        .select("request_id, client_report_id, received_at, state, released_version, enhancement_requests(title)")
        .eq("author_id", userId).order("received_at", { ascending: false }).limit(100)) as
        (Record<string, unknown> & { enhancement_requests: { title: string } | null })[];
      return rows.map(({ enhancement_requests: r, ...row }) => ({ ...row, title: r?.title ?? "" })) as OwnReport[];
    },
    async intakeOpen() {
      const row = must(await admin.from("script_report_settings").select("intake_open").maybeSingle()) as { intake_open: boolean } | null;
      return row?.intake_open === true;
    },
    async waitingLoad(userId) {
      const rows = must(await admin.rpc("script_load", { p_author: userId })) as { total_bytes: number; user_bytes: number }[];
      // No row would mean the function changed; refuse rather than count zero.
      if (!rows?.[0]) throw new Error("db no_load_row");
      return { totalBytes: Number(rows[0].total_bytes), userBytes: Number(rows[0].user_bytes) };
    },
    async rateLimit(bucket, max, window) {
      const { data, error } = await admin.rpc("rate_limit_hit", { p_bucket: bucket, p_max: max, p_window: window });
      return !error && data === true;
    },
    async findByClientId(userId, clientReportId) {
      return toReport(must(await reportQuery().eq("author_id", userId).eq("client_report_id", clientReportId).maybeSingle()));
    },
    async findReport(requestId) {
      return toReport(must(await reportQuery().eq("request_id", requestId).maybeSingle()));
    },
    async create(userId, report, summary, pathFor) {
      const { data: request, error } = await admin.from("enhancement_requests").insert({
        author_id: userId, kind: "script", title: report.title, goal: report.description,
        where_in_app: "Android app", how_it_works: "Sent from the in-app report form (no further steps given).",
        source: "app", app_version: report.appVersion, device_model: report.deviceModel,
        android_sdk: report.androidSdk, attachments_complete: false,
      }).select("id").single();
      if (error || !request) return null;
      const id = request.id as number;
      // No multi-table transaction over PostgREST: undo by deleting the request, which cascades.
      const undo = async () => { await admin.from("enhancement_requests").delete().eq("id", id); };
      const head = await admin.from("script_reports").insert({
        request_id: id, author_id: userId, client_report_id: report.clientReportId, contract_version: 1,
        edition: report.edition, consent_version: report.consentVersion, consent_use: true, consent_share: true,
        consent_at: report.consentAt, page_count: report.pages.length, flag_count: summary.flagCount,
        worst_page: summary.worstPage,
      });
      if (head.error) {
        await undo();
        return head.error.code === "23505" ? "duplicate" : head.error.code === "SR001" ? "limit" : null;
      }
      const pages = await admin.from("script_report_pages").insert(report.pages.map((p) => ({
        request_id: id, page_no: p.pageNo, printed_page: p.printedPage, page_checks: p.checks,
      })));
      const files = await admin.from("script_report_files").insert(report.files.map((f) => ({
        request_id: id, role: f.role, page_no: f.pageNo, mime: f.mime, declared_size: f.size,
        storage_path: pathFor(id, f.role),
      })));
      if (pages.error || files.error) { await undo(); return null; }
      return id;
    },
    async files(requestId) {
      return must(await admin.from("script_report_files")
        .select("id, role, page_no, mime, declared_size, storage_path, status")
        .eq("request_id", requestId).order("id")) as StoredFile[];
    },
    async pageNumbers(requestId) {
      const rows = must(await admin.from("script_report_pages").select("page_no").eq("request_id", requestId)
        .order("page_no")) as { page_no: number }[];
      return rows.map((r) => r.page_no);
    },
    async signedUpload(path, upsert) {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert });
      return error || !data ? null : { signedUrl: data.signedUrl, token: data.token };
    },
    async objectSizes(requestId) {
      const { data, error } = await admin.storage.from(BUCKET).list(`script/${requestId}`, { limit: 100 });
      if (error) throw new Error("storage list");
      return new Map((data as { name: string; metadata: { size?: number } | null }[])
        .map((o) => [`script/${requestId}/${o.name}`, Number(o.metadata?.size ?? 0)]));
    },
    async download(path, max) {
      const resp = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/${BUCKET}/${path}`, {
        headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, Range: `bytes=0-${max}` },
      });
      if (!resp.ok) {
        await resp.body?.cancel().catch(() => {});
        return resp.status === 416 ? new Uint8Array(0) : null;
      }
      return new Uint8Array(await resp.arrayBuffer());
    },
    async removeObject(path) {
      const { error } = await admin.storage.from(BUCKET).remove([path]);
      return !error;
    },
    async markConfirmed(fileId, sha256) {
      must(await admin.from("script_report_files").update({ status: "confirmed", sha256 }).eq("id", fileId));
    },
    async markReceived(requestId) {
      const rows = must(await admin.from("script_reports").update({ state: "received" })
        .eq("request_id", requestId).eq("state", "uploading").select("request_id")) as unknown[];
      if (rows.length === 0) return false;
      must(await admin.from("enhancement_requests").update({ attachments_complete: true }).eq("id", requestId));
      return true;
    },
    async setReceivedEmail(requestId, status) {
      must(await admin.from("script_reports").update({ email_received: status }).eq("request_id", requestId));
    },
    async addSystemMessage(requestId, text) {
      return !(await admin.from("request_messages")
        .insert({ request_id: requestId, author_kind: "system", body: text.slice(0, 4000) })).error;
    },
    async withdraw(requestId) {
      // The description goes first: if anything later fails, a repeat finishes the job.
      const req = await admin.from("enhancement_requests")
        .update({ goal: WITHDRAWN_DESCRIPTION, status: "closed" }).eq("id", requestId);
      if (req.error) return false;
      const pages = await admin.from("script_report_pages").delete().eq("request_id", requestId);
      if (pages.error) return false;
      const rep = await admin.from("script_reports").update({
        state: "withdrawn", handoff_at: null, pending_outcome: null, held_email: null, closed_at: new Date().toISOString(),
      }).eq("request_id", requestId);
      return !rep.error;
    },
    async deleteFiles(requestId) {
      const rows = must(await admin.from("script_report_files").delete().eq("request_id", requestId)
        .select("storage_path")) as { storage_path: string }[];
      if (rows.length === 0) return true;
      // Removed now; the queue entry stays so the daily job removes again. A signed upload link lives for two
      // hours and could otherwise put a file back after it was deleted.
      return !(await admin.storage.from(BUCKET).remove(rows.map((r) => r.storage_path))).error;
    },
  };
}
