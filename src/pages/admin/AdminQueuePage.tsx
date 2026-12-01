import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import type { EnhancementRequest, RequestKind, RequestStatus } from "../../lib/types";
import { KIND_LABELS, STATUS_LABELS } from "../../lib/types";
import StatusBadge from "../../components/StatusBadge";
import { isNightTheme } from "../../lib/theme";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import { Badge, StatusBadge as UiStatusBadge } from "../../components/ui/Badge";
import { LoadingState, EmptyState } from "../../components/ui/States";

const FILTERS: (RequestStatus | "all")[] = [
  "all", "submitted", "reported", "published", "ready_for_dev", "planned", "implemented",
  "closed", "rejected",
];

const KIND_FILTERS: (RequestKind | "all")[] = ["all", "support", "enhancement"];

export default function AdminQueuePage() {
  const [requests, setRequests] = useState<EnhancementRequest[]>([]);
  const [filter, setFilter] = useState<RequestStatus | "all">("all");
  const [kindFilter, setKindFilter] = useState<RequestKind | "all">("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let q = supabase.from("enhancement_requests").select("*")
      .order("created_at", { ascending: false });
    if (filter !== "all") q = q.eq("status", filter);
    if (kindFilter !== "all") q = q.eq("kind", kindFilter);
    q.then(({ data }) => {
      setRequests((data as EnhancementRequest[]) ?? []);
      setLoading(false);
    });
  }, [filter, kindFilter]);

  if (isNightTheme()) {
    // Night look: same filter state, query effect, handlers and link targets as the legacy block below.
    return (
      <Container size="page" className="al-members">
        <section>
          <h1 className="al-page-title">Admin — request queue</h1>
          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by request type">
            {KIND_FILTERS.map((k) => (
              <button key={k} type="button" className={`al-queue-seg${kindFilter === k ? " al-queue-seg--active" : ""}`}
                aria-pressed={kindFilter === k} onClick={() => setKindFilter(k)}>
                {k === "all" ? "All" : KIND_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button key={f} type="button" className={`al-queue-chip${filter === f ? " al-queue-chip--active" : ""}`}
                aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : STATUS_LABELS[f]}
              </button>
            ))}
          </div>
          <div className="mt-6">
            {loading && <LoadingState label="Loading…" />}
            {!loading && requests.length === 0 && (
              <EmptyState title="No requests in this state." />
            )}
            {requests.length > 0 && (
              <ul className="al-card-list">
                {requests.map((r) => (
                  <Card key={r.id} as="li" to={`/admin/requests/${r.id}`} title={r.title}>
                    <div className="mt-2 flex items-center gap-3">
                      <UiStatusBadge status={r.status} />
                      <Badge tone={r.kind === "support" ? "warn" : "info"}>{KIND_LABELS[r.kind ?? "enhancement"]}</Badge>
                      <span className="text-sm">
                        {new Date(r.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </Card>
                ))}
              </ul>
            )}
          </div>
        </section>

      </Container>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-10">
      <section>
        <h1 className="text-2xl font-bold text-brand">Admin — request queue</h1>
        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by request type">
          {KIND_FILTERS.map((k) => (
            <button key={k} type="button"
              onClick={() => setKindFilter(k)} aria-pressed={kindFilter === k}
              className={`rounded-full px-3 text-xs font-semibold ${
                kindFilter === k ? "bg-brand text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
              style={{ minHeight: "2.375rem", paddingInline: "1rem" }}>
              {k === "all" ? "All" : KIND_LABELS[k]}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f} type="button"
              onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                filter === f ? "bg-brand text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
              style={{ minHeight: "2.375rem" }}>
              {f === "all" ? "All" : STATUS_LABELS[f]}
            </button>
          ))}
        </div>
        <div className="mt-6 space-y-2">
          {loading && <p className="text-sm text-gray-500">Loading…</p>}
          {!loading && requests.length === 0 && (
            <p className="text-sm text-gray-500">No requests in this state.</p>
          )}
          {requests.map((r) => (
            <Link key={r.id} to={`/admin/requests/${r.id}`}
              className="flex items-center gap-3 bg-white rounded-lg shadow-sm px-4 py-3 hover:shadow-md transition-shadow">
              <span className="text-xs text-gray-400 w-10">#{r.id}</span>
              <span className="flex-1 text-sm font-medium text-gray-900">{r.title}</span>
              <span className="text-xs text-gray-400">
                {new Date(r.created_at).toLocaleDateString()}
              </span>
              <StatusBadge status={r.status} />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
