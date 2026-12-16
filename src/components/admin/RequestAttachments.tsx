import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  ATTACHMENT_BUCKET,
  SIGNED_URL_SECONDS,
  summariseAttachments,
  type AttachmentRow,
} from "../../lib/attachments";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { Badge } from "../ui/Badge";
import Callout from "../ui/Callout";
import { ConfirmDialog } from "../ui/Modal";
import { LoadingState } from "../ui/States";
import { isNightTheme } from "../../lib/theme";

interface Props {
  requestId: number;
  attachmentsComplete: boolean | null | undefined;
}

interface RenderItem {
  id: number;
  kind: "image" | "audio";
  state: "viewable" | "incomplete" | "rejected" | "expunged";
  label: string;
  sizeLabel: string;
  url: string | null;
  transcriptText: string | null;
  audioClassification: "voice" | "non_voice" | "failed" | null;
  transcribedAt: string | null;
  expungedAt: string | null;
}

export default function RequestAttachments({ requestId, attachmentsComplete }: Props) {
  const night = isNightTheme();
  const [items, setItems] = useState<RenderItem[] | null>(null);
  const [incompleteFlag, setIncompleteFlag] = useState(false);
  const [headline, setHeadline] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [expungeTarget, setExpungeTarget] = useState<RenderItem | null>(null);
  const [expungeBusy, setExpungeBusy] = useState(false);
  const [expungeError, setExpungeError] = useState("");

  useEffect(() => {
    let alive = true;

    async function load() {
      const { data, error: selError } = await supabase
        .from("request_attachments")
        .select("*")
        .eq("request_id", requestId)
        .order("id");
      if (!alive) return;
      if (selError) {
        setItems(null);
        setError(true);
        setLoading(false);
        return;
      }
      const rows = (data ?? []) as AttachmentRow[];
      const summary = summariseAttachments(rows, attachmentsComplete);
      const withUrls: RenderItem[] = [];
      for (const item of summary.items) {
        const row = rows.find((r) => r.id === item.id);
        let url: string | null = null;
        // Only viewable attachments have an object in storage to sign — never expunged ones.
        if (row && item.state === "viewable") {
          const { data: signed } = await supabase.storage
            .from(ATTACHMENT_BUCKET)
            .createSignedUrl(row.storage_path, SIGNED_URL_SECONDS);
          url = signed?.signedUrl ?? null;
        }
        withUrls.push({
          ...item,
          url,
          transcriptText: row?.transcript_text ?? null,
          audioClassification: row?.audio_classification ?? null,
          transcribedAt: row?.transcribed_at ?? null,
          expungedAt: row?.expunged_at ?? null,
        });
      }
      if (!alive) return;
      setItems(withUrls);
      setIncompleteFlag(summary.incompleteFlag);
      setHeadline(summary.headline);
      setError(false);
      setLoading(false);
    }

    load();
    return () => { alive = false; };
  }, [requestId, attachmentsComplete, tick]);

  async function doExpunge() {
    if (!expungeTarget || expungeBusy) return;
    setExpungeBusy(true);
    setExpungeError("");
    try {
      const { error: fnErr } = await supabase.functions.invoke("dispatch", {
        body: { action: "expunge-attachment", attachment_id: expungeTarget.id },
      });
      if (fnErr) {
        let msg = fnErr.message || "Expunge failed.";
        try {
          const j = await (fnErr as { context?: Response }).context?.json();
          if (j?.error) msg = j.error;
        } catch {}
        setExpungeError(msg);
        return;
      }
      // Refresh without a reload: mark the item expunged immediately and re-fetch in the background.
      const target = expungeTarget.id;
      setItems((prev) =>
        prev
          ? prev.map((it) =>
            it.id === target
              ? { ...it, state: "expunged", url: null, expungedAt: new Date().toISOString() }
              : it,
          )
          : prev,
      );
      setExpungeTarget(null);
      setTick((t) => t + 1);
    } finally {
      setExpungeBusy(false);
    }
  }

  if (loading) return <LoadingState label="Loading attachments…" />;

  if (error) {
    return (
      <Card as="article">
        <h2 className="al-card__title">Attachments</h2>
        <Callout tone="error">Could not load attachments.</Callout>
        <div className="mt-3">
          <Button onClick={() => { setLoading(true); setTick((t) => t + 1); }}>Reload</Button>
        </div>
      </Card>
    );
  }

  if (items !== null && items.length === 0 && !incompleteFlag) return null;

  const titleCls = night ? "al-card__title" : "font-semibold text-brand";
  const mutedCls = night ? "text-fg-muted" : "text-gray-500";
  const transcriptBox = night
    ? "mt-2 rounded-md bg-surface px-3 py-2 text-sm whitespace-pre-wrap text-fg"
    : "mt-2 rounded bg-gray-50 px-3 py-2 text-sm whitespace-pre-wrap text-gray-800";

  function transcriptDetails(item: RenderItem) {
    if (!item.transcriptText) return null;
    return (
      <details className="mt-2">
        <summary className={`text-sm cursor-pointer ${night ? "text-fg" : "text-brand"}`}>Show transcript</summary>
        <div className={transcriptBox}>{item.transcriptText}</div>
      </details>
    );
  }

  function audioBody(item: RenderItem) {
    // 7 backend states, keyed on status-derived state + transcription fields.
    if (item.state === "incomplete") {
      return <Badge tone="warn">Not uploaded</Badge>;
    }
    if (item.state === "rejected") {
      return <Badge tone="danger">Rejected: file did not match its type</Badge>;
    }
    if (item.state === "expunged") {
      return (
        <div className="mt-2 space-y-1">
          <Badge tone="neutral">Audio expunged</Badge>
          {item.expungedAt && (
            <p className={`text-xs ${mutedCls}`}>
              Expunged {new Date(item.expungedAt).toLocaleString()}
            </p>
          )}
          {transcriptDetails(item)}
        </div>
      );
    }
    // viewable
    if (item.transcribedAt === null && item.audioClassification === null) {
      return (
        <div className="mt-2 space-y-1">
          {item.url && <audio controls preload="none" src={item.url} className="w-full" />}
          <p className={`text-xs ${mutedCls}`}>Transcribing…</p>
        </div>
      );
    }
    if (item.audioClassification === "non_voice") {
      return (
        <div className="mt-2 space-y-1">
          {item.url && <audio controls preload="none" src={item.url} className="w-full" />}
          <p className={`text-xs ${mutedCls}`}>Non-voice audio (no speech detected)</p>
          {transcriptDetails(item)}
        </div>
      );
    }
    if (item.audioClassification === "failed") {
      return (
        <div className="mt-2 space-y-1">
          {item.url && <audio controls preload="none" src={item.url} className="w-full" />}
          <p className={`text-xs ${mutedCls}`}>Transcription failed</p>
        </div>
      );
    }
    // voice (or classification null but transcribed): player + transcript
    return (
      <div className="mt-2 space-y-1">
        {item.url && <audio controls preload="none" src={item.url} className="w-full" />}
        {transcriptDetails(item)}
      </div>
    );
  }

  return (
    <Card as="article">
      <h2 className={titleCls}>Attachments</h2>
      <p className={`mt-2 text-sm ${mutedCls}`}>{headline}</p>
      {incompleteFlag && (
        <div className="mt-3">
          <Callout tone="warning">
            Attachment upload incomplete: an attachment did not finish uploading.
          </Callout>
        </div>
      )}
      {items !== null && items.length > 0 && (
        <ul className="mt-3 space-y-4">
          {items.map((item) => (
            <li key={item.id}>
              <p className="text-sm font-semibold">
                {item.label} <span className={`${mutedCls} font-normal`}>({item.sizeLabel})</span>
              </p>
              {item.state === "viewable" && item.kind === "image" && item.url && (
                <div className="mt-2">
                  <img src={item.url} alt="Screenshot attached to the report"
                    className="max-h-[480px] max-w-full object-contain rounded-md" loading="lazy" />
                </div>
              )}
              {item.kind === "audio" && audioBody(item)}
              {item.state === "viewable" && item.kind === "audio" && (
                <div className="mt-2">
                  <Button variant="destructive" onClick={() => { setExpungeError(""); setExpungeTarget(item); }}>
                    Adequate — Expunge Audio
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {expungeError && (
        <div className="mt-3">
          <Callout tone="error">Expunge failed: {expungeError}</Callout>
        </div>
      )}
      <ConfirmDialog
        open={expungeTarget !== null}
        onClose={() => { if (!expungeBusy) setExpungeTarget(null); }}
        onConfirm={doExpunge}
        title="Expunge this audio?"
        description="The audio file is deleted from storage and the copy on our systems is gone. The saved transcript, if any, stays for the record. This cannot be undone."
        confirmLabel="Expunge audio"
        destructive
        busy={expungeBusy}
      />
    </Card>
  );
}
