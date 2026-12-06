import { useState, type FormEvent } from "react";
import { Field, Input, Textarea } from "../ui/Field";
import Button from "../ui/Button";
import Modal, { ConfirmDialog } from "../ui/Modal";
import { type FrontPageContent, type FrontPageSectionKey } from "../../content/frontPageDefaults";
import { validateSectionContent } from "../../lib/frontPageValidation";

export type FrontPageImageSlot = "hero" | "editShot" | "practiceShot";

export interface FrontPageSectionModalProps<K extends FrontPageSectionKey = FrontPageSectionKey> {
  sectionKey: K;
  initialData: FrontPageContent[K];
  onClose: () => void;
  onSave: (key: FrontPageSectionKey, data: FrontPageContent[FrontPageSectionKey]) => Promise<void>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<string>;
}

function useImagePreview(url: string, onUpload: (file: File) => Promise<string>) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(url);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(file: File) {
    setError(null);
    setIsUploading(true);
    try {
      const newUrl = await onUpload(file);
      setPreviewUrl(newUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  return { previewUrl, isUploading, error, handleUpload };
}

export default function FrontPageSectionModal<K extends FrontPageSectionKey>({
  sectionKey,
  initialData,
  onClose,
  onSave,
  onReset,
  onUploadImage,
}: FrontPageSectionModalProps<K>) {
  const data = initialData as any;

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const limits = {
    hero: { titleMain: 28, titleAccent: 18, lead: 180, imageAlt: 160 },
    bento: { title: 50, itemsMin: 1, itemsMax: 12, itemTitle: 40, itemBody: 140 },
    screenshots: { eyebrow: 30, title: 50, captionTitle: 40, captionBody: 160, imageAlt: 160 },
    trust: { title: 50, lines: 3, line: 180 },
    kb_promo: { title: 50, body: 240 },
    cta_band: { titleLoggedOut: 50, titleLoggedIn: 50, bodyLoggedOut: 240 },
  } as const;

  if (sectionKey === "hero") {
    return (
      <HeroModal
        data={data}
        limits={limits.hero}
        errors={errors}
        setErrors={setErrors}
        serverError={serverError}
        setServerError={setServerError}
        saving={saving}
        setSaving={setSaving}
        onSave={onSave}
        onClose={onClose}
        showResetConfirm={showResetConfirm}
        setShowResetConfirm={setShowResetConfirm}
        resetting={resetting}
        setResetting={setResetting}
        onReset={onReset}
        onUploadImage={onUploadImage}
      />
    );
  }
  if (sectionKey === "bento") {
    return (
      <BentoModal
        data={data}
        limits={limits.bento}
        errors={errors}
        setErrors={setErrors}
        serverError={serverError}
        setServerError={setServerError}
        saving={saving}
        setSaving={setSaving}
        onSave={onSave}
        onClose={onClose}
        showResetConfirm={showResetConfirm}
        setShowResetConfirm={setShowResetConfirm}
        resetting={resetting}
        setResetting={setResetting}
        onReset={onReset}
      />
    );
  }
  if (sectionKey === "screenshots") {
    return (
      <ScreenshotsModal
        data={data}
        limits={limits.screenshots}
        errors={errors}
        setErrors={setErrors}
        serverError={serverError}
        setServerError={setServerError}
        saving={saving}
        setSaving={setSaving}
        onSave={onSave}
        onClose={onClose}
        showResetConfirm={showResetConfirm}
        setShowResetConfirm={setShowResetConfirm}
        resetting={resetting}
        setResetting={setResetting}
        onReset={onReset}
        onUploadImage={onUploadImage}
      />
    );
  }
  if (sectionKey === "trust") {
    return (
      <TrustModal
         data={data}
         limits={limits.trust}
         errors={errors}
         setErrors={setErrors}
         serverError={serverError}
         setServerError={setServerError}
         saving={saving}
         setSaving={setSaving}
         onSave={onSave}
         onClose={onClose}
         showResetConfirm={showResetConfirm}
         setShowResetConfirm={setShowResetConfirm}
         resetting={resetting}
         setResetting={setResetting}
         onReset={onReset}
       />
     );
   }
   if (sectionKey === "kb_promo") {
     return (
       <KbPromoModal
         data={data}
         limits={limits.kb_promo}
         errors={errors}
         setErrors={setErrors}
         serverError={serverError}
         setServerError={setServerError}
         saving={saving}
         setSaving={setSaving}
         onSave={onSave}
         onClose={onClose}
         showResetConfirm={showResetConfirm}
         setShowResetConfirm={setShowResetConfirm}
         resetting={resetting}
         setResetting={setResetting}
         onReset={onReset}
       />
     );
   }
   if (sectionKey === "cta_band") {
     return (
       <CtaBandModal
         data={data}
         limits={limits.cta_band}
         errors={errors}
         setErrors={setErrors}
         serverError={serverError}
         setServerError={setServerError}
         saving={saving}
         setSaving={setSaving}
         onSave={onSave}
         onClose={onClose}
         showResetConfirm={showResetConfirm}
         setShowResetConfirm={setShowResetConfirm}
         resetting={resetting}
         setResetting={setResetting}
         onReset={onReset}
       />
     );
   }
  return null;
}

interface HeroModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<string>;
}

function HeroModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
  onUploadImage,
}: HeroModalProps) {
  const [titleMain, setTitleMain] = useState(data.titleMain);
  const [titleAccent, setTitleAccent] = useState(data.titleAccent);
  const [lead, setLead] = useState(data.lead);
  const [imageAlt, setImageAlt] = useState(data.imageAlt);
  const { previewUrl, isUploading, error, handleUpload } = useImagePreview(data.imageUrl, (file: File) => onUploadImage("hero", file));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("hero", {
      titleMain,
      titleAccent,
      lead,
      imageUrl: previewUrl || "",
      imageAlt,
    });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("hero", result.data);
    } catch {
      setServerError("The hero section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving && !isUploading) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit hero section"
      dismissOnBackdrop={!saving && !isUploading}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving || isUploading}>Cancel</Button>
          <Button type="submit" form="hero-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      {error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{error}</div> : null}
      <form id="hero-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Main title" required error={errors.titleMain} help={commonChars(titleMain, limits.titleMain)}>
          {(control) => <Input {...control} type="text" maxLength={limits.titleMain} disabled={saving || isUploading} value={titleMain} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleMain(e.target.value)} />}
        </Field>
        <Field label="Accent title" required error={errors.titleAccent} help={commonChars(titleAccent, limits.titleAccent)}>
          {(control) => <Input {...control} type="text" maxLength={limits.titleAccent} disabled={saving || isUploading} value={titleAccent} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleAccent(e.target.value)} />}
        </Field>
         <Field label="Lead text" required error={errors.lead} help={commonChars(lead, limits.lead)}>
           {(_control) => <Textarea rows={3} maxLength={limits.lead} disabled={saving || isUploading} value={lead} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setLead(e.target.value)} />}
         </Field>
         <Field label="Hero image" required error={errors.imageUrl} help="Upload a portrait image (min 540px wide, 0.40–0.62 ratio)">
           {(_control) => (
            <div className="al-fp-preview">
              <div className="al-fp-preview__img">
                {previewUrl ? (
                  <img src={previewUrl} alt="Preview" />
                ) : (
                  <div className="al-fp-placeholder">No preview</div>
                )}
              </div>
              <input
                id="hero-image-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={saving || isUploading}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                }}
              />
            </div>
          )}
        </Field>
        <Field label="Image alt text" required error={errors.imageAlt} help={commonChars(imageAlt, limits.imageAlt)}>
          {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={saving || isUploading} value={imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setImageAlt(e.target.value)} />}
        </Field>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving || isUploading}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("hero").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset hero section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}

interface BentoModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
}

function BentoModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
}: BentoModalProps) {
  const [title, setTitle] = useState(data.title);
  const [items, setItems] = useState(data.items);

  function addItem() {
    if (items.length < limits.itemsMax) {
      setItems([...items, { title: "", body: "" }]);
    }
  }

  function removeItem(index: number) {
    if (items.length > limits.itemsMin) {
      setItems(items.filter((_: any, i: number) => i !== index));
    }
  }

  function moveItem(index: number, direction: -1 | 1) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= items.length) return;
    const newItems = [...items];
    const temp = newItems[index];
    newItems[index] = newItems[newIndex];
    newItems[newIndex] = temp;
    setItems(newItems);
  }

  function updateItem(index: number, field: "title" | "body", value: string) {
    const newItems = [...items];
    newItems[index][field] = value;
    setItems(newItems);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("bento", { title, items });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("bento", result.data);
    } catch {
      setServerError("The bento section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit bento section"
      dismissOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving}>Cancel</Button>
          <Button type="submit" form="bento-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      <form id="bento-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Section title" required error={errors.title} help={commonChars(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={saving} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        {items.map((item: any, index: number) => (
          <div key={index} className="al-fp-bento-item">
            <div className="al-fp-bento-actions">
              <button type="button" onClick={() => moveItem(index, -1)} disabled={index === 0 || saving}>Move Up</button>
              <button type="button" onClick={() => moveItem(index, 1)} disabled={index === items.length - 1 || saving}>Move Down</button>
              <button type="button" onClick={() => removeItem(index)} disabled={items.length <= limits.itemsMin || saving}>Remove</button>
            </div>
            <Field label={`Item ${index + 1} title`} required error={errors[`items.${index}.title`]} help={commonChars(item.title, limits.itemTitle)}>
              {(control) => <Input {...control} type="text" maxLength={limits.itemTitle} disabled={saving} value={item.title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateItem(index, "title", e.target.value)} />}
            </Field>
            <Field label={`Item ${index + 1} body`} required error={errors[`items.${index}.body`]} help={commonChars(item.body, limits.itemBody)}>
              {(control) => <Textarea {...control} rows={2} maxLength={limits.itemBody} disabled={saving} value={item.body} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateItem(index, "body", e.target.value)} />}
            </Field>
          </div>
        ))}
        <div className="al-fp-bento-actions">
          <button type="button" onClick={addItem} disabled={items.length >= limits.itemsMax || saving}>Add box</button>
        </div>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("bento").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset bento section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}

interface ScreenshotsModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<string>;
}

function ScreenshotsModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
  onUploadImage,
}: ScreenshotsModalProps) {
  const [eyebrow, setEyebrow] = useState(data.eyebrow);
  const [title, setTitle] = useState(data.title);
  const [editShot, setEditShot] = useState(data.editShot);
  const [practiceShot, setPracticeShot] = useState(data.practiceShot);

  const editPreview = useImagePreview(editShot.imageUrl, (file: File) => onUploadImage("editShot", file));
  const practicePreview = useImagePreview(practiceShot.imageUrl, (file: File) => onUploadImage("practiceShot", file));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("screenshots", {
      eyebrow,
      title,
      editShot: {
        imageUrl: editPreview.previewUrl || "",
        imageAlt: editShot.imageAlt,
        captionTitle: editShot.captionTitle,
        captionBody: editShot.captionBody,
      },
      practiceShot: {
        imageUrl: practicePreview.previewUrl || "",
        imageAlt: practiceShot.imageAlt,
        captionTitle: practiceShot.captionTitle,
        captionBody: practiceShot.captionBody,
      },
    });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("screenshots", result.data);
    } catch {
      setServerError("The screenshots section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving && !editPreview.isUploading && !practicePreview.isUploading) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit screenshots section"
      dismissOnBackdrop={!saving && !editPreview.isUploading && !practicePreview.isUploading}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving || editPreview.isUploading || practicePreview.isUploading}>Cancel</Button>
          <Button type="submit" form="screenshots-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      {editPreview.error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{editPreview.error}</div> : null}
      {practicePreview.error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{practicePreview.error}</div> : null}
      <form id="screenshots-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Eyebrow" required error={errors.eyebrow} help={commonChars(eyebrow, limits.eyebrow)}>
          {(control) => <Input {...control} type="text" maxLength={limits.eyebrow} disabled={saving} value={eyebrow} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEyebrow(e.target.value)} />}
        </Field>
        <Field label="Title" required error={errors.title} help={commonChars(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={saving} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>

        <div className="al-fp-section">
          <h3 className="al-fp-section-head">Edit shot</h3>
           <Field label="Edit shot image" required error={errors["editShot.imageUrl"]}>
             {(_control) => (
              <div className="al-fp-preview">
                <div className="al-fp-preview__img">
                  {editPreview.previewUrl ? (
                    <img src={editPreview.previewUrl} alt="Edit preview" />
                  ) : (
                    <div className="al-fp-placeholder">No preview</div>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving || editPreview.isUploading}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (file) editPreview.handleUpload(file);
                  }}
                />
              </div>
            )}
          </Field>
          <Field label="Image alt text" required error={errors["editShot.imageAlt"]} help={commonChars(editShot.imageAlt, limits.imageAlt)}>
            {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={saving} value={editShot.imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditShot({ ...editShot, imageAlt: e.target.value })} />}
          </Field>
          <Field label="Caption title" required error={errors["editShot.captionTitle"]} help={commonChars(editShot.captionTitle, limits.captionTitle)}>
            {(control) => <Input {...control} type="text" maxLength={limits.captionTitle} disabled={saving} value={editShot.captionTitle} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditShot({ ...editShot, captionTitle: e.target.value })} />}
          </Field>
          <Field label="Caption body" required error={errors["editShot.captionBody"]} help={commonChars(editShot.captionBody, limits.captionBody)}>
            {(control) => <Textarea {...control} rows={2} maxLength={limits.captionBody} disabled={saving} value={editShot.captionBody} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditShot({ ...editShot, captionBody: e.target.value })} />}
          </Field>
        </div>

        <div className="al-fp-section">
          <h3 className="al-fp-section-head">Practice shot</h3>
           <Field label="Practice shot image" required error={errors["practiceShot.imageUrl"]}>
             {(_control) => (
              <div className="al-fp-preview">
                <div className="al-fp-preview__img">
                  {practicePreview.previewUrl ? (
                    <img src={practicePreview.previewUrl} alt="Practice preview" />
                  ) : (
                    <div className="al-fp-placeholder">No preview</div>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving || practicePreview.isUploading}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (file) practicePreview.handleUpload(file);
                  }}
                />
              </div>
            )}
          </Field>
          <Field label="Image alt text" required error={errors["practiceShot.imageAlt"]} help={commonChars(practiceShot.imageAlt, limits.imageAlt)}>
            {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={saving} value={practiceShot.imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPracticeShot({ ...practiceShot, imageAlt: e.target.value })} />}
          </Field>
          <Field label="Caption title" required error={errors["practiceShot.captionTitle"]} help={commonChars(practiceShot.captionTitle, limits.captionTitle)}>
            {(control) => <Input {...control} type="text" maxLength={limits.captionTitle} disabled={saving} value={practiceShot.captionTitle} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPracticeShot({ ...practiceShot, captionTitle: e.target.value })} />}
          </Field>
          <Field label="Caption body" required error={errors["practiceShot.captionBody"]} help={commonChars(practiceShot.captionBody, limits.captionBody)}>
            {(control) => <Textarea {...control} rows={2} maxLength={limits.captionBody} disabled={saving} value={practiceShot.captionBody} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPracticeShot({ ...practiceShot, captionBody: e.target.value })} />}
          </Field>
        </div>

        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("screenshots").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset screenshots section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}

interface TrustModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
}

function TrustModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
}: TrustModalProps) {
  const [title, setTitle] = useState(data.title);
  const [lines, setLines] = useState(data.lines);

  function updateLine(index: number, value: string) {
    const newLines = [...lines] as [string, string, string];
    newLines[index] = value;
    setLines(newLines);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("trust", { title, lines });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("trust", result.data);
    } catch {
      setServerError("The trust section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit trust section"
      dismissOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving}>Cancel</Button>
          <Button type="submit" form="trust-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      <form id="trust-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Section title" required error={errors.title} help={commonChars(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={saving} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        {lines.map((line: string, index: number) => (
          <Field key={index} label={`Line ${index + 1}`} required error={errors[`lines.${index}`]} help={commonChars(line, limits.line)}>
            {(control) => <Input {...control} type="text" maxLength={limits.line} disabled={saving} value={line} onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateLine(index, e.target.value)} />}
          </Field>
        ))}
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("trust").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset trust section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}

interface KbPromoModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
}

function KbPromoModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
}: KbPromoModalProps) {
  const [title, setTitle] = useState(data.title);
  const [body, setBody] = useState(data.body);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("kb_promo", { title, body });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("kb_promo", result.data);
    } catch {
      setServerError("The knowledge base promo section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit knowledge base promo section"
      dismissOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving}>Cancel</Button>
          <Button type="submit" form="kb-promo-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      <form id="kb-promo-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Title" required error={errors.title} help={commonChars(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={saving} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Body" required error={errors.body} help={commonChars(body, limits.body)}>
          {(control) => <Textarea {...control} rows={3} maxLength={limits.body} disabled={saving} value={body} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setBody(e.target.value)} />}
        </Field>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("kb_promo").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset knowledge base promo section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}

interface CtaBandModalProps {
  data: any;
  limits: any;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: any) => Promise<void>;
  onClose: () => void;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
}

function CtaBandModal({
  data,
  limits,
  errors,
  setErrors,
  serverError,
  setServerError,
  saving,
  setSaving,
  onSave,
  onClose,
  showResetConfirm,
  setShowResetConfirm,
  resetting,
  setResetting,
  onReset,
}: CtaBandModalProps) {
  const [titleLoggedOut, setTitleLoggedOut] = useState(data.titleLoggedOut);
  const [titleLoggedIn, setTitleLoggedIn] = useState(data.titleLoggedIn);
  const [bodyLoggedOut, setBodyLoggedOut] = useState(data.bodyLoggedOut);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const result = validateSectionContent("cta_band", { titleLoggedOut, titleLoggedIn, bodyLoggedOut });
    if (!result.valid) {
      setErrors(result.fieldErrors || {});
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSave("cta_band", result.data);
    } catch {
      setServerError("The call-to-action band section could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const closeIfReady = () => { if (!saving) onClose(); };

  const commonChars = (val: string, max: number) => `${val.length}/${max}`;

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit call-to-action band section"
      dismissOnBackdrop={!saving}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={saving}>Cancel</Button>
          <Button type="submit" form="cta-band-form" variant="primary" busy={saving}>Save</Button>
        </>
      )}
    >
      {serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{serverError}</div> : null}
      <form id="cta-band-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Title (logged out)" required error={errors.titleLoggedOut} help={commonChars(titleLoggedOut, limits.titleLoggedOut)}>
          {(control) => <Input {...control} type="text" maxLength={limits.titleLoggedOut} disabled={saving} value={titleLoggedOut} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleLoggedOut(e.target.value)} />}
        </Field>
        <Field label="Title (logged in)">
          {(control) => <Input {...control} type="text" maxLength={limits.titleLoggedIn} disabled={saving} value={titleLoggedIn} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleLoggedIn(e.target.value)} />}
        </Field>
        <Field label="Body (logged out)" required error={errors.bodyLoggedOut} help={commonChars(bodyLoggedOut, limits.bodyLoggedOut)}>
          {(control) => <Textarea {...control} rows={3} maxLength={limits.bodyLoggedOut} disabled={saving} value={bodyLoggedOut} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setBodyLoggedOut(e.target.value)} />}
        </Field>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => setShowResetConfirm(true)} disabled={saving}>Reset to default</Button>
        </div>
      </form>
      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          setResetting(true);
          onReset("cta_band").finally(() => setResetting(false));
          onClose();
        }}
        title="Reset call-to-action band section?"
        description="Reset section to default? This removes your custom text and images for this section."
        confirmLabel="Reset"
        cancelLabel="Cancel"
        destructive
        busy={resetting}
      />
    </Modal>
  );
}
