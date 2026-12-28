import { useEffect, useRef, type PointerEvent, type TouchEvent } from "react";
import Button from "../ui/Button";
import { nextZoom } from "../../lib/scriptReview";

export type PageLink = { page_no: number; page: string | null; preview: string | null };

type Props = {
  pages: PageLink[];
  index: number;
  onIndex: (i: number) => void;
  zoom: number;
  onZoom: (z: number) => void;
  /** Pages with a scan warning, by page number. */
  flagged: Set<number>;
  onImageError: () => void;
};

/** Page list, one large page with zoom and pan, arrows and swipe. The picture is never stretched. */
export default function PageViewer({ pages, index, onIndex, zoom, onZoom, flagged, onImageError }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const page = pages[index];

  useEffect(() => {
    frame.current?.scrollTo({ top: 0, left: 0 });
  }, [index]);

  const go = (i: number) => onIndex(Math.min(Math.max(i, 0), pages.length - 1));

  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || zoom === 1) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
  };
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    e.currentTarget.scrollLeft = d.left - (e.clientX - d.x);
    e.currentTarget.scrollTop = d.top - (e.clientY - d.y);
  };
  const touchStart = (e: TouchEvent) => {
    swipe.current = e.touches.length === 1 && zoom === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const touchEnd = (e: TouchEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = e.changedTouches[0].clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - s.y)) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <div className="al-viewer">
      <ul className="al-viewer__list" aria-label="Pages">
        {pages.map((p, i) => (
          <li key={p.page_no}>
            <button type="button" className={`al-viewer__thumb${i === index ? " al-viewer__thumb--active" : ""}`}
              aria-current={i === index ? "true" : undefined} onClick={() => go(i)}>
              {p.preview && <img src={p.preview} alt="" onError={onImageError} />}
              <span>Page {p.page_no}{flagged.has(p.page_no) ? " ⚠ warning" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="al-viewer__main">
        <div ref={frame} className={`al-viewer__frame${zoom > 1 ? " al-viewer__frame--zoomed" : ""}`} tabIndex={0}
          role="region" aria-label={`Page ${index + 1} of ${pages.length}, scroll to pan`}
          onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }} onTouchStart={touchStart} onTouchEnd={touchEnd}>
          {page?.page
            ? <img src={page.page} alt={`Page ${index + 1} of ${pages.length}`} draggable={false} onError={onImageError}
              style={zoom > 1 ? { width: `${zoom * 100}%` } : undefined} />
            : <p className="p-4">This page picture is not available.</p>}
        </div>
        <div className="al-viewer__controls">
          <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous page">←</Button>
          <span className="tabular-nums" aria-live="polite">{index + 1} / {pages.length}</span>
          <Button variant="secondary" onClick={() => go(index + 1)} disabled={index >= pages.length - 1} aria-label="Next page">→</Button>
          <Button variant="secondary" onClick={() => onZoom(nextZoom(zoom))}>Zoom {Math.round(zoom * 100)}%</Button>
          <Button variant="ghost" onClick={() => onZoom(1)} disabled={zoom === 1}>Fit</Button>
        </div>
      </div>
    </div>
  );
}
