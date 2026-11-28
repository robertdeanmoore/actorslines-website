import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import LiteYouTube, { VIDEO_PRIVACY_NOTE } from "../components/tutorials/LiteYouTube";
import TutorialSlotModal from "../components/tutorials/TutorialSlotModal";
import { ConfirmDialog } from "../components/ui/Modal";
import Button, { IconButton } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { useAuth } from "../auth/AuthContext";
import MfaStepUp from "../components/MfaStepUp";
import {
  resolveAdminAccess,
  clearTutorialSlot,
  fetchAllTutorialSlots,
  fetchPublicTutorials,
  swapTutorialSlots,
  toggleTutorialSlotActive,
  type TutorialSlot,
} from "../lib/tutorials";
import "../styles/tutorials.css";

type PageMode = "loading" | "public" | "stepup" | "admin";

export default function TutorialsPage() {
  const { profile, loading: authLoading, needsMfa, session } = useAuth();
  const [mode, setMode] = useState<PageMode>("loading");
  const [slots, setSlots] = useState<TutorialSlot[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [editingSlot, setEditingSlot] = useState<TutorialSlot | null>(null);
  const [clearingSlot, setClearingSlot] = useState<TutorialSlot | null>(null);

  const loadSlots = useCallback(async (nextMode: Exclude<PageMode, "loading">) => {
    setLoadError(null);
    try {
      const fetched = nextMode === "admin" ? await fetchAllTutorialSlots() : await fetchPublicTutorials();
      setSlots(fetched);
      setLoaded(true);
    } catch {
      setLoadError("Tutorial videos could not be loaded.");
      setLoaded(false);
    }
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Tutorials | Actors Lines";
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let current = true;
    setMode("loading");
    setLoaded(false);
    setLoadError(null);

    void (async () => {
      const access = await resolveAdminAccess(profile, needsMfa);
      if (!current) return;
      const admin = access === "admin";
      setMode(access);
      try {
        const fetched = admin ? await fetchAllTutorialSlots() : await fetchPublicTutorials();
        if (!current) return;
        setSlots(fetched);
        setLoaded(true);
      } catch {
        if (!current) return;
        setLoadError("Tutorial videos could not be loaded.");
        setLoaded(false);
      }
    })();
    return () => { current = false; };
  }, [authLoading, needsMfa, profile, reloadKey]);

  const isAdmin = mode === "admin";
  const populatedSlots = isAdmin ? slots.filter((slot) => slot.video_id !== null) : [];
  const emptySlots = isAdmin ? slots.filter((slot) => slot.video_id === null) : [];
  const activeCount = isAdmin
    ? populatedSlots.filter((slot) => slot.is_active).length
    : slots.length;
  const hiddenCount = isAdmin ? populatedSlots.length - activeCount : 0;

  useEffect(() => {
    if (!loaded || mode === "loading" || activeCount > 0) return;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => { document.head.removeChild(meta); };
  }, [activeCount, loaded, mode]);

  async function refresh() {
    if (mode === "admin" || mode === "public") await loadSlots(mode);
  }

  async function runAction(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await refresh();
    } catch {
      setActionError("That tutorial slot could not be updated. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const retry = () => { void loadSlots(mode === "admin" ? "admin" : "public"); };

  return (
    <div className="al-tut">
      <h1>Tutorials</h1>
      <p className="al-tut-lead">Short videos that show how to use Actors Lines.</p>

      {mode === "stepup" ? (
        <section className="al-tut-admin-bar" role="region" aria-label="Verify to edit tutorial videos">
          <h2>Verify your authenticator code to edit videos</h2>
          <MfaStepUp
            intro="You are signed in as an admin on a trusted device. Enter the 6-digit code from your authenticator app to edit tutorial videos."
            onDone={() => setReloadKey((k) => k + 1)}
          />
        </section>
      ) : null}

      {mode === "loading" || (!loaded && !loadError) ? (
        <p className="al-tut-loading" aria-busy="true">Loading tutorials…</p>
      ) : loadError ? (
        <div className="al-callout al-callout--error al-tut-error" role="alert">
          <p>{loadError}</p>
          <Button variant="secondary" onClick={retry}>Retry</Button>
        </div>
      ) : isAdmin ? (
        <>
          <section className="al-tut-admin-bar" role="region" aria-label="Tutorial slot management">
            <Badge tone="lilac">Admin view</Badge>
            <p>{populatedSlots.length} of 10 slots used · {activeCount} visible, {hiddenCount} hidden</p>
          </section>
          {actionError ? <div className="al-callout al-callout--error al-tut-error" role="alert">{actionError}</div> : null}
          {populatedSlots.length > 0 ? (
            <>
              <p className="al-tut-note">{VIDEO_PRIVACY_NOTE}</p>
              <ul className="al-tut-grid" role="list">
                {populatedSlots.map((slot) => (
                  <li key={slot.slot_number} className="al-tut-item al-tut-item--admin">
                    <div
                      className={`al-tut-card-inner${slot.is_active ? "" : " al-tut-card-inner--hidden"}`}
                      role="group"
                      aria-label={`Slot ${slot.slot_number}: ${slot.title}`}
                    >
                      <div className={`al-tut-card-media${slot.is_active ? "" : " al-tut-card-media--hidden"}`}>
                        <div className="al-tut-card-head">
                          <span>Slot {slot.slot_number}</span>
                          <Badge tone={slot.is_active ? "ok" : "warn"}>{slot.is_active ? "Visible" : "Hidden"}</Badge>
                        </div>
                        <LiteYouTube videoId={slot.video_id!} title={slot.title} vertical={true} />
                        <h2 className="al-tut-title">{slot.title}</h2>
                        <p className="al-tut-duration">{slot.duration}</p>
                        <p className="al-tut-desc">{slot.description}</p>
                      </div>
                      <div className="al-tut-card-actions">
                        <Button variant="secondary" className="al-tut-btn-compact" disabled={busy} onClick={() => setEditingSlot(slot)}>Edit</Button>
                        <Button
                          variant="ghost"
                          className="al-tut-btn-compact"
                          aria-label={`${slot.is_active ? "Hide" : "Show"} slot ${slot.slot_number}: ${slot.title}`}
                          disabled={busy}
                          onClick={() => void runAction(() => toggleTutorialSlotActive({ slotNumber: slot.slot_number, isActive: !slot.is_active, userId: session!.user.id }))}
                        >
                          {slot.is_active ? "Hide" : "Show"}
                        </Button>
                        <IconButton label={`Move slot ${slot.slot_number} up`} disabled={busy || slot.slot_number === 1} onClick={() => void runAction(() => swapTutorialSlots(slot.slot_number, slot.slot_number - 1))}>
                          <Chevron direction="up" />
                        </IconButton>
                        <IconButton label={`Move slot ${slot.slot_number} down`} disabled={busy || slot.slot_number === 10} onClick={() => void runAction(() => swapTutorialSlots(slot.slot_number, slot.slot_number + 1))}>
                          <Chevron direction="down" />
                        </IconButton>
                        <Button variant="ghost" className="al-tut-btn-compact al-tut-btn-danger" disabled={busy} onClick={() => setClearingSlot(slot)}>Clear</Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <section className="al-tut-empty-slots" aria-labelledby="al-tut-empty-slots-heading">
            <h2 className="al-tut-empty-slots__heading" id="al-tut-empty-slots-heading">Available slots ({emptySlots.length})</h2>
            <ul className="al-tut-empty-list" role="list">
              {emptySlots.map((slot) => (
                <li className="al-tut-empty-slot" key={slot.slot_number}>
                  <span>Slot {slot.slot_number}</span><Badge tone="neutral">Empty</Badge>
                  <Button variant="secondary" className="al-tut-btn-compact" disabled={busy} onClick={() => setEditingSlot(slot)}>Add video</Button>
                </li>
              ))}
            </ul>
          </section>
          {editingSlot && session ? (
            <TutorialSlotModal
              slot={editingSlot}
              userId={session.user.id}
              onClose={() => setEditingSlot(null)}
              onSaved={async () => { setEditingSlot(null); await refresh(); }}
            />
          ) : null}
          {clearingSlot ? (
            <ConfirmDialog
              open={true}
              onClose={() => setClearingSlot(null)}
              onConfirm={() => void runAction(async () => {
                await clearTutorialSlot({ slotNumber: clearingSlot.slot_number, userId: session!.user.id });
                setClearingSlot(null);
              })}
              title="Clear tutorial slot?"
              description={`Remove the video from slot ${clearingSlot.slot_number}?`}
              confirmLabel="Clear slot"
              cancelLabel="Cancel"
              destructive={true}
              busy={busy}
            />
          ) : null}
        </>
      ) : slots.length === 0 ? (
        <section className="al-tut-empty" aria-labelledby="al-tut-empty-heading">
          <h2 id="al-tut-empty-heading">Videos coming soon</h2>
          <p>We are making short tutorial videos. In the meantime the help articles cover the same ground.</p>
          <div className="al-tut-empty__actions"><Link to="/kb" className="al-btn al-btn--secondary">Browse help</Link></div>
        </section>
      ) : (
        <>
          <p className="al-tut-note">{VIDEO_PRIVACY_NOTE}</p>
          <ul className="al-tut-grid" role="list">
            {slots.map((slot) => (
              <li key={slot.slot_number} className="al-tut-item">
                <LiteYouTube videoId={slot.video_id!} title={slot.title} vertical={true} />
                <h2 className="al-tut-title">{slot.title}</h2>
                <p className="al-tut-duration">{slot.duration}</p>
                <p className="al-tut-desc">{slot.description}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Chevron({ direction }: { direction: "up" | "down" }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "up" ? "m5 12 5-5 5 5" : "m5 8 5 5 5-5"} />
    </svg>
  );
}
