import { useEffect, useState } from "react";
import MarketingHead from "../components/marketing/MarketingHead";
import { Accordion, AccordionItem } from "../components/ui/Accordion";
import Button from "../components/ui/Button";
import { Input, Textarea } from "../components/ui/Field";
import { Container } from "../components/ui/Layout";
import RichText from "../components/ui/RichText";
import { ConfirmDialog } from "../components/ui/Modal";
import { useAuth } from "../auth/AuthContext";
import { type FaqCategory, type FaqItem } from "../content/faqDefaults";
import { fetchFaq, saveFaq } from "../lib/faq";
import { canDeleteFaqCategory, FAQ_LIMITS } from "../lib/faqValidation";
import { resolveAdminAccess } from "../lib/tutorials";

const SUPPORT_EMAIL = "hello@actorslines.app";

const LINK_TIP = `Tip: Add clickable links using [link text](/page), [link text](https://example.com), or [email](mailto:${SUPPORT_EMAIL})`;

function newFaqItem(categoryId: string): FaqItem {
  return {
    id: `new-${crypto.randomUUID()}`,
    categoryId,
    question: "",
    answer: "",
    sortOrder: 0,
  };
}

function newFaqCategory(sortOrder: number): FaqCategory {
  return {
    id: `new-${crypto.randomUUID()}`,
    title: "",
    sortOrder,
    items: [],
  };
}

/** Splits an answer into paragraph blocks on double newlines. */
function answerParagraphs(answer: string): string[] {
  return answer
    .split(/\n\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export default function FaqPage() {
  const { profile, loading: authLoading, needsMfa } = useAuth();

  const [categories, setCategories] = useState<FaqCategory[] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<FaqCategory[]>([]);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedSectionId, setBlockedSectionId] = useState<string | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchFaq().then((loaded) => {
      if (active) setCategories(loaded);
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

  const cats = categories ?? [];

  function enterEditMode() {
    setDraft(
      cats.map((cat) => ({
        ...cat,
        items: cat.items.map((item) => ({ ...item })),
      })),
    );
    setError(null);
    setBlockedSectionId(null);
    setExpandedItemId(null);
    setEditing(true);
  }

  function exitEditMode() {
    setEditing(false);
    setDraft([]);
    setError(null);
    setBlockedSectionId(null);
    setExpandedItemId(null);
  }

  const dirty =
    editing &&
    JSON.stringify(draft) !==
      JSON.stringify(
        cats.map((cat) => ({ ...cat, items: cat.items.map((item) => ({ ...item })) })),
      );

  function updateSectionTitle(catId: string, title: string) {
    setDraft((prev) => prev.map((cat) => (cat.id === catId ? { ...cat, title } : cat)));
  }

  function moveSection(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function addSection() {
    setDraft((prev) => [...prev, newFaqCategory(prev.length)]);
  }

  function removeSection(catId: string) {
    setDraft((prev) => prev.filter((cat) => cat.id !== catId));
  }

  function addQuestion(catId: string) {
    const item = newFaqItem(catId);
    setDraft((prev) =>
      prev.map((cat) =>
        cat.id === catId ? { ...cat, items: [...cat.items, item] } : cat,
      ),
    );
    setExpandedItemId(item.id);
  }

  function updateItem(catId: string, itemId: string, patch: Partial<FaqItem>) {
    setDraft((prev) =>
      prev.map((cat) =>
        cat.id === catId
          ? { ...cat, items: cat.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)) }
          : cat,
      ),
    );
  }

  function moveItemWithin(catId: string, itemId: string, direction: -1 | 1) {
    setDraft((prev) =>
      prev.map((cat) => {
        if (cat.id !== catId) return cat;
        const index = cat.items.findIndex((item) => item.id === itemId);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= cat.items.length) return cat;
        const items = [...cat.items];
        [items[index], items[target]] = [items[target], items[index]];
        return { ...cat, items };
      }),
    );
  }

  function removeItem(catId: string, itemId: string) {
    setDraft((prev) =>
      prev.map((cat) =>
        cat.id === catId ? { ...cat, items: cat.items.filter((item) => item.id !== itemId) } : cat,
      ),
    );
  }

  /** Moves a question to the end of the target section immediately. */
  function moveItemToSection(fromCatId: string, itemId: string, toCatId: string) {
    if (fromCatId === toCatId) return;
    const item = draft
      .flatMap((cat) => cat.items)
      .find((entry) => entry.id === itemId);
    if (!item) return;
    setDraft((prev) =>
      prev
        .map((cat) =>
          cat.id === fromCatId
            ? { ...cat, items: cat.items.filter((entry) => entry.id !== itemId) }
            : cat,
        )
        .map((cat) =>
          cat.id === toCatId
            ? { ...cat, items: [...cat.items, { ...item, categoryId: toCatId }] }
            : cat,
        ),
    );
  }

  function handleDeleteSectionClick(cat: FaqCategory) {
    const guard = canDeleteFaqCategory(cat);
    if (!guard.allowed) {
      setBlockedSectionId(cat.id);
      return;
    }
    setConfirmDeleteSectionId(cat.id);
  }

  async function handleSave() {
    if (!profile) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveFaq(draft, cats, profile.id);
      setCategories(saved);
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

  return (
    <Container size="page">
      <div className="al-mkt">
        {editing ? (
          <>
            <div className="al-edit-toolbar">
              <span className="al-badge al-badge--info">Editing FAQ</span>
              <div className="al-edit-toolbar__actions">
                <Button variant="secondary" onClick={addSection}>
                  + Add section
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
            {draft.map((cat, catIndex) => (
              <section key={cat.id} className="al-mkt-group al-edit-section">
                <div className="al-edit-card al-edit-card--secondary">
                  <div className="al-edit-card__head">
                    <Input
                      value={cat.title}
                      maxLength={FAQ_LIMITS.categoryTitleMax}
                      aria-label="Section title"
                      placeholder="Section title"
                      onChange={(e) => updateSectionTitle(cat.id, e.target.value)}
                    />
                    <div className="al-edit-card__actions">
                      <Button
                        variant="secondary"
                        onClick={() => moveSection(catIndex, -1)}
                        disabled={catIndex === 0}
                      >
                        Move up
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => moveSection(catIndex, 1)}
                        disabled={catIndex === draft.length - 1}
                      >
                        Move down
                      </Button>
                      <Button variant="secondary" onClick={() => addQuestion(cat.id)}>
                        + Add question
                      </Button>
                      <Button variant="destructive" onClick={() => handleDeleteSectionClick(cat)}>
                        Delete section
                      </Button>
                    </div>
                  </div>
                  {blockedSectionId === cat.id ? (
                    <p className="al-field__error" role="alert">
                      {canDeleteFaqCategory(cat).reason}
                    </p>
                  ) : null}
                  <div className="al-edit-questions">
                    {cat.items.map((item, itemIndex) => (
                      <div key={item.id} className="al-edit-question">
                        <div className="al-edit-row al-edit-row--start">
                          <span className="al-edit-question__title">
                            {item.question.trim() || "(Untitled question)"}
                          </span>
                          <div className="al-edit-card__actions">
                            <Button
                              variant="secondary"
                              onClick={() =>
                                setExpandedItemId(expandedItemId === item.id ? null : item.id)
                              }
                            >
                              {expandedItemId === item.id ? "Close" : "Edit"}
                            </Button>
                            <Button
                              variant="secondary"
                              onClick={() => moveItemWithin(cat.id, item.id, -1)}
                              disabled={itemIndex === 0}
                            >
                              Move up
                            </Button>
                            <Button
                              variant="secondary"
                              onClick={() => moveItemWithin(cat.id, item.id, 1)}
                              disabled={itemIndex === cat.items.length - 1}
                            >
                              Move down
                            </Button>
                            <Button
                              variant="destructive"
                              onClick={() => setConfirmDeleteItemId(item.id)}
                            >
                              Delete
                            </Button>
                          </div>
                        </div>
                        {expandedItemId === item.id ? (
                          <div className="al-edit-fields">
                            <label className="al-field">
                              <span className="al-field__label">Question</span>
                              <Input
                                value={item.question}
                                maxLength={FAQ_LIMITS.questionMax}
                                onChange={(e) =>
                                  updateItem(cat.id, item.id, { question: e.target.value })
                                }
                              />
                            </label>
                            <p className="al-edit-tip">{LINK_TIP}</p>
                            <label className="al-field">
                              <span className="al-field__label">Answer</span>
                              <Textarea
                                value={item.answer}
                                maxLength={FAQ_LIMITS.answerMax}
                                onChange={(e) =>
                                  updateItem(cat.id, item.id, { answer: e.target.value })
                                }
                              />
                            </label>
                            <label className="al-field">
                              <span className="al-field__label">Move to section</span>
                              <select
                                className="al-control"
                                value={cat.id}
                                onChange={(e) =>
                                  moveItemToSection(cat.id, item.id, e.target.value)
                                }
                              >
                                {draft.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.title || "(Untitled section)"}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ))}
            <ConfirmDialog
              open={confirmDeleteSectionId !== null}
              onClose={() => setConfirmDeleteSectionId(null)}
              onConfirm={() => {
                if (confirmDeleteSectionId) removeSection(confirmDeleteSectionId);
                setConfirmDeleteSectionId(null);
              }}
              title="Delete this section?"
              description="The empty section is removed from the draft. The change only goes live when you save."
              confirmLabel="Delete section"
              destructive
            />
            <ConfirmDialog
              open={confirmDeleteItemId !== null}
              onClose={() => setConfirmDeleteItemId(null)}
              onConfirm={() => {
                if (!confirmDeleteItemId) return;
                const owner = draft.find((cat) =>
                  cat.items.some((item) => item.id === confirmDeleteItemId),
                );
                if (owner) removeItem(owner.id, confirmDeleteItemId);
                setConfirmDeleteItemId(null);
              }}
              title="Delete this question?"
              description="The question is removed from the draft. The change only goes live when you save."
              confirmLabel="Delete question"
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
              description="Your edits to the FAQ have not been saved yet."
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
                  Edit FAQ
                </Button>
              </div>
            ) : null}
            <MarketingHead title="Frequently asked questions" />
            {cats
              .filter((cat) => cat.items.length > 0 || isAdmin)
              .map((cat) => {
                const headingId = `al-faq-${cat.id}`;
                return (
                  <section key={cat.id} className="al-mkt-group" aria-labelledby={headingId}>
                    <h2 id={headingId}>{cat.title}</h2>
                    <Accordion>
                      {cat.items.map((item) => (
                        <AccordionItem key={item.id} summary={item.question}>
                          {answerParagraphs(item.answer).map((paragraph, i) => (
                            <p key={i}>
                              <RichText text={paragraph} />
                            </p>
                          ))}
                        </AccordionItem>
                      ))}
                    </Accordion>
                  </section>
                );
              })}
          </>
        )}
      </div>
    </Container>
  );
}
