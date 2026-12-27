import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { invokeScript } from "../../lib/scriptReviewApi";
import type { EnhancementRequest, RequestMessage } from "../../lib/types";
import {
  isOpen, keyAction, memberStatus, nextZoom, pageFlags, pageProblems, queueTab, type PageChecks, type ScriptReportRow,
} from "../../lib/scriptReview";
import {
  deleteByAfterClose, outcomeEmail, VERSION_RE, type ReasonCode,
} from "../../../supabase/functions/script-admin/review_rules.ts";
import { formatShortDate } from "../../lib/adminQueueSort";
import PageViewer, { type PageLink } from "../../components/script/PageViewer";
import OutcomeDialog from "../../components/script/OutcomeDialog";
import { Container } from "../../components/ui/Layout";
import { Badge } from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import Callout from "../../components/ui/Callout";
import Card from "../../components/ui/Card";
import Modal, { ConfirmDialog } from "../../components/ui/Modal";
import { Checkbox, Field, Input } from "../../components/ui/Field";
import { LoadingState, ErrorState } from "../../components/ui/States";

type PageRow = { page_no: number; printed_page: string | null; page_checks: PageChecks };
type Data = {
  request: EnhancementRequest;
  report: ScriptReportRow;
  pages: PageRow[];
  fileCount: number;
  messages: RequestMessage[];
  memberName: string;
  /** Report numbers waiting for a first look, oldest first. */
  queue: number[];
};
type Dialog = null | "reject" | "scan_redo" | "cannot_support" | "approve" | "send-fixed" | "help";

const SHORTCUTS_KEY = "al-report-shortcuts";

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export default function AdminScriptReportPage({ requestId }: { requestId: number }) {
  const navigate = useNavigate();
  const online = useOnline();
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [links, setLinks] = useState<PageLink[] | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const refetched = useRef(false);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState("");
  const [reply, setReply] = useState("");
  const [shortcuts, setShortcuts] = useState(() => localStorage.getItem(SHORTCUTS_KEY) !== "off");

  const load = useCallback(async () => {
    const [request, report, pages, files, messages, queue] = await Promise.all([
      supabase.from("enhancement_requests").select("*").eq("id", requestId).maybeSingle(),
      supabase.from("script_reports").select("*").eq("request_id", requestId).maybeSingle(),
      supabase.from("script_report_pages").select("page_no, printed_page, page_checks").eq("request_id", requestId).order("page_no"),
      supabase.from("script_report_files").select("id", { count: "exact", head: true }).eq("request_id", requestId),
      supabase.from("request_messages").select("*").eq("request_id", requestId).order("created_at"),
      supabase.from("script_reports").select("request_id, state, handoff_at, nas_received_at").order("request_id"),
    ]);
    if (request.error || report.error || pages.error || files.error || !request.data || !report.data) {
      setLoadError(true);
      return;
    }
    const req = request.data as EnhancementRequest;
    const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", req.author_id).maybeSingle();
    setLoadError(false);
    setData({
      request: req,
      report: report.data as ScriptReportRow,
      pages: (pages.data ?? []) as PageRow[],
      fileCount: files.count ?? 0,
      messages: (messages.data ?? []) as RequestMessage[],
      memberName: (profile as { display_name?: string } | null)?.display_name || "there",
      queue: ((queue.data ?? []) as ScriptReportRow[]).filter((r) => queueTab(r) === "look").map((r) => r.request_id),
    });
  }, [requestId]);
  useEffect(() => { void load(); }, [load]);

  const loadLinks = useCallback(async () => {
    const { data: got, error } = await invokeScript<{ pages: PageLink[] }>("script-admin", { action: "links", request_id: requestId });
    setLinkError(error);
    if (got) setLinks(got.pages);
  }, [requestId]);
  const hasFiles = (data?.fileCount ?? 0) > 0;
  useEffect(() => { if (hasFiles) void loadLinks(); else setLinks(null); }, [hasFiles, loadLinks]);

  // Links last five minutes: fetch new ones once without fuss, then ask.
  const onImageError = () => {
    if (refetched.current) {
      setLinkError("The page links have expired.");
      return;
    }
    refetched.current = true;
    void loadLinks();
  };

  const act = async (body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    const { data: result, error } = await invokeScript("script-admin", { ...body, request_id: requestId });
    if (error) setActionError(error);
    else {
      setNotice(done(result ?? {}));
      setDialog(null);
    }
    await load();
    busyRef.current = false;
    setBusy(false);
  };

  const report = data?.report;
  const canLook = !!report && (report.state === "uploading" || report.state === "received") && !report.handoff_at;
  const canApprove = canLook && report?.state === "received" && online;
  const canReject = canLook && online;
  const pageCount = links?.length ?? 0;
  const position = data ? data.queue.indexOf(requestId) : -1;
  const prevId = data ? [...data.queue].reverse().find((n) => n < requestId) : undefined;
  const nextId = data?.queue.find((n) => n > requestId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const action = keyAction(e.key, {
        inField: !!el.closest?.("input, textarea, select, [contenteditable='true']"),
        dialogOpen: document.querySelector("dialog[open]") !== null,
        enabled: shortcuts,
        zoomed: zoom > 1,
        modifier: e.ctrlKey || e.metaKey || e.altKey,
      });
      if (!action) return;
      e.preventDefault();
      if (action === "next-page") setIndex((i) => Math.min(i + 1, Math.max(pageCount - 1, 0)));
      else if (action === "prev-page") setIndex((i) => Math.max(i - 1, 0));
      else if (action === "zoom") setZoom(nextZoom);
      else if (action === "fit") setZoom(1);
      else if (action === "reject" && canReject) setDialog("reject");
      // Never on one key alone: this only opens the confirm.
      else if (action === "approve" && canApprove) setDialog("approve");
      else if (action === "next-report" && nextId) navigate(`/admin/requests/${nextId}`);
      else if (action === "prev-report" && prevId) navigate(`/admin/requests/${prevId}`);
      else if (action === "help") setDialog("help");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcuts, zoom, pageCount, canApprove, canReject, nextId, prevId, navigate]);

  const back = <LinkButton to="/admin?kind=script" variant="ghost" className="al-back">← Queue{data ? ` (${data.queue.length} to look at)` : ""}</LinkButton>;
  if (loadError) {
    return <Container size="page" className="al-members">{back}<ErrorState message="Could not load this report." onRetry={() => void load()} /></Container>;
  }
  if (!data || !report) return <Container size="page" className="al-members"><LoadingState label="Loading…" /></Container>;

  const status = memberStatus(report.state, report.fixed_in_version);
  const open = isOpen(report.state);
  const page = data.pages[index] ?? data.pages[0];
  const flagged = new Set(data.pages.filter((p) => pageFlags(p.page_checks).length).map((p) => p.page_no));
  const allFlags = [...new Set(data.pages.flatMap((p) => pageFlags(p.page_checks)))];
  const filesLeftBehind = hasFiles && (!open || !!report.nas_received_at);
  const emailContext = {
    name: data.memberName, id: requestId, title: data.request.title, onOurServer: !!report.nas_received_at,
    deleteByMs: deleteByAfterClose(report.received_at, Date.now()),
  };
  const outcomeSent = (r: Record<string, unknown>) =>
    r.email === "sent" ? "Done. The member has been emailed." : "Done, but the email did not send. Use Resend below.";

  return (
    <Container size="page" className="al-members al-report-page">
      <div className="al-report-nav">
        {back}
        <span>
          <Button variant="ghost" disabled={!prevId} onClick={() => navigate(`/admin/requests/${prevId}`)}>‹ Prev</Button>
          {position >= 0 && <span className="tabular-nums text-sm">{position + 1} of {data.queue.length}</span>}
          <Button variant="ghost" disabled={!nextId} onClick={() => navigate(`/admin/requests/${nextId}`)}>Next ›</Button>
        </span>
      </div>
      <div className="al-title-row">
        <h1 className="al-page-title">#{requestId} {data.request.title}{report.edition ? ` · ${report.edition}` : ""}</h1>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <p className="text-sm text-fg-muted">
        {[data.request.app_version, data.request.device_model, data.request.android_sdk ? `Android SDK ${data.request.android_sdk}` : null,
          `sent ${formatShortDate(data.request.created_at)}`, `delete by ${formatShortDate(report.delete_by)}`].filter(Boolean).join(" · ")}
      </p>

      {!online && <Callout tone="warning">You are offline.</Callout>}
      {notice && <Callout tone="success">{notice}</Callout>}
      {actionError && !dialog && <Callout tone="error">{actionError}</Callout>}
      {report.state === "uploading" && (
        <Callout tone="warning">The upload is not complete. You can reject it, but not send it to the labeller.</Callout>
      )}
      {report.state === "withdrawn" && <Callout tone="note">Withdrawn by the member. Pages deleted.</Callout>}
      {report.email_received === "failed" && <Callout tone="warning">The "we have your report" email did not send.</Callout>}
      {report.email_outcome === "failed" && (
        <Callout tone="error">
          The email did not send. The message is in the conversation.{" "}
          <Button variant="secondary" busy={busy} disabled={!online}
            onClick={() => void act({ action: "resend" }, (r) => (r.email === "sent" ? "Email sent." : "The email failed again."))}>
            Resend
          </Button>
        </Callout>
      )}
      {filesLeftBehind && (
        <Callout tone="error">
          The page files are still on the website.{" "}
          <Button variant="secondary" busy={busy} disabled={!online}
            onClick={() => void act({ action: "delete-files" }, () => "Page files deleted.")}>
            Retry deletion
          </Button>
        </Callout>
      )}
      {report.handoff_at && open && (
        <Callout tone="note">
          {report.nas_received_at
            ? `On NAS (${formatShortDate(report.nas_received_at)}). Open it from the User reports tab of the labeller (works on Tailscale only).`
            : "Waiting for NAS. Outcomes can be set once the pages are on your server."}
        </Callout>
      )}

      <div className="al-report-layout">
        <div>
          {hasFiles && links && links.length > 0 && (
            <PageViewer pages={links} index={Math.min(index, links.length - 1)} onIndex={setIndex} zoom={zoom} onZoom={setZoom}
              flagged={flagged} onImageError={onImageError} />
          )}
          {hasFiles && !links && !linkError && <div className="al-viewer__placeholder"><LoadingState label="Loading pages…" /></div>}
          {linkError && (
            <Callout tone="error">
              {linkError}{" "}
              <Button variant="secondary" onClick={() => { refetched.current = false; setLinkError(null); void loadLinks(); }}>Reload pages</Button>
            </Callout>
          )}
          {!hasFiles && <Card><p>{report.nas_received_at && open ? "Pages are on your server." : "Pages deleted."}</p></Card>}
        </div>
        <aside className="al-report-facts">
          {page && (
            <Card>
              <h2>Page {page.page_no}{page.printed_page ? ` (printed ${page.printed_page})` : ""}</h2>
              <ul>
                {pageFlags(page.page_checks).map((f) => <li key={f}>⚠ {f}</li>)}
                {pageFlags(page.page_checks).length === 0 && <li>✓ No scan warnings</li>}
              </ul>
              {pageProblems(page.page_checks).length > 0 && <p>Says: {pageProblems(page.page_checks).join(", ")}</p>}
              {typeof page.page_checks.lines_read === "number" && (
                <p className="tabular-nums">
                  {Number(page.page_checks.unknown_speaker_lines ?? 0)} unknown names / {page.page_checks.lines_read} lines
                </p>
              )}
              {!hasFiles && data.pages.length > 1 && (
                <Button variant="ghost" onClick={() => setIndex((i) => (i + 1) % data.pages.length)}>Next page</Button>
              )}
            </Card>
          )}
          <Card>
            <h2>Description</h2>
            <p className="whitespace-pre-wrap">{data.request.goal}</p>
          </Card>
        </aside>
      </div>

      {canLook && (
        <div className="al-report-actions">
          <Button variant="destructive" disabled={!canReject || busy} onClick={() => { setActionError(null); setDialog("reject"); }}>Reject…</Button>
          <Button disabled={!canApprove || busy} busy={busy && dialog === "approve"} onClick={() => { setActionError(null); setDialog("approve"); }}>
            Send to labeller
          </Button>
        </div>
      )}

      {open && report.nas_received_at && (
        <Card>
          <h2>Outcome</h2>
          {report.pending_outcome === "fixed" && (
            <Callout tone="note" title={`Held: fixed in version ${report.fixed_in_version}`}>
              Nothing has been sent. Press the button only once this version is live on the member's track.{" "}
              <Button disabled={!online || busy} onClick={() => { setActionError(null); setDialog("send-fixed"); }}>Version is live, send</Button>
            </Callout>
          )}
          <form className="al-report-outcome" onSubmit={(e) => {
            e.preventDefault();
            void act({ action: "outcome", outcome: "fixed", version: version.trim() }, () => "Held. Nothing is sent until you say the version is live.");
          }}>
            <Field label="Fixed in version" help="Send only once this version is live on the user's track.">
              {(control) => <Input {...control} value={version} onChange={(e) => setVersion(e.target.value)} placeholder="4.13.0" inputMode="decimal" />}
            </Field>
            <Button type="submit" disabled={!online || busy || !VERSION_RE.test(version.trim())}>Hold as fixed</Button>
          </form>
          <div className="al-report-actions">
            <Button variant="secondary" disabled={!online || busy} onClick={() => { setActionError(null); setDialog("scan_redo"); }}>Scan needs redoing…</Button>
            <Button variant="secondary" disabled={!online || busy} onClick={() => { setActionError(null); setDialog("cannot_support"); }}>Cannot support…</Button>
          </div>
        </Card>
      )}

      <details className="al-report-messages">
        <summary>Messages ({data.messages.length})</summary>
        <ul className="al-msg-list">
          {data.messages.map((m) => (
            <li key={m.id} className={`al-msg${m.author_kind === "system" ? " al-msg--system" : ""}`}>
              <p className="al-msg__meta">
                {m.author_kind === "user" ? data.memberName : m.author_kind === "system" ? "System notice" : "You"}
                {" · "}{new Date(m.created_at).toLocaleString()}
              </p>
              <p className="al-msg__body">{m.body}</p>
            </li>
          ))}
        </ul>
        <form className="al-report-outcome" onSubmit={async (e) => {
          e.preventDefault();
          if (!reply.trim()) return;
          const { error } = await supabase.from("request_messages")
            .insert({ request_id: requestId, author_kind: "admin", body: reply.trim() });
          if (error) setActionError("Could not send your message.");
          else setReply("");
          await load();
        }}>
          <Field label="Reply">
            {(control) => <Input {...control} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={4000} />}
          </Field>
          <Button type="submit" disabled={!online}>Send</Button>
        </form>
      </details>
      <p><Button variant="ghost" onClick={() => setDialog("help")}>Keyboard shortcuts (?)</Button></p>

      {(dialog === "reject" || dialog === "scan_redo" || dialog === "cannot_support") && (
        <OutcomeDialog
          title={dialog === "reject" ? "Reject this report" : dialog === "scan_redo" ? "Scan needs redoing" : "Cannot support"}
          confirmLabel={dialog === "reject" ? "Reject and send" : "Send outcome"}
          only={dialog === "reject" ? undefined : dialog}
          flags={allFlags}
          warning={dialog === "reject" ? `This deletes the ${report.page_count} page files. It cannot be undone.` : "This closes the report."}
          email={emailContext} busy={busy} offline={!online} error={actionError}
          onClose={() => setDialog(null)}
          onSubmit={(reasons: ReasonCode[], message: string, outcome) => void act(
            dialog === "reject" ? { action: "reject", reasons, message } : { action: "outcome", outcome, reasons, message },
            outcomeSent)}
        />
      )}
      <ConfirmDialog open={dialog === "approve"} onClose={() => setDialog(null)} busy={busy}
        title={`Send ${report.page_count} ${report.page_count === 1 ? "page" : "pages"} to the labeller?`}
        description={<>Your server collects them, then the website copy is deleted.{actionError && <span className="al-report-email text-danger" role="alert">{actionError}</span>}</>}
        confirmLabel="Send to labeller"
        onConfirm={() => void act({ action: "approve" }, () => "Sent to the labeller. Waiting for NAS.")} />
      {dialog === "send-fixed" && report.fixed_in_version && (() => {
        const preview = outcomeEmail("fixed", { ...emailContext, version: report.fixed_in_version });
        return (
          <ConfirmDialog open onClose={() => setDialog(null)} busy={busy} title={`Is version ${report.fixed_in_version} live?`}
            description={<>
              <span><strong>Subject:</strong> {preview.subject}</span>
              <span className="al-report-email">{preview.text}</span>
              {actionError && <span className="al-report-email text-danger" role="alert">{actionError}</span>}
            </>}
            confirmLabel="Version is live, send"
            onConfirm={() => void act({ action: "send-fixed", version: report.fixed_in_version }, outcomeSent)} />
        );
      })()}
      <Modal open={dialog === "help"} onClose={() => setDialog(null)} title="Keyboard shortcuts">
        <ul>
          <li>j / k or arrows: next or previous page</li>
          <li>z: zoom. 0: fit</li>
          <li>r: reject. a: send to labeller (asks first)</li>
          <li>n / p: next or previous report</li>
          <li>Esc: close. ?: this list</li>
        </ul>
        <Checkbox label="Use single-key shortcuts" checked={shortcuts} onChange={(e) => {
          setShortcuts(e.target.checked);
          localStorage.setItem(SHORTCUTS_KEY, e.target.checked ? "on" : "off");
        }} />
      </Modal>
    </Container>
  );
}
