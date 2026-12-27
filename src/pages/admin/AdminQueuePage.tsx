import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import type { EnhancementRequest, RequestKind, RequestStatus } from "../../lib/types";
import { KIND_LABELS, STATUS_LABELS } from "../../lib/types";
import {
  filterQueueRequests,
  formatShortDate,
  nextSortState,
  requesterDisplay,
  sortQueueRequests,
  type QueueSortKey,
  type RequesterProfile,
  type SortDirection,
} from "../../lib/adminQueueSort";
import { Container } from "../../components/ui/Layout";
import { Badge, StatusBadge as UiStatusBadge } from "../../components/ui/Badge";
import { LoadingState, EmptyState } from "../../components/ui/States";
import ScriptQueue, { type ScriptQueueRow } from "../../components/script/ScriptQueue";
import {
  ADMIN_COLUMNS, memberStatus, queueTab, reportProblems, type HeldRow, type PageChecks, type ScriptReportRow,
} from "../../lib/scriptReview";
import { invokeScript } from "../../lib/scriptReviewApi";

const FILTERS: (RequestStatus | "all")[] = [
  "all", "submitted", "reported", "published", "ready_for_dev", "planned", "implemented",
  "closed", "rejected",
];

const KIND_FILTERS: (RequestKind | "all")[] = ["all", "support", "enhancement", "script"];

const COLUMNS: { key: QueueSortKey; label: string; width?: string }[] = [
  { key: "id", label: "#", width: "4.5rem" },
  { key: "kind", label: "Type", width: "7.5rem" },
  { key: "title", label: "Subject" },
  { key: "requester", label: "From", width: "10rem" },
  { key: "status", label: "Status", width: "11rem" },
  { key: "created_at", label: "Submitted", width: "7.5rem" },
];

const MOBILE_SORTS: { value: string; label: string }[] = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "id:desc", label: "ID high to low" },
  { value: "id:asc", label: "ID low to high" },
  { value: "title:asc", label: "Subject A–Z" },
  { value: "status:asc", label: "Status A–Z" },
  { value: "requester:asc", label: "Requester A–Z" },
];

function ariaSort(sortKey: QueueSortKey, sortDir: SortDirection, key: QueueSortKey) {
  if (sortKey !== key) return "none" as const;
  return sortDir === "asc" ? ("ascending" as const) : ("descending" as const);
}

function indicator(sortKey: QueueSortKey, sortDir: SortDirection, key: QueueSortKey) {
  if (sortKey !== key) return "⇅";
  return sortDir === "asc" ? "▲" : "▼";
}

function KindBadge({ kind }: { kind?: RequestKind | null }) {
  return (
    <Badge tone={kind === "support" ? "warn" : kind === "script" ? "lilac" : "info"}>{KIND_LABELS[kind ?? "enhancement"]}</Badge>
  );
}

export default function AdminQueuePage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<EnhancementRequest[]>([]);
  const [profiles, setProfiles] = useState<Map<string, RequesterProfile>>(new Map());
  const [filter, setFilter] = useState<RequestStatus | "all">("all");
  // The type filter lives in the address, so Back and "← Queue" return to the same list.
  const [params, setParams] = useSearchParams();
  const kindFilter: RequestKind | "all" = KIND_FILTERS.find((k) => k === params.get("kind")) ?? "all";
  const setKindFilter = (k: RequestKind | "all") => setParams(k === "all" ? {} : { kind: k }, { replace: true });
  const [scripts, setScripts] = useState<ScriptQueueRow[]>([]);
  const [scriptsLoading, setScriptsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<QueueSortKey>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    let q = supabase.from("enhancement_requests").select("*")
      .order("created_at", { ascending: false });
    if (filter !== "all") q = q.eq("status", filter);
    if (kindFilter !== "all") q = q.eq("kind", kindFilter);
    q.then(async ({ data }) => {
      const rows = (data as EnhancementRequest[]) ?? [];
      if (cancelled) return;
      const authorIds = [...new Set(rows.map((r) => r.author_id))];
      let map = new Map<string, RequesterProfile>();
      if (authorIds.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, display_name, email")
          .in("id", authorIds);
        map = new Map(((profs as RequesterProfile[]) ?? []).map((p) => [p.id, p]));
      }
      if (cancelled) return;
      setRequests(rows);
      setProfiles(map);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [filter, kindFilter]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from("script_reports").select(`${ADMIN_COLUMNS}, enhancement_requests(title)`).order("request_id"),
      supabase.from("script_report_pages").select("request_id, page_checks"),
      invokeScript<{ held: HeldRow[] }>("script-admin", { action: "held" }),
    ]).then(([reports, pages, held]) => {
      if (cancelled) return;
      const byReport = new Map<number, { page_checks: PageChecks }[]>();
      for (const p of (pages.data ?? []) as { request_id: number; page_checks: PageChecks }[]) {
        byReport.set(p.request_id, [...(byReport.get(p.request_id) ?? []), p]);
      }
      const heldById = new Map((held.data?.held ?? []).map((h) => [h.request_id, h]));
      const rows = (reports.data ?? []) as unknown as (ScriptReportRow & { enhancement_requests?: { title: string } })[];
      setScripts(rows.map((r) => ({
        ...r, ...heldById.get(r.request_id), title: r.enhancement_requests?.title ?? "", problems: reportProblems(byReport.get(r.request_id) ?? []),
      })));
      setScriptsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toLookAt = scripts.filter((r) => queueTab(r) === "look").length;
  const statusBadge = (r: EnhancementRequest) => {
    const s = r.kind === "script" ? scripts.find((x) => x.request_id === r.id) : null;
    if (!s) return <UiStatusBadge status={r.status} />;
    const status = memberStatus(s.state, s.released_version);
    return <Badge tone={status.tone}>{status.label}</Badge>;
  };

  const visible = sortQueueRequests(
    filterQueueRequests(requests, profiles, search),
    profiles,
    sortKey,
    sortDir,
  );

  const onSort = (key: QueueSortKey) => {
    const next = nextSortState(sortKey, sortDir, key);
    setSortKey(next.key);
    setSortDir(next.dir);
  };

  const countLabel = visible.length === 1 ? "1 request" : `${visible.length} requests`;

  return (
    <Container size="page" className="al-members">
      <section>
        <h1 className="al-page-title">Admin — request queue</h1>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by request type">
            {KIND_FILTERS.map((k) => (
              <button key={k} type="button" className={`al-queue-seg${kindFilter === k ? " al-queue-seg--active" : ""}`}
                aria-pressed={kindFilter === k} onClick={() => setKindFilter(k)}>
                {k === "all" ? "All" : KIND_LABELS[k]}{k === "script" && toLookAt > 0 ? ` (${toLookAt})` : ""}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input type="search" className="al-control al-queue-search" aria-label="Search requests"
              placeholder="Search #ID, title, requester…" value={search}
              onChange={(e) => setSearch(e.target.value)} />
            {kindFilter !== "script" && <span className="text-sm tabular-nums text-fg-muted">{countLabel}</span>}
          </div>
        </div>

        {kindFilter === "script" ? <ScriptQueue rows={scripts} search={search} loading={scriptsLoading} /> : <>
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f} type="button" className={`al-queue-chip${filter === f ? " al-queue-chip--active" : ""}`}
              aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : STATUS_LABELS[f]}
            </button>
          ))}
        </div>

        {loading && <div className="mt-6"><LoadingState label="Loading…" /></div>}
        {!loading && visible.length === 0 && (
          <div className="mt-6"><EmptyState title="No requests in this state." /></div>
        )}

        {!loading && visible.length > 0 && (
          <>
            <div className="hidden md:block mt-5">
              <table className="al-table al-queue-table">
                <thead>
                  <tr>
                    {COLUMNS.map((col) => (
                      <th key={col.key} style={col.width ? { width: col.width } : undefined}
                        aria-sort={ariaSort(sortKey, sortDir, col.key)}>
                        <button type="button" className="al-sort-btn" onClick={() => onSort(col.key)}>
                          {col.label}
                          <span className="al-sort-btn__indicator" aria-hidden="true">
                            {indicator(sortKey, sortDir, col.key)}
                          </span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} className="al-queue-row" onClick={() => navigate(`/admin/requests/${r.id}`)}>
                      <td className="tabular-nums">#{r.id}</td>
                      <td><KindBadge kind={r.kind} /></td>
                      <td>
                        <div className="al-queue-subject-cell">
                          <Link className="al-queue-subject" to={`/admin/requests/${r.id}`}
                            onClick={(e) => e.stopPropagation()}>
                            {r.title}
                          </Link>
                          {r.source === "app" && <span className="al-queue-micro">App</span>}
                          {r.inlet_acked_at && <span className="al-queue-micro">Inlet</span>}
                        </div>
                      </td>
                      <td className="al-queue-from">{requesterDisplay(profiles.get(r.author_id))}</td>
                      <td>{statusBadge(r)}</td>
                      <td className="tabular-nums">{formatShortDate(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden mt-4">
              <select aria-label="Sort requests" className="al-control al-queue-mobile-sort"
                value={`${sortKey}:${sortDir}`}
                onChange={(e) => {
                  const [k, d] = e.target.value.split(":");
                  setSortKey(k as QueueSortKey);
                  setSortDir(d as SortDirection);
                }}>
                {MOBILE_SORTS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <ul className="al-queue-mobile-list">
                {visible.map((r) => (
                  <li key={r.id}>
                    <Link to={`/admin/requests/${r.id}`} className="al-queue-mobile-row">
                      <span className="al-queue-mobile-line1">
                        <span className="al-queue-mobile-id">#{r.id}</span>
                        <span className="al-queue-mobile-subject">{r.title}</span>
                      </span>
                      <span className="al-queue-mobile-line2">
                        <KindBadge kind={r.kind} />
                        {statusBadge(r)}
                        <span className="al-queue-mobile-from">{requesterDisplay(profiles.get(r.author_id))}</span>
                        <span className="al-queue-mobile-date">{formatShortDate(r.created_at)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
        </>}
      </section>
    </Container>
  );
}
