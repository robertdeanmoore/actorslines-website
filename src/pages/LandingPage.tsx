import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import NotifyIphoneSection from "../components/NotifyIphoneSection";
import FrontPageSectionModal from "../components/frontpage/FrontPageSectionModal";
import DeviceFrame from "../components/ui/DeviceFrame";
import { FeatureSection } from "../components/ui/FeatureRow";
import { Container, Section } from "../components/ui/Layout";
import LinkButton from "../components/ui/LinkButton";
import ScreenshotPair, { scenesShot } from "../components/ui/ScreenshotPair";
import {
  cloneFrontPageDefaults,
  frontPageDefaults,
  type FrontPageContent,
  type FrontPageSectionKey,
} from "../content/frontPageDefaults";
import { fetchFrontPageFeatures } from "../lib/features";
import {
  deleteFrontPageAssets,
  fetchFrontPageContent,
  resetFrontPageSection,
  saveFrontPageSection,
  uploadFrontPageAsset,
} from "../lib/frontPage";
import { isNightTheme } from "../lib/theme";
import { resolveAdminAccess } from "../lib/tutorials";
import type { FeatureItem } from "../content/featuresDefaults";

type FrontPageFeatures = FeatureItem[];

const features = [
  ["Import any script", "Scan a paper script with your camera or import a PDF — Actors Lines reads it on your device and builds your scenes, characters and lines automatically."],
  ["Practise with a full cast", "Synthesised voices (or your own recordings) speak every other character's lines while you play your part. Your lines stay hidden until you say them."],
  ["Practice that adapts", "Read along, hide lines as you learn them, run cue-to-cue, loop tricky sections, and get accuracy scores on every line via on-device speech recognition."],
  ["Selftape mode", "Record cue lines in your own voice for self-tapes and practice runs — no internet needed, nothing leaves your phone."],
  ["Track your progress", "Accuracy heat-maps show exactly which lines and scenes need work, scene by scene, run by run."],
  ["Private by design", "Everything happens on your device. Your scripts are your business."],
] as const;

function getSectionAssetUrls(content: FrontPageContent, key: FrontPageSectionKey): string[] {
  if (key === "hero") return [content.hero.imageUrl];
  if (key === "screenshots") {
    return [content.screenshots.editShot.imageUrl, content.screenshots.practiceShot.imageUrl];
  }
  return [];
}

export default function LandingPage() {
  const { session, profile, loading: authLoading, needsMfa } = useAuth();
  const night = isNightTheme();

  const [content, setContent] = useState<FrontPageContent>(() => cloneFrontPageDefaults());
  const [frontPageFeatures, setFrontPageFeatures] = useState<FrontPageFeatures>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editingSection, setEditingSection] = useState<FrontPageSectionKey | null>(null);

  useEffect(() => {
    let active = true;
    void fetchFrontPageFeatures().then((loaded) => {
      if (active) setFrontPageFeatures(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!night) return;
    let active = true;
    void fetchFrontPageContent().then((loaded) => {
      if (active) setContent(loaded);
    });
    return () => {
      active = false;
    };
  }, [night]);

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

  async function handleSaveSection(
    key: FrontPageSectionKey,
    nextData: FrontPageContent[FrontPageSectionKey],
  ) {
    if (!profile) {
      throw new Error("Admin session required.");
    }
    const saved = await saveFrontPageSection(key, nextData, profile.id);
    setContent((prev) => ({ ...prev, [key]: saved }));
    setEditingSection(null);
  }

  async function handleResetSection(key: FrontPageSectionKey) {
    const oldUrls = getSectionAssetUrls(content, key);
    await resetFrontPageSection(key, oldUrls);
    const defaults = cloneFrontPageDefaults();
    setContent((prev) => ({ ...prev, [key]: defaults[key] }));
    setEditingSection(null);
  }

  const heroShot =
    content.hero.imageUrl === frontPageDefaults.hero.imageUrl
      ? { ...scenesShot, alt: content.hero.imageAlt }
      : {
          src: content.hero.imageUrl,
          width: content.hero.imageWidth ?? 864,
          height: content.hero.imageHeight ?? 1829,
          alt: content.hero.imageAlt,
        };

  return (
    <>
      {night ? (
        <>
          {isAdmin ? (
            <div className="al-fp-admin-bar">
              <span className="al-badge al-badge--info">Admin view</span>
            </div>
          ) : null}
          <section className="al-hero" aria-labelledby="hero-heading">
            <div className="al-hero__inner">
              {isAdmin ? (
                <div className="al-fp-section-head">
                  <button
                    type="button"
                    className="al-btn al-btn--secondary al-fp-edit-btn"
                    aria-label="Edit hero section"
                    onClick={() => setEditingSection("hero")}
                  >
                    Edit hero
                  </button>
                </div>
              ) : null}
              <h1 id="hero-heading" className="al-hero__title">
                {content.hero.titleMain}{" "}
                <span className="al-hero__accent">{content.hero.titleAccent}</span>
              </h1>
              <p className="al-hero__lead">{content.hero.lead}</p>
              <div className="al-hero__cta">
                {!session && <LinkButton to="/beta">Apply to join the beta</LinkButton>}
                {session ? (
                  <Link to="/kb" className="al-btn al-btn--primary">
                    Knowledge base
                  </Link>
                ) : (
                  <Link to="/login" className="al-btn al-btn--secondary">
                    Sign in
                  </Link>
                )}
              </div>
              {!session && (
                <p className="al-panel-text" style={{ margin: "1rem auto 0" }}>
                  The Android app is coming soon to Google Play.
                </p>
              )}
              <DeviceFrame shot={heroShot} priority />
            </div>
          </section>
        </>
      ) : (
        <section className="text-center pt-16 pb-8 mx-auto w-full max-w-5xl px-4">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-brand">
            Learn your lines. Your way.
          </h1>
          <p className="mt-4 text-lg text-gray-600 max-w-2xl mx-auto">
            Actors Lines is the on-device line-learning companion for actors — from a
            scanned script to a word-perfect performance, with a full synthetic cast
            in your pocket.
          </p>
          <div className="mt-8 flex justify-center gap-4">
            <Link
              to={session ? "/kb" : "/login"}
              className="px-6 py-3 rounded-lg border border-brand text-brand font-semibold hover:bg-gray-100"
            >
              {session ? "Knowledge base" : "Sign in"}
            </Link>
          </div>
        </section>
      )}

      {night ? (
        <>
          {frontPageFeatures.length > 0 ? (
            <Section>
              <FeatureSection
                title={content.bento.title}
                variant="bento"
                items={frontPageFeatures.map((f) => ({
                  title: f.title,
                  body: f.description,
                  to: `/features#${f.slug}`,
                  linkLabel: "Learn more →",
                }))}
              />
              <div className="al-notify__cta">
                <LinkButton to="/features" variant="secondary">
                  See all features
                </LinkButton>
              </div>
            </Section>
          ) : null}
          <Section
            eyebrow={content.screenshots.eyebrow}
            title={content.screenshots.title}
            id="screenshots"
          >
            {isAdmin ? (
              <div className="al-fp-section-head">
                <button
                  type="button"
                  className="al-btn al-btn--secondary al-fp-edit-btn"
                  aria-label="Edit screenshots section"
                  onClick={() => setEditingSection("screenshots")}
                >
                  Edit screenshots
                </button>
              </div>
            ) : null}
            <ScreenshotPair
              editShot={content.screenshots.editShot}
              practiceShot={content.screenshots.practiceShot}
            />
          </Section>
          <Section tone="surface" title={content.trust.title}>
            {isAdmin ? (
              <div className="al-fp-section-head">
                <button
                  type="button"
                  className="al-btn al-btn--secondary al-fp-edit-btn"
                  aria-label="Edit trust section"
                  onClick={() => setEditingSection("trust")}
                >
                  Edit trust
                </button>
              </div>
            ) : null}
            <ul className="al-trust">
              {content.trust.lines.map((line, i) => (
                <li key={i} className="al-trust__item">{line}</li>
              ))}
            </ul>
          </Section>
          <Section title={content.kb_promo.title}>
            {isAdmin ? (
              <div className="al-fp-section-head">
                <button
                  type="button"
                  className="al-btn al-btn--secondary al-fp-edit-btn"
                  aria-label="Edit knowledge base promo section"
                  onClick={() => setEditingSection("kb_promo")}
                >
                  Edit KB promo
                </button>
              </div>
            ) : null}
            <p className="al-panel-text">{content.kb_promo.body}</p>
            <div className="al-notify__cta">
              <LinkButton to="/kb" variant="secondary">Read the knowledge base</LinkButton>
            </div>
          </Section>
          <Section>
            <Container size="form">
              <NotifyIphoneSection />
            </Container>
          </Section>
          <Section className="al-cta-band">
            <h2 className="al-cta-band__title">
              {session ? "Start learning your lines" : "Coming soon to Google Play"}
            </h2>
            {!session && (
              <p className="al-panel-text" style={{ margin: "0.75rem auto 0" }}>
                Actors Lines is not on Google Play yet. You can apply for the Android beta programme. I review applications and invite accepted applicants. Places are limited.
              </p>
            )}
            <div className="al-cta-band__actions">
              {session ? (
                <LinkButton to="/board">Enhancement board</LinkButton>
              ) : (
                <>
                  <LinkButton to="/beta">Apply to join the beta</LinkButton>
                  <LinkButton to="/login" variant="secondary">Sign in</LinkButton>
                </>
              )}
            </div>
          </Section>
          {isAdmin && editingSection ? (
            <FrontPageSectionModal
              sectionKey={editingSection}
              initialData={content[editingSection]}
              onClose={() => setEditingSection(null)}
              onSave={handleSaveSection}
              onReset={handleResetSection}
              onUploadImage={uploadFrontPageAsset}
              onDeleteAssets={deleteFrontPageAssets}
            />
          ) : null}
        </>
      ) : (
        <div className="mx-auto w-full max-w-5xl px-4 py-8 space-y-16">
          <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(([title, body]) => (
              <div key={title} className="bg-white rounded-xl shadow-sm p-6">
                <h2 className="font-semibold text-brand">{title}</h2>
                <p className="mt-2 text-sm text-gray-600">{body}</p>
              </div>
            ))}
          </section>

          <section className="bg-white rounded-xl shadow-sm p-8 text-center">
            <h2 className="text-2xl font-bold text-brand">Help shape Actors Lines</h2>
            <p className="mt-3 text-gray-600 max-w-2xl mx-auto">
              Registered members get our line-learning knowledge base and a direct
              line to development: suggest enhancements, vote on other actors' ideas,
              and watch the best ones get built.
            </p>
          </section>

          <NotifyIphoneSection />
        </div>
      )}
    </>
  );
}
