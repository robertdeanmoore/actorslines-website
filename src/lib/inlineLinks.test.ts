import test from "node:test";
import assert from "node:assert/strict";
import { classifyLinkHref, parseInlineLinks } from "./inlineLinks.ts";

test("classifyLinkHref: internal paths", () => {
  assert.deepStrictEqual(classifyLinkHref("/features"), { kind: "internal", href: "/features" });
  assert.deepStrictEqual(classifyLinkHref(" /privacy "), { kind: "internal", href: "/privacy" });
  assert.deepStrictEqual(classifyLinkHref("/features#selftape"), {
    kind: "internal",
    href: "/features#selftape",
  });
});

test("classifyLinkHref: rejects protocol-relative URLs", () => {
  assert.equal(classifyLinkHref("//evil.com"), null);
  assert.equal(classifyLinkHref("//"), null);
});

test("classifyLinkHref: anchors", () => {
  assert.deepStrictEqual(classifyLinkHref("#selftape"), { kind: "anchor", href: "#selftape" });
  assert.deepStrictEqual(classifyLinkHref("#My_Section-2"), {
    kind: "anchor",
    href: "#My_Section-2",
  });
  assert.equal(classifyLinkHref("#"), null);
  assert.equal(classifyLinkHref("#has space"), null);
});

test("classifyLinkHref: external https only", () => {
  assert.deepStrictEqual(classifyLinkHref("https://example.com/page"), {
    kind: "external",
    href: "https://example.com/page",
  });
  assert.equal(classifyLinkHref("http://example.com"), null);
  assert.equal(classifyLinkHref("https://"), null);
});

test("classifyLinkHref: mailto", () => {
  assert.deepStrictEqual(classifyLinkHref("mailto:hello@actorslines.app"), {
    kind: "mailto",
    href: "mailto:hello@actorslines.app",
  });
  assert.deepStrictEqual(classifyLinkHref("MAILTO:hi@example.co.uk"), {
    kind: "mailto",
    href: "MAILTO:hi@example.co.uk",
  });
  assert.equal(classifyLinkHref("mailto:no-at-sign"), null);
  assert.equal(classifyLinkHref("mailto:a@b"), null);
});

test("classifyLinkHref: dangerous schemes rejected", () => {
  assert.equal(classifyLinkHref("javascript:alert(1)"), null);
  assert.equal(classifyLinkHref("data:text/html,<h1>hi</h1>"), null);
  assert.equal(classifyLinkHref("vbscript:msgbox"), null);
  assert.equal(classifyLinkHref("file:///etc/passwd"), null);
  assert.equal(classifyLinkHref(""), null);
  assert.equal(classifyLinkHref("   "), null);
  assert.equal(classifyLinkHref("hello world"), null);
});

test("classifyLinkHref: control characters rejected", () => {
  assert.equal(classifyLinkHref("/fe\u0000atures"), null);
  assert.equal(classifyLinkHref("https://example.com/\u001f"), null);
});

test("parseInlineLinks: plain text stays plain", () => {
  assert.deepStrictEqual(parseInlineLinks("Just a sentence."), [
    { type: "text", text: "Just a sentence." },
  ]);
});

test("parseInlineLinks: internal and anchor links", () => {
  assert.deepStrictEqual(parseInlineLinks("See [Selftape](#selftape) and [privacy](/privacy)."), [
    { type: "text", text: "See " },
    { type: "anchor", text: "Selftape", href: "#selftape" },
    { type: "text", text: " and " },
    { type: "internal", text: "privacy", to: "/privacy" },
    { type: "text", text: "." },
  ]);
});

test("parseInlineLinks: external and mailto links", () => {
  assert.deepStrictEqual(
    parseInlineLinks("[site](https://example.com) or [mail](mailto:hi@example.com)"),
    [
      { type: "external", text: "site", href: "https://example.com" },
      { type: "text", text: " or " },
      { type: "mailto", text: "mail", href: "mailto:hi@example.com" },
    ],
  );
});

test("parseInlineLinks: unsafe URLs render literally", () => {
  const raw = "[click](javascript:alert(1)) [next](//evil.com) [x](data:text/html,hi) [y](http://a.com)";
  const segments = parseInlineLinks(raw);
  assert.ok(segments.every((seg) => seg.type === "text"));
  assert.equal(segments.map((s) => (s.type === "text" ? s.text : "")).join(""), raw);
});

test("parseInlineLinks: empty link text renders literally", () => {
  const raw = "[](https://example.com)";
  const segments = parseInlineLinks(raw);
  assert.equal(segments.length, 1);
  assert.equal(segments[0].type, "text");
});

test("parseInlineLinks: adjacent links and merged text", () => {
  assert.deepStrictEqual(parseInlineLinks("[a](/a)[b](/b)"), [
    { type: "internal", text: "a", to: "/a" },
    { type: "internal", text: "b", to: "/b" },
  ]);
  assert.deepStrictEqual(parseInlineLinks("a [x](/x) [y](/y) z"), [
    { type: "text", text: "a " },
    { type: "internal", text: "x", to: "/x" },
    { type: "text", text: " " },
    { type: "internal", text: "y", to: "/y" },
    { type: "text", text: " z" },
  ]);
});

test("parseInlineLinks: unclosed brackets stay literal", () => {
  assert.deepStrictEqual(parseInlineLinks("look [here](/page"), [
    { type: "text", text: "look [here](/page" },
  ]);
});
