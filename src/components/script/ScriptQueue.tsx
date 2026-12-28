import { Link, useSearchParams } from "react-router-dom";
import { Badge } from "../ui/Badge";
import { EmptyState, LoadingState } from "../ui/States";
import {
  canResend, memberStatus, needsYou, queueTab, QUEUE_TABS, type QueueTab, type ScriptReportRow,
} from "../../lib/scriptReview";
import { formatShortDate } from "../../lib/adminQueueSort";

export type ScriptQueueRow = ScriptReportRow & { title: string; problems: string[] };

/** The "Script problem" view of the admin queue: its own tabs and columns. */
export default function ScriptQueue({ rows, search, loading }: { rows: ScriptQueueRow[]; search: string; loading: boolean }) {
  const [params, setParams] = useSearchParams();
  const needs = params.get("tab") === "needs";
  const tab = (QUEUE_TABS.find((t) => t.key === params.get("tab"))?.key ?? "look") as QueueTab;
  const waiting = rows.filter(needsYou).length;
  const q = search.trim().toLowerCase().replace(/^#/, "");
  const visible = rows.filter((r) => (needs ? needsYou(r) : queueTab(r) === tab) &&
    (!q || String(r.request_id).includes(q) || r.title.toLowerCase().includes(q) ||
      r.problems.some((p) => p.toLowerCase().includes(q))));

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter script reports">
        {(waiting > 0 || needs) && (
          <button type="button" className={`al-queue-chip${needs ? " al-queue-chip--active" : ""}`} aria-pressed={needs}
            onClick={() => setParams({ kind: "script", tab: "needs" }, { replace: true })}>
            To finish {waiting}
          </button>
        )}
        {QUEUE_TABS.map((t) => (
          <button key={t.key} type="button" className={`al-queue-chip${!needs && tab === t.key ? " al-queue-chip--active" : ""}`}
            aria-pressed={!needs && tab === t.key}
            onClick={() => setParams({ kind: "script", tab: t.key }, { replace: true })}>
            {t.label} {rows.filter((r) => queueTab(r) === t.key).length}
          </button>
        ))}
      </div>
      {loading && <div className="mt-6"><LoadingState label="Loading…" /></div>}
      {!loading && visible.length === 0 && (
        <div className="mt-6">
          <EmptyState title={!needs && tab === "look" && !q ? "No script reports to look at." : "No script reports here."} />
        </div>
      )}
      {visible.length > 0 && (
        <ul className="al-report-queue">
          {visible.map((r) => {
            const status = memberStatus(r.state, r.released_version);
            return (
              <li key={r.request_id}>
                <Link to={`/admin/requests/${r.request_id}`} className="al-report-row">
                  <span className="al-report-row__title">
                    <span className="tabular-nums">#{r.request_id}</span> {r.title}
                  </span>
                  <span className="al-report-row__facts">
                    <span>{r.page_count} {r.page_count === 1 ? "page" : "pages"}, {r.flag_count} flagged</span>
                    {r.problems.length > 0 && <span>{r.problems.join(", ")}</span>}
                    <span>delete by {formatShortDate(r.delete_by)}</span>
                  </span>
                  <span className="al-report-row__badges">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {r.pending_outcome === "fixed" && <Badge tone="lilac">Fixed in {r.fixed_in_version}, not sent yet</Badge>}
                    {queueTab(r) === "closed" && r.email_outcome === "held" && r.state !== "withdrawn" && (
                      <Badge tone="warn">{r.purge_requested_at ? "Waiting for our server to delete the pages" : "Email not sent: pages not deleted yet"}</Badge>
                    )}
                    {r.nas_refusal && queueTab(r) === "look" && <Badge tone="danger">Sent back by our server</Badge>}
                    {canResend(r) && <Badge tone="danger">Email not sent</Badge>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
