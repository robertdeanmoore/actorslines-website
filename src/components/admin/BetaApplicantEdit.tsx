import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { decideBeta, describeOutcome } from "../../lib/betaDecide";
import { BETA_FIELD_LABELS, betaChanges, type BetaApplication, type BetaEditForm } from "../../lib/beta";
import Button from "../ui/Button";
import Callout from "../ui/Callout";
import Card from "../ui/Card";
import { Checkbox, Field, Input, Select, Textarea } from "../ui/Field";

type EditRow = { id: number; edited_at: string; field: string; old_value: string | null; new_value: string | null };
type Outcome = { tone: "success" | "warning" | "error"; message: string };

function formFrom(row: BetaApplication): BetaEditForm {
  return {
    name: row.name, reason: row.reason, email: row.email, google_email: row.google_email, town: row.town,
    actor_type: row.actor_type, in_company: row.in_company, company_name: row.company_name ?? "",
  };
}

/**
 * Corrects what the applicant typed (DEF602). Saves through the beta-decide function, which records who changed
 * what and when; the history below is that record.
 */
export default function BetaApplicantEdit({ row, disabled, onSaved }: {
  row: BetaApplication;
  disabled: boolean;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<BetaEditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [history, setHistory] = useState<EditRow[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyKey, setHistoryKey] = useState(0);

  useEffect(() => {
    let current = true;
    void supabase.from("beta_application_edits")
      .select("id, edited_at, field, old_value, new_value")
      .eq("application_id", row.id).order("edited_at", { ascending: false }).order("id", { ascending: false })
      .then(({ data, error }) => {
        if (!current) return;
        setHistoryError(Boolean(error));
        setHistory((data as EditRow[] | null) ?? []);
      });
    return () => { current = false; };
  }, [row.id, historyKey]);

  const set = <K extends keyof BetaEditForm>(key: K, value: BetaEditForm[K]) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    const changes = betaChanges(row, form);
    if (Object.keys(changes).length === 0) {
      setForm(null);
      setOutcome({ tone: "success", message: "Nothing changed." });
      return;
    }
    setSaving(true);
    setOutcome(null);
    const result = await decideBeta("edit", row.id, undefined, changes);
    setSaving(false);
    if (!result.ok) { // keep the form open so nothing typed is lost
      setOutcome({ tone: "error", message: result.error });
      return;
    }
    setOutcome(describeOutcome("edit", result));
    setForm(null);
    setHistoryKey((k) => k + 1);
    await onSaved();
  }

  return (
    <Card as="section" className="mt-4" title="Correct their details" headingLevel={2}>
      {outcome && <Callout tone={outcome.tone}>{outcome.message}</Callout>}
      {form === null ? (
        <div className="mt-3">
          <Button variant="secondary" disabled={disabled} onClick={() => { setOutcome(null); setForm(formFrom(row)); }}>
            Edit details
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void save(e)} className="mt-3 flex flex-col gap-4">
          <Field label={BETA_FIELD_LABELS.name} required>
            {(c) => <Input {...c} maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} />}
          </Field>
          <Field label={BETA_FIELD_LABELS.email} required
            help={row.user_id
              ? "Changes this record only. It does not change the email they sign in with."
              : "If an invitation is open, changing this closes it. You then resend it to the new address."}>
            {(c) => <Input {...c} type="email" maxLength={254} value={form.email} onChange={(e) => set("email", e.target.value)} />}
          </Field>
          <Field label={BETA_FIELD_LABELS.google_email} required
            help="If they are already in the Google Group, changing this clears the tick so you can add the new address.">
            {(c) => (
              <Input {...c} type="email" maxLength={254} value={form.google_email}
                onChange={(e) => set("google_email", e.target.value)} />
            )}
          </Field>
          <Field label={BETA_FIELD_LABELS.town} required>
            {(c) => <Input {...c} maxLength={120} value={form.town} onChange={(e) => set("town", e.target.value)} />}
          </Field>
          <Field label={BETA_FIELD_LABELS.actor_type} required>
            {(c) => (
              <Select {...c} value={form.actor_type}
                onChange={(e) => set("actor_type", e.target.value as BetaEditForm["actor_type"])}>
                <option value="professional">Professional</option>
                <option value="amateur">Amateur</option>
              </Select>
            )}
          </Field>
          <Checkbox label={BETA_FIELD_LABELS.in_company} checked={form.in_company}
            onChange={(e) => set("in_company", e.target.checked)} />
          {form.in_company && (
            <Field label={BETA_FIELD_LABELS.company_name} required>
              {(c) => (
                <Input {...c} maxLength={120} value={form.company_name}
                  onChange={(e) => set("company_name", e.target.value)} />
              )}
            </Field>
          )}
          <Field label={BETA_FIELD_LABELS.reason} required>
            {(c) => (
              <Textarea {...c} rows={5} minLength={20} maxLength={1000} value={form.reason}
                onChange={(e) => set("reason", e.target.value)} />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={saving} disabled={saving || disabled}>{saving ? "Saving…" : "Save details"}</Button>
            <Button variant="secondary" disabled={saving} onClick={() => { setForm(null); setOutcome(null); }}>Cancel</Button>
          </div>
        </form>
      )}
      {historyError && <p className="al-hint mt-3">The change history could not be loaded.</p>}
      {history.length > 0 && (
        <ul className="al-panel-text mt-3" aria-label="Change history">
          {history.map((h) => (
            <li key={h.id}>
              {new Date(h.edited_at).toLocaleString()}: {BETA_FIELD_LABELS[h.field as keyof BetaEditForm] ?? h.field}{" "}
              changed from “{h.old_value ?? "none"}” to “{h.new_value ?? "none"}”
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
