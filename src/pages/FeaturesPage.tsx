import { useEffect, useState } from "react";
import MarketingHead from "../components/marketing/MarketingHead";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import { Checkbox, Input, Textarea } from "../components/ui/Field";
import { Container } from "../components/ui/Layout";
import LinkButton from "../components/ui/LinkButton";
import RichText from "../components/ui/RichText";
import { ConfirmDialog } from "../components/ui/Modal";
import { useAuth } from "../auth/AuthContext";
import { type FeatureItem } from "../content/featuresDefaults";
import { fetchFeatures, saveFeatures } from "../lib/features";
import { FEATURE_LIMITS } from "../lib/featuresValidation";
import { resolveAdminAccess } from "../lib/tutorials";

const LINK_TIP =
  "Tip: Add clickable links using [link text](/page), [link text](#section), or [link text](https://example.com)";

function cx(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function newFeatureItem(sortOrder: number): FeatureItem {
  return {
    id: `new-${crypto.randomUUID()}`,
    slug: "",
    title: "",
    description: "",
    bullets: [],
    note: null,
    showOnFrontPage: false,
    sortOrder,
  };
}

export default function FeaturesPage() {
  const { profile, loading: authLoading, needsMfa } = useAuth();

  const [features, setFeatures] = useState<FeatureItem[] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<FeatureItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchFeatures().then((loaded) => {
      if (active) setFeatures(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!profile || profile.role !== "admin" || needsMfa) {
      setIsAdmin(false);
      return;
    }
    let active = true;
    void resolveAdminAccess(profile, needsMfa).then((access) => {
      if (active) setIsAdmin(access === "admin");
    });
    return () => {
      active = false;
    };
  }, [authLoading, needsMfa, profile]);

  const items = features ?? [];

  function enterEditMode() {
    setDraft(items.map((item) => ({ ...item, bullets: [...item.bullets] })));
    setError(null);
    setItemErrors({});
    setEditing(true);
  }

  function exitEditMode() {
    setEditing(false);
    setDraft([]);
    setError(null);
    setItemErrors({});
  }

  const dirty =
    editing &&
    JSON.stringify(draft) !==
      JSON.stringify(items.map((item) => ({ ...item, bullets: [...item.bullets] })));

  function updateItem(id: string, patch: Partial<FeatureItem>) {
    setDraft((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function moveItem(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeItem(id: string) {
    setDraft((prev) => prev.filter((item) => item.id !== id));
  }

  function updateBullet(id: string, bulletIndex: number, value: string) {
    setDraft((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, bullets: item.bullets.map((b, i) => (i === bulletIndex ? value : b)) }
          : item,
      ),
    );
  }

  function moveBullet(id: string, bulletIndex: number, direction: -1 | 1) {
    setDraft((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const target = bulletIndex + direction;
        if (target < 0 || target >= item.bullets.length) return item;
        const bullets = [...item.bullets];
        [bullets[bulletIndex], bullets[target]] = [bullets[target], bullets[bulletIndex]];
        return { ...item, bullets };
      }),
    );
  }

  function removeBullet(id: string, bulletIndex: number) {
    setDraft((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, bullets: item.bullets.filter((_, i) => i !== bulletIndex) }
          : item,
      ),
    );
  }

  async function handleSave() {
    if (!profile) return;
    setSaving(true);
    setError(null);
    setItemErrors({});
    try {
      const saved = await saveFeatures(draft, items, profile.id);
      setFeatures(saved);
      exitEditMode();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saving failed. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    exitEditMode();
  }

  const shownCount = (editing ? draft : items).filter((f) => f.showOnFrontPage).length;

  return (
    <Container size="page">
      <div className="al-mkt">
        {editing ? (
          <>
            <div className="al-edit-toolbar">
              <span className="al-badge al-badge--info">Editing features</span>
              <span className="al-edit-toolbar__count">
                {shownCount} of {draft.length} shown on front page
              </span>
              <div className="al-edit-toolbar__actions">
                <Button
                  variant="secondary"
                  onClick={() => setDraft((prev) => [...prev, newFeatureItem(prev.length)])}
                  disabled={draft.length >= FEATURE_LIMITS.maxFeatures}
                  disabledReason={`Use ${FEATURE_LIMITS.maxFeatures} features or fewer.`}
                >
                  + Add feature
                </Button>
                <Button variant="primary" onClick={handleSave} busy={saving}>
                  Save changes
                </Button>
                <Button variant="secondary" onClick={handleCancel} disabled={saving}>
                  Cancel
                </Button>
              </div>
            </div>
            {error ? (
              <div className="al-error" role="alert">
                <p className="al-error__message">{error}</p>
              </div>
            ) : null}
            <div className="al-mkt-stack">
              {draft.map((item, index) => (
                <Card
                  key={item.id}
                  as="section"
                  tone="marketing"
                  headingLevel={3}
                  className={cx(
                    "al-edit-card",
                    item.showOnFrontPage ? "al-edit-card--featured" : "al-edit-card--secondary",
                  )}
                >
                  <div className="al-edit-card__head">
                    {item.showOnFrontPage ? (
                      <span className="al-badge al-badge--ok">On front page</span>
                    ) : (
                      <span className="al-badge al-badge--neutral">Features page only</span>
                    )}
                    <div className="al-edit-card__actions">
                      <Button
                        variant="secondary"
                        onClick={() => moveItem(index, -1)}
                        disabled={index === 0}
                      >
                        Move up
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => moveItem(index, 1)}
                        disabled={index === draft.length - 1}
                      >
                        Move down
                      </Button>
                      <Button variant="destructive" onClick={() => setConfirmDeleteId(item.id)}>
                        Delete
                      </Button>
                    </div>
                  </div>
                  {itemErrors[item.id] ? (
                    <p className="al-field__error" role="alert">
                      {itemErrors[item.id]}
                    </p>
                  ) : null}
                  <div className="al-edit-fields">
                    <label className="al-field">
                      <span className="al-field__label">Heading</span>
                      <Input
                        value={item.title}
                        maxLength={FEATURE_LIMITS.titleMax}
                        onChange={(e) => updateItem(item.id, { title: e.target.value })}
                      />
                    </label>
                    <label className="al-field">
                      <span className="al-field__label">Short description</span>
                      <Textarea
                        value={item.description}
                        maxLength={FEATURE_LIMITS.descriptionMax}
                        onChange={(e) => updateItem(item.id, { description: e.target.value })}
                      />
                    </label>
                    <Checkbox
                      label="Display header and summary on front page"
                      checked={item.showOnFrontPage}
                      onChange={(e) => updateItem(item.id, { showOnFrontPage: e.target.checked })}
                    />
                    <label className="al-field">
                      <span className="al-field__label">Note (optional)</span>
                      <Input
                        value={item.note ?? ""}
                        maxLength={FEATURE_LIMITS.noteMax}
                        onChange={(e) =>
                          updateItem(item.id, { note: e.target.value || null })
                        }
                      />
                    </label>
                    <div className="al-edit-bullets">
                      <span className="al-field__label">Bullets</span>
                      <p className="al-edit-tip">{LINK_TIP}</p>
                      {item.bullets.map((bullet, bulletIndex) => (
                        <div key={bulletIndex} className="al-edit-row">
                          <Input
                            value={bullet}
                            maxLength={FEATURE_LIMITS.bulletMax}
                            aria-label={`Bullet ${bulletIndex + 1}`}
                            onChange={(e) => updateBullet(item.id, bulletIndex, e.target.value)}
                          />
                          <Button
                            variant="secondary"
                            onClick={() => moveBullet(item.id, bulletIndex, -1)}
                            disabled={bulletIndex === 0}
                          >
                            Up
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => moveBullet(item.id, bulletIndex, 1)}
                            disabled={bulletIndex === item.bullets.length - 1}
                          >
                            Down
                          </Button>
                          <Button
                            variant="destructive"
                            onClick={() => removeBullet(item.id, bulletIndex)}
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                      <div>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            updateItem(item.id, { bullets: [...item.bullets, ""] })
                          }
                          disabled={item.bullets.length >= FEATURE_LIMITS.maxBullets}
                          disabledReason={`Use ${FEATURE_LIMITS.maxBullets} bullets or fewer.`}
                        >
                          + Add bullet
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            <ConfirmDialog
              open={confirmDeleteId !== null}
              onClose={() => setConfirmDeleteId(null)}
              onConfirm={() => {
                if (confirmDeleteId) removeItem(confirmDeleteId);
                setConfirmDeleteId(null);
              }}
              title="Delete this feature?"
              description="The feature is removed from the draft. The change only goes live when you save."
              confirmLabel="Delete feature"
              destructive
            />
            <ConfirmDialog
              open={confirmDiscard}
              onClose={() => setConfirmDiscard(false)}
              onConfirm={() => {
                setConfirmDiscard(false);
                exitEditMode();
              }}
              title="Discard unsaved changes?"
              description="Your edits to the features list have not been saved yet."
              confirmLabel="Discard changes"
              destructive
            />
          </>
        ) : (
          <>
            {isAdmin ? (
              <div className="al-fp-admin-bar al-fp-admin-bar--page">
                <span className="al-badge al-badge--info">Admin view</span>
                <Button variant="secondary" onClick={enterEditMode}>
                  Edit features
                </Button>
              </div>
            ) : null}
            <MarketingHead
              title="What Actors Lines does"
              lead="A line-learning app for actors on Android. Bring your script, practise your part, and let the app read everyone else."
            />
            <div className="al-mkt-stack">
              {items.map((f) => (
                <div key={f.id} id={f.slug} className="al-anchor-target">
                  <Card as="section" tone="marketing" headingLevel={2} title={f.title}>
                    <p>
                      <RichText text={f.description} />
                    </p>
                    {f.bullets.length > 0 ? (
                      <ul className="al-mkt-list">
                        {f.bullets.map((b, i) => (
                          <li key={i}>
                            <RichText text={b} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {f.note ? (
                      <p className="al-mkt-note">
                        <RichText text={f.note} />
                      </p>
                    ) : null}
                  </Card>
                </div>
              ))}
              <Card as="section" tone="marketing" headingLevel={2} title="Want to try it?">
                <p>
                  Actors Lines is not on Google Play yet. You can apply to join the Android beta
                  programme. I review applications and invite accepted applicants to the beta
                  programme. Places are limited and applying does not guarantee one.
                </p>
                <LinkButton to="/beta">Apply to join the beta</LinkButton>
              </Card>
            </div>
          </>
        )}
      </div>
    </Container>
  );
}
