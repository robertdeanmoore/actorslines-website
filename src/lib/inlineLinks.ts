export type RichTextSegment =
  | { type: "text"; text: string }
  | { type: "internal"; text: string; to: string }
  | { type: "anchor"; text: string; href: string }
  | { type: "external"; text: string; href: string }
  | { type: "mailto"; text: string; href: string };

export type ClassifiedLink = {
  kind: "internal" | "anchor" | "external" | "mailto";
  href: string;
};

const ANCHOR_RE = /^#[A-Za-z0-9_-]+$/;
const MAILTO_RE = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function hasControlCharacters(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Classifies a raw href from `[link text](url)` syntax. Returns null for anything not on the
 * allow-list (javascript:, data:, http:, protocol-relative //, etc.) so callers can render the
 * raw text literally instead of a link.
 */
export function classifyLinkHref(rawUrl: string): ClassifiedLink | null {
  const href = rawUrl.trim();
  if (href.length === 0 || hasControlCharacters(href)) return null;

  if (href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\") && !/\s/.test(href)) {
    return { kind: "internal", href };
  }
  if (ANCHOR_RE.test(href)) {
    return { kind: "anchor", href };
  }
  if (href.startsWith("https://")) {
    try {
      const url = new URL(href);
      if (url.protocol === "https:") return { kind: "external", href };
    } catch {
      return null;
    }
    return null;
  }
  if (MAILTO_RE.test(href)) {
    return { kind: "mailto", href };
  }
  return null;
}

const LINK_RE = /\[([^\]]*)\]\(([^)]*)\)/g;

/**
 * Parses `[link text](url)` tokens. Safe URLs become link segments; disallowed ones (and empty
 * link text) stay as literal plain text. Adjacent plain-text segments are merged.
 */
export function parseInlineLinks(input: string): RichTextSegment[] {
  const segments: RichTextSegment[] = [];
  let cursor = 0;

  const pushText = (raw: string) => {
    if (raw.length === 0) return;
    const last = segments[segments.length - 1];
    if (last && last.type === "text") {
      last.text += raw;
      return;
    }
    segments.push({ type: "text", text: raw });
  };

  for (const match of input.matchAll(LINK_RE)) {
    const index = match.index ?? 0;
    if (index > cursor) pushText(input.slice(cursor, index));
    const [, rawText, rawUrl] = match;
    const classified = classifyLinkHref(rawUrl);
    if (classified && rawText.trim().length > 0) {
      if (classified.kind === "internal") {
        segments.push({ type: "internal", text: rawText, to: classified.href });
      } else {
        segments.push({ type: classified.kind, text: rawText, href: classified.href });
      }
    } else {
      pushText(match[0]);
    }
    cursor = index + match[0].length;
  }
  if (cursor < input.length) pushText(input.slice(cursor));

  return segments;
}
