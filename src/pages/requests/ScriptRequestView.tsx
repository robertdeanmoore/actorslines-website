import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../auth/AuthContext";
import { invokeScript } from "../../lib/scriptReviewApi";
import { MEMBER_COLUMNS, memberStatus, type ScriptReportRow } from "../../lib/scriptReview";
import type { EnhancementRequest, RequestMessage } from "../../lib/types";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import Callout from "../../components/ui/Callout";
import { ConfirmDialog } from "../../components/ui/Modal";
import { Field, Input } from "../../components/ui/Field";
import { LoadingState } from "../../components/ui/States";

/** A member's own script problem report: status, what they wrote, the thread and Withdraw. */
export default function ScriptRequestView({ request, onChange }: { request: EnhancementRequest; onChange: () => Promise<void> }) {
  const { session } = useAuth();
  const [report, setReport] = useState<ScriptReportRow | null>(null);
  const [messages, setMessages] = useState<RequestMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [r, m] = await Promise.all([
      supabase.from("script_reports").select(MEMBER_COLUMNS).eq("request_id", request.id).maybeSingle(),
      supabase.from("request_messages").select("*").eq("request_id", request.id).order("created_at"),
    ]);
    setReport(r.data as ScriptReportRow | null);
    setMessages((m.data ?? []) as RequestMessage[]);
    setLoading(false);
  }, [request.id]);
  useEffect(() => { void load(); }, [load]);

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    const result = await invokeScript("submit-request-app", { action: "withdraw", request_id: request.id });
    setError(result.error);
    setConfirming(false);
    await onChange();
    await load();
    setBusy(false);
  };

  const status = report ? memberStatus(report.state, report.released_version) : null;

  return (
    <Container size="detail" className="al-members space-y-6">
      <Card as="article">
        <LinkButton to="/requests" variant="ghost" className="al-back">← My requests</LinkButton>
        <div className="al-title-row mt-2">
          <h1 className="al-page-title">{request.title}</h1>
          {status && <Badge tone={status.tone}>{status.label}</Badge>}
        </div>
        <p className="text-sm">Script problem report number {request.id}{report?.edition ? ` · ${report.edition}` : ""}</p>
        {loading && <LoadingState label="Loading…" />}
        {!loading && !status && <Callout tone="error">Could not load the status of this report.</Callout>}
        {status && <p className="mt-3">{status.line}</p>}
        <h2 className="mt-4 text-sm font-semibold">What went wrong</h2>
        <p className="whitespace-pre-wrap">{request.goal}</p>
        {error && <Callout tone="error">{error}</Callout>}
        {report && report.state !== "withdrawn" && (
          <p className="mt-4">
            <Button variant="destructive" onClick={() => setConfirming(true)}>Withdraw this report</Button>
          </p>
        )}
      </Card>

      <Card as="article">
        <h2>Conversation</h2>
        {!loading && messages.length === 0 && <p className="mt-3">No messages yet.</p>}
        {messages.length > 0 && (
          <ul className="al-msg-list">
            {messages.map((m) => (
              <li key={m.id} className={`al-msg${m.author_kind === "user" ? " al-msg--own" : ""}${m.author_kind === "system" ? " al-msg--system" : ""}`}>
                <p className="al-msg__meta">
                  {m.author_kind === "user" ? "You" : m.author_kind === "system" ? "System notice" : "Actors Lines team"}
                  {" · "}{new Date(m.created_at).toLocaleString()}
                </p>
                <p className="al-msg__body">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        <form className="mt-4 flex items-end gap-2" onSubmit={async (e) => {
          e.preventDefault();
          if (!reply.trim() || sending) return;
          setSending(true);
          const sent = await supabase.from("request_messages").insert({
            request_id: request.id, author_kind: "user", author_id: session!.user.id, body: reply.trim(),
          });
          if (sent.error) setError("Could not send your message.");
          else setReply("");
          await load();
          setSending(false);
        }}>
          <Field label="Message" className="flex-1">
            {(control) => <Input {...control} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Add a message…" maxLength={4000} />}
          </Field>
          <Button type="submit" busy={sending} disabled={sending}>Send</Button>
        </form>
      </Card>

      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={() => void withdraw()} busy={busy} destructive
        title="Withdraw this report?"
        description="We will stop working on it and delete the pages and your description, normally within a day. System snapshots may hold a copy for up to 7 days after that. You cannot undo this."
        confirmLabel="Withdraw" cancelLabel="Keep my report" />
    </Container>
  );
}
