import { useState } from "react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Callout from "../ui/Callout";
import { Checkbox, Field, Textarea } from "../ui/Field";
import {
  defaultMessage, HANDWRITTEN_NOTES_PARAGRAPH, MAX_MESSAGE, normaliseReasons, outcomeEmail, outcomeFor, REASONS,
  type ReasonCode,
} from "../../../supabase/functions/script-admin/review_rules.ts";

export type EmailContext = { name: string; id: number; title: string; onOurServer: boolean; deleteByMs: number };

type Props = {
  title: string;
  confirmLabel: string;
  /** Limit the reasons to one kind of outcome; omit for Reject. */
  only?: "scan_redo" | "cannot_support";
  /** Scan warnings seen on the pages, listed beside the reasons. */
  flags: string[];
  /** Said before the button: what is deleted. */
  warning?: string;
  email: EmailContext;
  busy: boolean;
  offline: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (reasons: ReasonCode[], message: string, outcome: "scan_redo" | "cannot_support") => void;
};

/** Reasons, an editable message and the exact email, for Reject and for the two "no fix" outcomes. */
export default function OutcomeDialog(p: Props) {
  const [chosen, setChosen] = useState<ReasonCode[]>([]);
  const [edited, setEdited] = useState<string | null>(null);
  const reasons = normaliseReasons(chosen);
  const locked = reasons.includes("personal_details");
  const message = locked || edited === null ? defaultMessage(reasons) : edited;
  const outcome = reasons.length ? outcomeFor(reasons) : p.only ?? "scan_redo";
  const offered = REASONS.filter((r) => !p.only || r.outcome === p.only);
  const ready = reasons.length > 0 && message.trim().length > 0 && message.length <= MAX_MESSAGE && !p.offline;
  const preview = outcomeEmail(outcome, { ...p.email, message: message.trim() });

  const toggle = (code: ReasonCode, on: boolean) =>
    setChosen((c) => (on ? [...c, code] : c.filter((x) => x !== code)));

  return (
    <Modal open onClose={p.onClose} title={p.title} dismissOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" onClick={p.onClose} disabled={p.busy}>Cancel</Button>
          <Button variant="destructive" busy={p.busy} disabled={!ready} onClick={() => p.onSubmit(reasons, message.trim(), outcome)}>
            {p.confirmLabel}
          </Button>
        </>
      }>
      {p.flags.length > 0 && <p className="text-sm">Scan warnings on these pages: {p.flags.join(", ")}.</p>}
      <fieldset className="al-report-reasons">
        <legend>Reasons</legend>
        {offered.map((r) => (
          <Checkbox key={r.code} label={r.label} checked={reasons.includes(r.code)}
            disabled={locked && r.code !== "personal_details"} onChange={(e) => toggle(r.code, e.target.checked)} />
        ))}
      </fieldset>
      {reasons.includes("other") && !locked && (
        <Button variant="ghost" onClick={() => setEdited([message.trim(), HANDWRITTEN_NOTES_PARAGRAPH].filter(Boolean).join("\n\n"))}>
          Add the "handwritten notes on top of print" paragraph
        </Button>
      )}
      <Field label="Message to the member" help={locked ? "Personal details always uses this wording." : "Blame the scan, never the person."}
        error={message.length > MAX_MESSAGE ? `At most ${MAX_MESSAGE} characters.` : undefined}>
        {(control) => (
          <Textarea {...control} rows={6} value={message} readOnly={locked} onChange={(e) => setEdited(e.target.value)} />
        )}
      </Field>
      <details>
        <summary>Email preview</summary>
        <p className="text-sm"><strong>Subject:</strong> {preview.subject}</p>
        <p className="al-report-email">{preview.text}</p>
      </details>
      {p.warning && <p className="mt-2 text-sm"><strong>{p.warning}</strong></p>}
      {p.error && <Callout tone="error">{p.error}</Callout>}
    </Modal>
  );
}
