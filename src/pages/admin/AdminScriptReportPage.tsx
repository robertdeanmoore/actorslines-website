import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { invokeScript } from "../../lib/scriptReviewApi";
import type { EnhancementRequest, RequestMessage } from "../../lib/types";
import {
  ADMIN_COLUMNS, NAS_REFUSAL_LINES, canResend, outcomeNotice, pagesGoneNote, noticeTone, queueAddress, QUEUE_MEMORY_KEY, isOpen, keyAction, memberStatus, nextZoom, pageFlags, pageProblems, queueTab, type HeldRow, type PageChecks,
  type ScriptReportRow,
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
  const refetchedAt = useRef(0);
  const [decided, setDecided] = useState(false);
  const [sending, setSending] = useState(false);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  // Results are shown at the top of a long page: after an action, go to them.
  const [announce, setAnnounce] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState("");
  const [reply, setReply] = useState("");
  const [shortcuts, setShortcuts] = useState(() => localStorage.getItem(SHORTCUTS_KEY) !== "off");

  const load = useCallback(async () => {
    const [request, report, pages, files, messages, queue, held] = await Promise.all([
      supabase.from("enhancement_requests").select("*").eq("id", requestId).maybeSingle(),
      supabase.from("script_reports").select(ADMIN_COLUMNS).eq("request_id", requestId).maybeSingle(),
      supabase.from("script_report_pages").select("page_no, printed_page, page_checks").eq("request_id", requestId).order("page_no"),
      supabase.from("script_report_files").select("id", { count: "exact", head: true }).eq("request_id", requestId),
      supabase.from("request_messages").select("*").eq("request_id", requestId).order("created_at"),
      supabase.from("script_reports").select("request_id, state, handoff_at, nas_received_at").order("request_id"),
      invokeScript<{ held: HeldRow[] }>("script-admin", { action: "held" }),
    ]);
    if (request.error || report.error || pages.error || files.error || held.error || !request.data || !report.data) {
      setLoadError(true);
      return;
    }
    const req = request.data as EnhancementRequest;
    const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", req.author_id).maybeSingle();
    setLoadError(false);
    setData({
      request: req,
      report: {
        ...(report.data as unknown as ScriptReportRow),
        ...held.data?.held.find((h) => h.request_id === requestId),
      },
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

  // Links last five minutes: fetch new ones without fuss, but not twice within a minute.
  const onImageError = () => {
    if (Date.now() - refetchedAt.current < 60_000) {
      setLinkError("These pages need reloading.");
      return;
    }
    refetchedAt.current = Date.now();
    void loadLinks();
  };

  const act = async (body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    setDecided(false);
    const { data: result, error } = await invokeScript("script-admin", { ...body, request_id: requestId });
    if (error) setActionError(error);
    else {
      setNotice({ text: done(result ?? {}), tone: noticeTone(result ?? {}) });
      setDecided(body.action === "reject" || body.action === "approve");
      setDialog(null);
    }
    await load();
    busyRef.current = false;
    setBusy(false);
    setAnnounce((n) => n + 1);
  };

  useEffect(() => {
    // An error with its dialog still open is shown inside the dialog.
    if (!announce || dialog !== null) return;
    // After the closing dialog has handed focus back to its opener.
    const timer = setTimeout(() => {
      resultRef.current?.focus({ preventScroll: true });
      resultRef.current?.scrollIntoView({ block: "center" });
    });
    return () => clearTimeout(timer);
  }, [announce]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = data?.report;
  const canLook = !!report && (report.state === "uploading" || report.state === "received") && !report.handoff_at;
  const canApprove = canLook && report?.state === "received" && online;
  const canReject = canLook && online;
  const pageCount = links?.length ?? 0;
  const position = data ? data.queue.indexOf(requestId) : -1;
  const prevId = data ? [...data.queue].reverse().find((n) => n < requestId) : undefined;
  const nextId = data?.queue.find((n) => n > requestId);
  // After a decision, go on to the next waiting report, wrapping round to the oldest.
  const onwardId = nextId ?? data?.queue.find((n) => n !== requestId);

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

  const back = <LinkButton to={queueAddress(sessionStorage.getItem(QUEUE_MEMORY_KEY))} variant="ghost" className="al-back">← Queue{data ? ` (${data.queue.length} to look at)` : ""}</LinkButton>;
  if (loadError) {
    return <Container size="page" className="al-members">{back}<ErrorState message="Could not load this report." onRetry={() => void load()} /></Container>;
  }
  if (!data || !report) return <Container size="page" className="al-members"><LoadingState label="Loading…" /></Container>;

  const status = memberStatus(report.state, report.released_version);
  const open = isOpen(report.state);
  const page = data.pages[index] ?? data.pages[0];
  const flagged = new Set(data.pages.filter((p) => pageFlags(p.page_checks).length).map((p) => p.page_no));
  const allFlags = [...new Set(data.pages.flatMap((p) => pageFlags(p.page_checks)))];
  const emailWaits = report.email_outcome === "held" && !open && report.state !== "withdrawn";
  // The "email waiting" notice has its own button.
  const filesLeftBehind = hasFiles && (!open || !!report.nas_received_at) && !(emailWaits && !report.purge_requested_at);
  const emailContext = {
    name: data.memberName, id: requestId, title: data.request.title, onOurServer: !!report.nas_received_at,
    deleteByMs: deleteByAfterClose(report.received_at, Date.now()),
  };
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
      <div ref={resultRef} tabIndex={-1}>
        {notice && (
          <Callout tone={notice.tone}>
            {notice.text}{" "}
            {decided && onwardId && (
              <Button variant="secondary" onClick={() => navigate(`/admin/requests/${onwardId}`)}>Next report</Button>
            )}
          </Callout>
        )}
        {actionError && !dialog && <Callout tone="error">{actionError}</Callout>}
      </div>
      {report.state === "uploading" && (
        <Callout tone="warning">Some files have not arrived. You can reject this report, but not send it to the labeller yet.</Callout>
      )}
      {report.state === "withdrawn" && <Callout tone="note">Withdrawn. Pages and description deleted.</Callout>}
      {report.email_received === "failed" && <Callout tone="warning">The "we have your report" email did not send.</Callout>}
      {canResend(report) && (
        <Callout tone="error">
          Saved, but the email did not send.{" "}
          <Button variant="secondary" busy={busy} disabled={!online}
            onClick={() => void act({ action: "resend" }, (r) => (r.email === "sent" ? "Email sent." : "The email failed again."))}>
            Resend
          </Button>
        </Callout>
      )}
      {filesLeftBehind && (
        <Callout tone="error">
          The pages have not been deleted.{" "}
          <Button variant="secondary" busy={busy} disabled={!online}
            onClick={() => void act({ action: "delete-files" }, (r) => (r.email === "sent" ? "Website copy deleted and email sent." : "Website copy deleted."))}>
            Try again
          </Button>
        </Callout>
      )}
      {report.handoff_at && open && (
        <Callout tone="note">
          {report.nas_received_at
            ? `The pages are on our own server. The website copy is deleted. (${formatShortDate(report.nas_received_at)}) ` +
              "Open it from the User reports tab of the labeller. Works on Tailscale only, and asks for your passphrase."
            : "Waiting for our server. Outcomes can be set once the pages are there."}
        </Callout>
      )}

      {emailWaits && report.purge_requested_at && (
        <Callout tone="warning">
          Waiting for our server to delete the pages. The email goes to the member once it has.
        </Callout>
      )}
      {emailWaits && !report.purge_requested_at && (
        <Callout tone="error">
          The email has not been sent, because the pages are not deleted yet.{" "}
          <Button variant="secondary" busy={busy} disabled={!online}
            onClick={() => void act({ action: "delete-files" },
              (r) => (r.email === "sent" ? "Pages deleted and email sent."
              : r.email === "failed" ? "Pages deleted. The email did not send." : "Pages deleted. No email was sent."))}>
            Delete the pages and send
          </Button>
        </Callout>
      )}
      {report.nas_refusal && canLook && (
        <Callout tone="error">
          <p>Our server could not take this report, so it is back here. The pages are still on the website.</p>
          <p>{NAS_REFUSAL_LINES[report.nas_refusal] ?? report.nas_refusal}</p>
          <p>
            Try sending it once more. If it comes back again, tell the team the report number and the reason, not what
            is on the pages.
          </p>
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
              <Button variant="secondary" onClick={() => { refetchedAt.current = 0; setLinkError(null); void loadLinks(); }}>Reload pages</Button>
            </Callout>
          )}
          {!hasFiles && (
            <Card><p>{report.nas_received_at && open ? "The pages are on our own server. The website copy is deleted." : pagesGoneNote(report)}</p></Card>
          )}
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
                  Unknown speaker: {Number(page.page_checks.unknown_speaker_lines ?? 0)} of {page.page_checks.lines_read} lines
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
            <Callout tone="note">
              Fixed in {report.fixed_in_version}, not sent yet.{" "}
              <Button disabled={!online || busy} onClick={() => { setActionError(null); setDialog("send-fixed"); }}>Version is live, send</Button>
            </Callout>
          )}
          <form className="al-report-outcome" onSubmit={(e) => {
            e.preventDefault();
            void act({ action: "outcome", outcome: "fixed", version: version.trim() }, () => "Held. Nothing is sent until you say the version is live.");
          }}>
            <Field label="Fixed in version" help='The user is not told yet. Press "Version is live, send" when they can install this version.'>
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
          if (!reply.trim() || sending) return;
          setSending(true);
          const { error } = await supabase.from("request_messages")
            .insert({ request_id: requestId, author_kind: "admin", body: reply.trim() });
          setNotice(null);
          setActionError(error ? "Could not send your message." : null);
          if (!error) setReply("");
          await load();
          setSending(false);
          if (error) setAnnounce((n) => n + 1);
        }}>
          <Field label="Reply">
            {(control) => <Input {...control} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={4000} />}
          </Field>
          <Button type="submit" busy={sending} disabled={!online || sending}>Send</Button>
        </form>
      </details>
      <p><Button variant="ghost" onClick={() => setDialog("help")}>Keyboard shortcuts (?)</Button></p>

      {(dialog === "reject" || dialog === "scan_redo" || dialog === "cannot_support") && (
        <OutcomeDialog
          title={dialog === "reject" ? "Reject this report" : dialog === "scan_redo" ? "Scan needs redoing" : "Cannot support"}
          confirmLabel={dialog === "reject" ? "Reject and send" : "Send outcome"}
          only={dialog === "reject" ? undefined : dialog}
          flags={allFlags}
          warning={dialog === "reject" ? `This deletes all ${report.page_count} pages and the text read from them. It cannot be undone.` : undefined}
          email={emailContext} busy={busy} offline={!online} error={actionError}
          onClose={() => setDialog(null)}
          onSubmit={(reasons: ReasonCode[], message: string, outcome) => void act(
            dialog === "reject" ? { action: "reject", reasons, message } : { action: "outcome", outcome, reasons, message },
            outcomeNotice)}
        />
      )}
      <ConfirmDialog open={dialog === "approve"} onClose={() => setDialog(null)} busy={busy}
        title={`Send ${report.page_count} ${report.page_count === 1 ? "page" : "pages"} to the labeller?`}
        description={actionError && <span className="al-report-email text-danger" role="alert">{actionError}</span>}
        confirmLabel="Send to labeller"
        onConfirm={() => void act({ action: "approve" }, () => "Sent to the labeller. Waiting for our server.")} />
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
            onConfirm={() => void act({ action: "send-fixed", version: report.fixed_in_version }, outcomeNotice)} />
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
