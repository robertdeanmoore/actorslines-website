import { useId, useState, type FormEvent } from "react";
import { Field, Input, Textarea } from "../ui/Field";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import {
  saveTutorialSlot,
  validateTutorialFields,
  type TutorialFieldErrors,
  type TutorialSlot,
} from "../../lib/tutorials";

export default function TutorialSlotModal({
  slot,
  userId,
  onClose,
  onSaved,
}: {
  slot: TutorialSlot;
  userId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const formId = useId();
  const [videoId, setVideoId] = useState(slot.video_id ?? "");
  const [title, setTitle] = useState(slot.title ?? "");
  const [description, setDescription] = useState(slot.description ?? "");
  const [duration, setDuration] = useState(slot.duration ?? "");
  const [errors, setErrors] = useState<TutorialFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = slot.video_id !== null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateTutorialFields({ videoInput: videoId, title, description, duration });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await saveTutorialSlot({
        slotNumber: slot.slot_number,
        payload: result.data,
        isActive: isEdit ? slot.is_active : true,
        userId,
      });
      await onSaved();
    } catch {
      setServerError("The video could not be saved. Your entries are still here; try again.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving) onClose(); };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title={isEdit ? `Edit slot ${slot.slot_number}` : `Add video to slot ${slot.slot_number}`}
      dismissOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" busy={saving}>{saving ? "Saving…" : "Save"}</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-tut-modal-error" role="alert">{serverError}</div> : null}
      <form id={formId} className="al-tut-form" onSubmit={handleSubmit} noValidate>
        <Field label="YouTube URL or video ID" required error={errors.videoInput}>
          {(control) => <Input {...control} type="text" inputMode="url" autoComplete="off" disabled={saving} value={videoId} onChange={(event) => setVideoId(event.target.value)} />}
        </Field>
        <Field label="Title" required error={errors.title}>
          {(control) => <Input {...control} type="text" maxLength={120} disabled={saving} value={title} onChange={(event) => setTitle(event.target.value)} />}
        </Field>
        <Field label="Description" error={errors.description}>
          {(control) => <Textarea {...control} rows={3} maxLength={500} disabled={saving} value={description} onChange={(event) => setDescription(event.target.value)} />}
        </Field>
        <Field label="Duration" required error={errors.duration}>
          {(control) => <Input {...control} type="text" inputMode="numeric" placeholder="2:45" disabled={saving} value={duration} onChange={(event) => setDuration(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
