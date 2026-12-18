import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import MarketingHead from "../components/marketing/MarketingHead";
import Callout from "../components/ui/Callout";
import { Badge } from "../components/ui/Badge";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import LinkButton from "../components/ui/LinkButton";
import { EmptyState, ErrorState, LoadingState, Skeleton } from "../components/ui/States";
import {
  bucketLetter,
  filterPlays,
  groupPlaysByLetter,
  type ClassicPlay,
  type ClassicsManifest,
} from "../lib/classicsSort";

const SUPPORT_EMAIL = "hello@actorslines.app";

const AZ_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

type LoadState = "loading" | "error" | "loaded";

function letterSlug(letter: string): string {
  return letter === "#" ? "num" : letter.toLowerCase();
}

function structureLabel(play: ClassicPlay): string | null {
  const acts = play.actCount ?? 0;
  const scenes = play.sceneCount ?? 0;
  if (acts > 0 && scenes > 0) {
    return `${acts} ${acts === 1 ? "act" : "acts"} · ${scenes} ${scenes === 1 ? "scene" : "scenes"}`;
  }
  if (scenes > 0) return `${scenes} ${scenes === 1 ? "scene" : "scenes"}`;
  return null;
}

function castLabel(play: ClassicPlay): string | null {
  const parts = play.characterCount ?? 0;
  return parts > 0 ? `${parts} ${parts === 1 ? "part" : "parts"}` : null;
}

export default function ClassicsPage() {
  const [plays, setPlays] = useState<ClassicPlay[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [query, setQuery] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((n) => n + 1), []);
  const clearFilter = useCallback(() => setQuery(""), []);

  useEffect(() => {
    const controller = new AbortController();
    setState("loading");

    void (async () => {
      try {
        const response = await fetch("/classics/manifest.json", { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as ClassicsManifest;
        if (!Array.isArray(data?.plays)) throw new Error("Malformed manifest");
        setPlays(data.plays);
        setState("loaded");
      } catch {
        if (controller.signal.aborted) return;
        setState("error");
      }
    })();

    return () => {
      controller.abort();
    };
  }, [reloadKey]);

  const filtered = useMemo(() => filterPlays(plays, query), [plays, query]);
  const groups = useMemo(() => groupPlaysByLetter(filtered), [filtered]);
  const hasNumBucket = useMemo(() => plays.some((play) => bucketLetter(play.title) === "#"), [plays]);
  const activeLetters = useMemo(() => new Set(filtered.map((play) => bucketLetter(play.title))), [filtered]);
  const letterEntries = useMemo(() => (hasNumBucket ? ["#", ...AZ_LETTERS] : AZ_LETTERS), [hasNumBucket]);

  return (
    <div className="al-mkt al-classics">
      <MarketingHead
        title="Free classic plays"
        lead="Public-domain scripts pre-formatted into scenes, characters and lines — ready for instant one-tap import in the Actors Lines Android app. No AI key or scanning needed."
      />

      {state === "loading" ? (
        <>
          <LoadingState label="Loading classic plays…" />
          <Skeleton lines={6} />
        </>
      ) : state === "error" ? (
        <ErrorState
          title="Could not load the classics catalogue"
          message="Please try again in a moment."
          onRetry={reload}
        />
      ) : (
        <>
          <Callout tone="tip" className="al-classics-callout" title={`${plays.length} plays ready to rehearse`}>
            Every play below is already parsed and checked. Open the Actors Lines app, tap Classics, pick a play, and
            start learning your lines straight away. Use Ctrl+F (or the filter below) to find a title or playwright.
          </Callout>

          <div className="al-classics-toolbar">
            <div className="al-classics-filter">
              <label htmlFor="classics-filter" className="al-sr-only">
                Filter plays by title or playwright
              </label>
              <input
                id="classics-filter"
                type="search"
                className="al-control"
                placeholder="Filter by title, playwright, or keyword…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query.length > 0 ? (
                <Button variant="secondary" onClick={clearFilter}>
                  Clear
                </Button>
              ) : null}
            </div>

            <p role="status" aria-live="polite" className="al-classics-count">
              {query.length === 0 ? (
                <>Showing all {plays.length} plays, A–Z</>
              ) : (
                <>
                  Showing {filtered.length} of {plays.length} plays
                  <Button variant="ghost" onClick={clearFilter}>
                    Show all
                  </Button>
                </>
              )}
            </p>

            {filtered.length > 0 ? (
              <nav aria-label="Jump to letter" className="al-classics-az">
                {letterEntries.map((letter) => {
                  const idSlug = letterSlug(letter);
                  return activeLetters.has(letter) ? (
                    <a key={letter} href={`#letter-${idSlug}`} className="al-classics-az__link">
                      {letter}
                    </a>
                  ) : (
                    <span key={letter} aria-disabled="true" className="al-classics-az__empty">
                      {letter}
                    </span>
                  );
                })}
              </nav>
            ) : null}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching plays"
              headingLevel={2}
              action={
                <Button variant="secondary" onClick={clearFilter}>
                  Show all plays
                </Button>
              }
            >
              No play matched &ldquo;{query.trim()}&rdquo;. Try a different title or playwright.
            </EmptyState>
          ) : (
            groups.map((group) => {
              const idSlug = letterSlug(group.letter);
              return (
                <section
                  key={group.letter}
                  id={`letter-${idSlug}`}
                  className="al-classics-group al-anchor-target"
                  aria-labelledby={`heading-letter-${idSlug}`}
                >
                  <h2 id={`heading-letter-${idSlug}`} className="al-classics-letter">
                    {group.letter}
                  </h2>
                  <ul className="al-classics-list">
                    {group.plays.map((play) => {
                      const structure = structureLabel(play);
                      const cast = castLabel(play);
                      return (
                        <li key={play.id} className="al-classics-row">
                          <div>
                            <div className="al-classics-row__titleline">
                              <h3 className="al-classics-row__title">{play.title}</h3>
                              {play.genre || play.era ? <Badge tone="lilac">{play.genre || play.era}</Badge> : null}
                            </div>
                            <p className="al-classics-row__byline">
                              {play.author}
                              {play.year ? (
                                <>
                                  {" "}
                                  <span aria-hidden="true">·</span> {play.year}
                                </>
                              ) : null}
                            </p>
                            {play.blurb ? <p className="al-classics-row__blurb">{play.blurb}</p> : null}
                          </div>
                          <dl className="al-classics-row__meta" aria-label="Play details">
                            {structure ? <dt className="al-sr-only">Structure</dt> : null}
                            {structure ? <dd>{structure}</dd> : null}
                            {cast ? <dt className="al-sr-only">Cast</dt> : null}
                            {cast ? <dd>{cast}</dd> : null}
                          </dl>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </>
      )}

      <div className="al-classics-cta">
        <Card as="section" tone="marketing" headingLevel={2} title="Import any play in one tap">
          <p>
            All of these plays are free to import inside the Actors Lines Android app — no scanning, no formatting, and
            no AI key needed. Actors Lines is in Android beta; apply below to join.
          </p>
          <div className="al-mkt-actions">
            <LinkButton to="/beta">Apply to join the beta</LinkButton>
            <Link to="/features">See how Actors Lines works</Link>
          </div>
        </Card>
      </div>

      <aside aria-label="Public domain and edition note" className="al-classics-pd">
        <strong>Public domain &amp; edition note:</strong> Every play in this catalogue is in the public domain
        worldwide under life-plus-70-years copyright terms (including any translation used). Texts are adapted from
        public-domain source editions, including Project Gutenberg, and pre-formatted for rehearsal in Actors Lines;
        Project Gutenberg is not affiliated with and does not endorse Actors Lines. Spot a typo, missing line, or
        attribution error? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </aside>
    </div>
  );
}
