import { useRef, useState, type FormEvent } from "react";
import { Field, Input, Textarea } from "../ui/Field";
import Button from "../ui/Button";
import Modal, { ConfirmDialog } from "../ui/Modal";
import type {
  BentoContent,
  BentoItemContent,
  FrontPageContent,
  FrontPageSectionKey,
  HeroContent,
  KbPromoContent,
  ScreenshotSlotContent,
  ScreenshotsContent,
  TrustContent,
} from "../../content/frontPageDefaults";
import type { FrontPageImageSlot, UploadedFrontPageAsset } from "../../lib/frontPage";
import { FRONT_PAGE_LIMITS, validateSectionContent } from "../../lib/frontPageValidation";

export interface FrontPageSectionModalProps<K extends FrontPageSectionKey = FrontPageSectionKey> {
  sectionKey: K;
  initialData: FrontPageContent[K];
  onClose: () => void;
  onSave: (key: FrontPageSectionKey, data: FrontPageContent[FrontPageSectionKey]) => Promise<void>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<UploadedFrontPageAsset>;
  onDeleteAssets: (urls: string[]) => Promise<void>;
}

interface ImagePreviewState {
  previewUrl: string | null;
  imageWidth: number | undefined;
  imageHeight: number | undefined;
  isUploading: boolean;
  error: string | null;
  handleUpload: (file: File) => Promise<void>;
  cleanupUnpersisted: () => void;
  cleanupReplacedOnSave: () => void;
}

function useImagePreview(
  initialUrl: string,
  initialWidth: number | undefined,
  initialHeight: number | undefined,
  onUpload: (file: File) => Promise<UploadedFrontPageAsset>,
  onDeleteAssets: (urls: string[]) => Promise<void>,
): ImagePreviewState {
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialUrl);
  const [imageWidth, setImageWidth] = useState<number | undefined>(initialWidth);
  const [imageHeight, setImageHeight] = useState<number | undefined>(initialHeight);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionUploadsRef = useRef<string[]>([]);

  async function handleUpload(file: File) {
    setError(null);
    setIsUploading(true);
    try {
      const uploaded = await onUpload(file);
      const staleSessionUrls = sessionUploadsRef.current.filter((u) => u !== uploaded.url);
      if (staleSessionUrls.length > 0) {
        void onDeleteAssets(staleSessionUrls);
      }
      sessionUploadsRef.current = [uploaded.url];
      setPreviewUrl(uploaded.url);
      setImageWidth(uploaded.width);
      setImageHeight(uploaded.height);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  function cleanupUnpersisted() {
    if (sessionUploadsRef.current.length > 0) {
      void onDeleteAssets(sessionUploadsRef.current);
      sessionUploadsRef.current = [];
    }
  }

  function cleanupReplacedOnSave() {
    const staleSessionUrls = sessionUploadsRef.current.filter((u) => u !== previewUrl);
    if (staleSessionUrls.length > 0) {
      void onDeleteAssets(staleSessionUrls);
    }
    if (previewUrl && previewUrl !== initialUrl) {
      void onDeleteAssets([initialUrl]);
    }
    sessionUploadsRef.current = [];
  }

  return {
    previewUrl,
    imageWidth,
    imageHeight,
    isUploading,
    error,
    handleUpload,
    cleanupUnpersisted,
    cleanupReplacedOnSave,
  };
}

function charCount(val: string, max: number): string {
  return `${val.length}/${max}`;
}

interface SharedModalState {
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  serverError: string | null;
  setServerError: React.Dispatch<React.SetStateAction<string | null>>;
  saving: boolean;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  showResetConfirm: boolean;
  setShowResetConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  resetting: boolean;
  setResetting: React.Dispatch<React.SetStateAction<boolean>>;
  onSave: (key: FrontPageSectionKey, data: FrontPageContent[FrontPageSectionKey]) => Promise<void>;
  onReset: (key: FrontPageSectionKey) => Promise<void>;
  onClose: () => void;
}

export default function FrontPageSectionModal<K extends FrontPageSectionKey>({
  sectionKey,
  initialData,
  onClose,
  onSave,
  onReset,
  onUploadImage,
  onDeleteAssets,
}: FrontPageSectionModalProps<K>) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  const shared: SharedModalState = {
    errors,
    setErrors,
    serverError,
    setServerError,
    saving,
    setSaving,
    showResetConfirm,
    setShowResetConfirm,
    resetting,
    setResetting,
    onSave,
    onReset,
    onClose,
  };

  if (sectionKey === "hero") {
    return (
      <HeroModal
        data={initialData as HeroContent}
        shared={shared}
        onUploadImage={onUploadImage}
        onDeleteAssets={onDeleteAssets}
      />
    );
  }
  if (sectionKey === "bento") {
    return <BentoModal data={initialData as BentoContent} shared={shared} />;
  }
  if (sectionKey === "screenshots") {
    return (
      <ScreenshotsModal
        data={initialData as ScreenshotsContent}
        shared={shared}
        onUploadImage={onUploadImage}
        onDeleteAssets={onDeleteAssets}
      />
    );
  }
  if (sectionKey === "trust") {
    return <TrustModal data={initialData as TrustContent} shared={shared} />;
  }
  if (sectionKey === "kb_promo") {
    return <KbPromoModal data={initialData as KbPromoContent} shared={shared} />;
  }
  return null;
}

function SectionResetDialog({
  sectionKey,
  title,
  shared,
  onBeforeClose,
}: {
  sectionKey: FrontPageSectionKey;
  title: string;
  shared: SharedModalState;
  onBeforeClose?: () => void;
}) {
  async function handleConfirmReset() {
    shared.setShowResetConfirm(false);
    shared.setServerError(null);
    shared.setResetting(true);
    try {
      await shared.onReset(sectionKey);
      onBeforeClose?.();
      shared.onClose();
    } catch (err) {
      shared.setServerError(
        err instanceof Error ? err.message : "The section could not be reset.",
      );
    } finally {
      shared.setResetting(false);
    }
  }

  return (
    <ConfirmDialog
      open={shared.showResetConfirm}
      onClose={() => shared.setShowResetConfirm(false)}
      onConfirm={() => {
        void handleConfirmReset();
      }}
      title={title}
      description="Reset section to default? This removes your custom text and images for this section."
      confirmLabel="Reset"
      cancelLabel="Cancel"
      destructive
      busy={shared.resetting}
    />
  );
}

function HeroModal({
  data,
  shared,
  onUploadImage,
  onDeleteAssets,
}: {
  data: HeroContent;
  shared: SharedModalState;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<UploadedFrontPageAsset>;
  onDeleteAssets: (urls: string[]) => Promise<void>;
}) {
  const limits = FRONT_PAGE_LIMITS.hero;
  const [titleMain, setTitleMain] = useState(data.titleMain);
  const [titleAccent, setTitleAccent] = useState(data.titleAccent);
  const [lead, setLead] = useState(data.lead);
  const [imageAlt, setImageAlt] = useState(data.imageAlt);
  const {
    previewUrl,
    imageWidth,
    imageHeight,
    isUploading,
    error,
    handleUpload,
    cleanupUnpersisted,
    cleanupReplacedOnSave,
  } = useImagePreview(
    data.imageUrl,
    data.imageWidth,
    data.imageHeight,
    (file: File) => onUploadImage("hero", file),
    onDeleteAssets,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    shared.setServerError(null);
    const result = validateSectionContent("hero", {
      titleMain,
      titleAccent,
      lead,
      imageUrl: previewUrl || "",
      imageAlt,
      imageWidth,
      imageHeight,
    });
    if (!result.valid) {
      shared.setErrors(result.fieldErrors || {});
      return;
    }
    shared.setErrors({});
    shared.setSaving(true);
    try {
      await shared.onSave("hero", result.data);
      cleanupReplacedOnSave();
    } catch {
      shared.setServerError("The hero section could not be saved.");
    } finally {
      shared.setSaving(false);
    }
  }

  const busy = shared.saving || shared.resetting || isUploading;
  const closeIfReady = () => {
    if (!busy) {
      cleanupUnpersisted();
      shared.onClose();
    }
  };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit hero section"
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={busy}>Cancel</Button>
          <Button type="submit" form="hero-form" variant="primary" busy={shared.saving} disabled={busy}>Save</Button>
        </>
      )}
    >
      {shared.serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{shared.serverError}</div> : null}
      {error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{error}</div> : null}
      <form id="hero-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Main title" required error={shared.errors.titleMain} help={charCount(titleMain, limits.titleMain)}>
          {(control) => <Input {...control} type="text" maxLength={limits.titleMain} disabled={busy} value={titleMain} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleMain(e.target.value)} />}
        </Field>
        <Field label="Accent title" required error={shared.errors.titleAccent} help={charCount(titleAccent, limits.titleAccent)}>
          {(control) => <Input {...control} type="text" maxLength={limits.titleAccent} disabled={busy} value={titleAccent} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitleAccent(e.target.value)} />}
        </Field>
        <Field label="Lead text" required error={shared.errors.lead} help={charCount(lead, limits.lead)}>
          {(_control) => <Textarea rows={3} maxLength={limits.lead} disabled={busy} value={lead} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setLead(e.target.value)} />}
        </Field>
        <Field label="Hero image" required error={shared.errors.imageUrl} help="Upload a portrait image (min 540px wide, 0.40–0.62 ratio)">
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
                disabled={busy}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUpload(file);
                }}
              />
            </div>
          )}
        </Field>
        <Field label="Image alt text" required error={shared.errors.imageAlt} help={charCount(imageAlt, limits.imageAlt)}>
          {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={busy} value={imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setImageAlt(e.target.value)} />}
        </Field>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => shared.setShowResetConfirm(true)} disabled={busy}>Reset to default</Button>
        </div>
      </form>
      <SectionResetDialog
        sectionKey="hero"
        title="Reset hero section?"
        shared={shared}
        onBeforeClose={cleanupUnpersisted}
      />
    </Modal>
  );
}

function BentoModal({
  data,
  shared,
}: {
  data: BentoContent;
  shared: SharedModalState;
}) {
  const limits = FRONT_PAGE_LIMITS.bento;
  const [title, setTitle] = useState(data.title);
  const [items, setItems] = useState<BentoItemContent[]>(() =>
    data.items.map((item) => ({ ...item })),
  );

  function addItem() {
    if (items.length < limits.itemsMax) {
      setItems((prev) => [...prev, { title: "", body: "" }]);
    }
  }

  function removeItem(index: number) {
    if (items.length > limits.itemsMin) {
      setItems((prev) => prev.filter((_, i) => i !== index));
    }
  }

  function moveItem(index: number, direction: -1 | 1) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[newIndex];
      next[newIndex] = temp;
      return next;
    });
  }

  function updateItem(index: number, field: "title" | "body", value: string) {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    shared.setServerError(null);
    const result = validateSectionContent("bento", { title, items });
    if (!result.valid) {
      shared.setErrors(result.fieldErrors || {});
      return;
    }
    shared.setErrors({});
    shared.setSaving(true);
    try {
      await shared.onSave("bento", result.data);
    } catch {
      shared.setServerError("The bento section could not be saved.");
    } finally {
      shared.setSaving(false);
    }
  }

  const busy = shared.saving || shared.resetting;
  const closeIfReady = () => { if (!busy) shared.onClose(); };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit bento section"
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={busy}>Cancel</Button>
          <Button type="submit" form="bento-form" variant="primary" busy={shared.saving} disabled={busy}>Save</Button>
        </>
      )}
    >
      {shared.serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{shared.serverError}</div> : null}
      <form id="bento-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Section title" required error={shared.errors.title} help={charCount(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={busy} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        {items.map((item, index) => (
          <div key={index} className="al-fp-bento-item">
            <div className="al-fp-bento-actions">
              <button type="button" onClick={() => moveItem(index, -1)} disabled={index === 0 || busy}>Move Up</button>
              <button type="button" onClick={() => moveItem(index, 1)} disabled={index === items.length - 1 || busy}>Move Down</button>
              <button type="button" onClick={() => removeItem(index)} disabled={items.length <= limits.itemsMin || busy}>Remove</button>
            </div>
            <Field label={`Item ${index + 1} title`} required error={shared.errors[`items.${index}.title`]} help={charCount(item.title, limits.itemTitle)}>
              {(control) => <Input {...control} type="text" maxLength={limits.itemTitle} disabled={busy} value={item.title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateItem(index, "title", e.target.value)} />}
            </Field>
            <Field label={`Item ${index + 1} body`} required error={shared.errors[`items.${index}.body`]} help={charCount(item.body, limits.itemBody)}>
              {(control) => <Textarea {...control} rows={2} maxLength={limits.itemBody} disabled={busy} value={item.body} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateItem(index, "body", e.target.value)} />}
            </Field>
          </div>
        ))}
        <div className="al-fp-bento-actions">
          <button type="button" onClick={addItem} disabled={items.length >= limits.itemsMax || busy}>Add box</button>
        </div>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => shared.setShowResetConfirm(true)} disabled={busy}>Reset to default</Button>
        </div>
      </form>
      <SectionResetDialog
        sectionKey="bento"
        title="Reset bento section?"
        shared={shared}
      />
    </Modal>
  );
}

function ScreenshotsModal({
  data,
  shared,
  onUploadImage,
  onDeleteAssets,
}: {
  data: ScreenshotsContent;
  shared: SharedModalState;
  onUploadImage: (slot: FrontPageImageSlot, file: File) => Promise<UploadedFrontPageAsset>;
  onDeleteAssets: (urls: string[]) => Promise<void>;
}) {
  const limits = FRONT_PAGE_LIMITS.screenshots;
  const [eyebrow, setEyebrow] = useState(data.eyebrow);
  const [title, setTitle] = useState(data.title);
  const [editShot, setEditShot] = useState<ScreenshotSlotContent>(() => ({ ...data.editShot }));
  const [practiceShot, setPracticeShot] = useState<ScreenshotSlotContent>(() => ({ ...data.practiceShot }));

  const editPreview = useImagePreview(
    editShot.imageUrl,
    editShot.imageWidth,
    editShot.imageHeight,
    (file: File) => onUploadImage("editShot", file),
    onDeleteAssets,
  );
  const practicePreview = useImagePreview(
    practiceShot.imageUrl,
    practiceShot.imageWidth,
    practiceShot.imageHeight,
    (file: File) => onUploadImage("practiceShot", file),
    onDeleteAssets,
  );

  function cleanupAllUnpersisted() {
    editPreview.cleanupUnpersisted();
    practicePreview.cleanupUnpersisted();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    shared.setServerError(null);
    const result = validateSectionContent("screenshots", {
      eyebrow,
      title,
      editShot: {
        imageUrl: editPreview.previewUrl || "",
        imageAlt: editShot.imageAlt,
        captionTitle: editShot.captionTitle,
        captionBody: editShot.captionBody,
        imageWidth: editPreview.imageWidth,
        imageHeight: editPreview.imageHeight,
      },
      practiceShot: {
        imageUrl: practicePreview.previewUrl || "",
        imageAlt: practiceShot.imageAlt,
        captionTitle: practiceShot.captionTitle,
        captionBody: practiceShot.captionBody,
        imageWidth: practicePreview.imageWidth,
        imageHeight: practicePreview.imageHeight,
      },
    });
    if (!result.valid) {
      shared.setErrors(result.fieldErrors || {});
      return;
    }
    shared.setErrors({});
    shared.setSaving(true);
    try {
      await shared.onSave("screenshots", result.data);
      editPreview.cleanupReplacedOnSave();
      practicePreview.cleanupReplacedOnSave();
    } catch {
      shared.setServerError("The screenshots section could not be saved.");
    } finally {
      shared.setSaving(false);
    }
  }

  const busy = shared.saving || shared.resetting || editPreview.isUploading || practicePreview.isUploading;
  const closeIfReady = () => {
    if (!busy) {
      cleanupAllUnpersisted();
      shared.onClose();
    }
  };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit screenshots section"
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={busy}>Cancel</Button>
          <Button type="submit" form="screenshots-form" variant="primary" busy={shared.saving} disabled={busy}>Save</Button>
        </>
      )}
    >
      {shared.serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{shared.serverError}</div> : null}
      {editPreview.error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{editPreview.error}</div> : null}
      {practicePreview.error ? <div className="al-callout al-callout--error al-fp-upload-error" role="alert">{practicePreview.error}</div> : null}
      <form id="screenshots-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Eyebrow" required error={shared.errors.eyebrow} help={charCount(eyebrow, limits.eyebrow)}>
          {(control) => <Input {...control} type="text" maxLength={limits.eyebrow} disabled={busy} value={eyebrow} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEyebrow(e.target.value)} />}
        </Field>
        <Field label="Title" required error={shared.errors.title} help={charCount(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={busy} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>

        <div className="al-fp-section">
          <h3 className="al-fp-section-head">Edit shot</h3>
          <Field label="Edit shot image" required error={shared.errors["editShot.imageUrl"]}>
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
                  disabled={busy}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (file) void editPreview.handleUpload(file);
                  }}
                />
              </div>
            )}
          </Field>
          <Field label="Image alt text" required error={shared.errors["editShot.imageAlt"]} help={charCount(editShot.imageAlt, limits.imageAlt)}>
            {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={busy} value={editShot.imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditShot((prev) => ({ ...prev, imageAlt: e.target.value }))} />}
          </Field>
          <Field label="Caption title" required error={shared.errors["editShot.captionTitle"]} help={charCount(editShot.captionTitle, limits.captionTitle)}>
            {(control) => <Input {...control} type="text" maxLength={limits.captionTitle} disabled={busy} value={editShot.captionTitle} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEditShot((prev) => ({ ...prev, captionTitle: e.target.value }))} />}
          </Field>
          <Field label="Caption body" required error={shared.errors["editShot.captionBody"]} help={charCount(editShot.captionBody, limits.captionBody)}>
            {(control) => <Textarea {...control} rows={2} maxLength={limits.captionBody} disabled={busy} value={editShot.captionBody} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditShot((prev) => ({ ...prev, captionBody: e.target.value }))} />}
          </Field>
        </div>

        <div className="al-fp-section">
          <h3 className="al-fp-section-head">Practice shot</h3>
          <Field label="Practice shot image" required error={shared.errors["practiceShot.imageUrl"]}>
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
                  disabled={busy}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (file) void practicePreview.handleUpload(file);
                  }}
                />
              </div>
            )}
          </Field>
          <Field label="Image alt text" required error={shared.errors["practiceShot.imageAlt"]} help={charCount(practiceShot.imageAlt, limits.imageAlt)}>
            {(control) => <Input {...control} type="text" maxLength={limits.imageAlt} disabled={busy} value={practiceShot.imageAlt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPracticeShot((prev) => ({ ...prev, imageAlt: e.target.value }))} />}
          </Field>
          <Field label="Caption title" required error={shared.errors["practiceShot.captionTitle"]} help={charCount(practiceShot.captionTitle, limits.captionTitle)}>
            {(control) => <Input {...control} type="text" maxLength={limits.captionTitle} disabled={busy} value={practiceShot.captionTitle} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPracticeShot((prev) => ({ ...prev, captionTitle: e.target.value }))} />}
          </Field>
          <Field label="Caption body" required error={shared.errors["practiceShot.captionBody"]} help={charCount(practiceShot.captionBody, limits.captionBody)}>
            {(control) => <Textarea {...control} rows={2} maxLength={limits.captionBody} disabled={busy} value={practiceShot.captionBody} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPracticeShot((prev) => ({ ...prev, captionBody: e.target.value }))} />}
          </Field>
        </div>

        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => shared.setShowResetConfirm(true)} disabled={busy}>Reset to default</Button>
        </div>
      </form>
      <SectionResetDialog
        sectionKey="screenshots"
        title="Reset screenshots section?"
        shared={shared}
        onBeforeClose={cleanupAllUnpersisted}
      />
    </Modal>
  );
}

function TrustModal({
  data,
  shared,
}: {
  data: TrustContent;
  shared: SharedModalState;
}) {
  const limits = FRONT_PAGE_LIMITS.trust;
  const [title, setTitle] = useState(data.title);
  const [lines, setLines] = useState<[string, string, string]>(() => [
    ...data.lines,
  ] as [string, string, string]);

  function updateLine(index: number, value: string) {
    setLines((prev) => {
      const next = [...prev] as [string, string, string];
      next[index] = value;
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    shared.setServerError(null);
    const result = validateSectionContent("trust", { title, lines });
    if (!result.valid) {
      shared.setErrors(result.fieldErrors || {});
      return;
    }
    shared.setErrors({});
    shared.setSaving(true);
    try {
      await shared.onSave("trust", result.data);
    } catch {
      shared.setServerError("The trust section could not be saved.");
    } finally {
      shared.setSaving(false);
    }
  }

  const busy = shared.saving || shared.resetting;
  const closeIfReady = () => { if (!busy) shared.onClose(); };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit trust section"
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={busy}>Cancel</Button>
          <Button type="submit" form="trust-form" variant="primary" busy={shared.saving} disabled={busy}>Save</Button>
        </>
      )}
    >
      {shared.serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{shared.serverError}</div> : null}
      <form id="trust-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Section title" required error={shared.errors.title} help={charCount(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={busy} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        {lines.map((line, index) => (
          <Field key={index} label={`Line ${index + 1}`} required error={shared.errors[`lines.${index}`]} help={charCount(line, limits.line)}>
            {(control) => <Input {...control} type="text" maxLength={limits.line} disabled={busy} value={line} onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateLine(index, e.target.value)} />}
          </Field>
        ))}
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => shared.setShowResetConfirm(true)} disabled={busy}>Reset to default</Button>
        </div>
      </form>
      <SectionResetDialog
        sectionKey="trust"
        title="Reset trust section?"
        shared={shared}
      />
    </Modal>
  );
}

function KbPromoModal({
  data,
  shared,
}: {
  data: KbPromoContent;
  shared: SharedModalState;
}) {
  const limits = FRONT_PAGE_LIMITS.kb_promo;
  const [title, setTitle] = useState(data.title);
  const [body, setBody] = useState(data.body);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    shared.setServerError(null);
    const result = validateSectionContent("kb_promo", { title, body });
    if (!result.valid) {
      shared.setErrors(result.fieldErrors || {});
      return;
    }
    shared.setErrors({});
    shared.setSaving(true);
    try {
      await shared.onSave("kb_promo", result.data);
    } catch {
      shared.setServerError("The knowledge base promo section could not be saved.");
    } finally {
      shared.setSaving(false);
    }
  }

  const busy = shared.saving || shared.resetting;
  const closeIfReady = () => { if (!busy) shared.onClose(); };

  return (
    <Modal
      open={true}
      onClose={closeIfReady}
      title="Edit knowledge base promo section"
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <Button variant="secondary" onClick={closeIfReady} disabled={busy}>Cancel</Button>
          <Button type="submit" form="kb-promo-form" variant="primary" busy={shared.saving} disabled={busy}>Save</Button>
        </>
      )}
    >
      {shared.serverError ? <div className="al-callout al-callout--error al-fp-error" role="alert">{shared.serverError}</div> : null}
      <form id="kb-promo-form" className="al-fp-form" onSubmit={handleSubmit} noValidate>
        <Field label="Title" required error={shared.errors.title} help={charCount(title, limits.title)}>
          {(control) => <Input {...control} type="text" maxLength={limits.title} disabled={busy} value={title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Body" required error={shared.errors.body} help={charCount(body, limits.body)}>
          {(control) => <Textarea {...control} rows={3} maxLength={limits.body} disabled={busy} value={body} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setBody(e.target.value)} />}
        </Field>
        <div className="al-fp-modal-footer">
          <Button variant="destructive" onClick={() => shared.setShowResetConfirm(true)} disabled={busy}>Reset to default</Button>
        </div>
      </form>
      <SectionResetDialog
        sectionKey="kb_promo"
        title="Reset knowledge base promo section?"
        shared={shared}
      />
    </Modal>
  );
}
