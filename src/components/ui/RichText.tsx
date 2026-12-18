import { Fragment } from "react";
import { Link } from "react-router-dom";
import { parseInlineLinks } from "../../lib/inlineLinks";

/**
 * Renders text with safe `[link text](url)` inline links as React elements. No
 * dangerouslySetInnerHTML: disallowed schemes never become links, they render literally.
 */
export default function RichText({ text }: { text: string }) {
  const segments = parseInlineLinks(text);

  return (
    <>
      {segments.map((seg, i) => {
        switch (seg.type) {
          case "internal":
            return (
              <Link key={i} to={seg.to}>
                {seg.text}
              </Link>
            );
          case "anchor":
            return (
              <a key={i} href={seg.href}>
                {seg.text}
              </a>
            );
          case "external":
            return (
              <a key={i} href={seg.href} target="_blank" rel="noopener noreferrer">
                {seg.text}
              </a>
            );
          case "mailto":
            return (
              <a key={i} href={seg.href}>
                {seg.text}
              </a>
            );
          default:
            return <Fragment key={i}>{seg.text}</Fragment>;
        }
      })}
    </>
  );
}
