import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  cloneFrontPageDefaults,
  frontPageDefaults,
} from "../content/frontPageDefaults.ts";
import {
  extractFrontPageAssetPaths,
  FRONT_PAGE_ASSET_PREFIX,
  mergeFrontPageRows,
} from "./frontPageHelpers.ts";

describe("cloneFrontPageDefaults", () => {
  test("returns a deep copy that does not mutate frontPageDefaults", () => {
    const cloned = cloneFrontPageDefaults();
    cloned.hero.titleMain = "Changed";
    cloned.bento.items[0].title = "Mutated item";
    cloned.bento.items.push({ title: "Extra", body: "Extra body" });
    cloned.screenshots.editShot.captionTitle = "Mutated caption";
    cloned.trust.lines[0] = "Mutated trust line";

    assert.equal(frontPageDefaults.hero.titleMain, "Learn your lines.");
    assert.equal(frontPageDefaults.bento.items[0].title, "Scan or import your script");
    assert.equal(frontPageDefaults.bento.items.length, 6);
    assert.equal(frontPageDefaults.screenshots.editShot.captionTitle, "Edit: build your script.");
    assert.notEqual(frontPageDefaults.trust.lines[0], "Mutated trust line");
  });
});

describe("extractFrontPageAssetPaths", () => {
  test("extracts relative storage paths matching FRONT_PAGE_ASSET_PREFIX", () => {
    const urls = [
      `${FRONT_PAGE_ASSET_PREFIX}hero-1700000000.webp`,
      `${FRONT_PAGE_ASSET_PREFIX}editShot-1700000001.png`,
      "/app-screenshots/al-scenes-864.webp",
      "https://example.com/other.webp",
    ];
    assert.deepEqual(extractFrontPageAssetPaths(urls), [
      "hero-1700000000.webp",
      "editShot-1700000001.png",
    ]);
  });

  test("rejects traversal, query strings, fragments, and empty paths", () => {
    const urls = [
      FRONT_PAGE_ASSET_PREFIX,
      `${FRONT_PAGE_ASSET_PREFIX}../secret.png`,
      `${FRONT_PAGE_ASSET_PREFIX}hero-123.png?v=1`,
      `${FRONT_PAGE_ASSET_PREFIX}hero-123.png#frag`,
    ];
    assert.deepEqual(extractFrontPageAssetPaths(urls), []);
  });

  test("supports custom prefix override", () => {
    const customPrefix = "https://custom.supabase.co/storage/v1/object/public/front-page-assets/";
    assert.deepEqual(
      extractFrontPageAssetPaths([`${customPrefix}practiceShot-42.jpg`], customPrefix),
      ["practiceShot-42.jpg"],
    );
  });
});

describe("mergeFrontPageRows", () => {
  test("falls back to cloned defaults on error or null rows", () => {
    const onError = mergeFrontPageRows(
      [{ section_key: "kb_promo", content: { title: "X", body: "Y" } }],
      new Error("network"),
    );
    assert.deepEqual(onError, frontPageDefaults);

    const onNull = mergeFrontPageRows(null);
    assert.deepEqual(onNull, frontPageDefaults);
    onNull.bento.items[0].title = "Mutated";
    assert.equal(frontPageDefaults.bento.items[0].title, "Scan or import your script");
  });

  test("falls back per section on invalid rows and ignores unknown section keys", () => {
    const merged = mergeFrontPageRows([
      { section_key: "hero", content: { titleMain: "" } },
      { section_key: "kb_promo", content: { title: "Custom KB", body: "Custom body." } },
      { section_key: "cta_band", content: { titleLoggedOut: "Ignored" } },
    ]);

    assert.equal(merged.hero.titleMain, frontPageDefaults.hero.titleMain);
    assert.equal(merged.kb_promo.title, "Custom KB");
    assert.equal(merged.kb_promo.body, "Custom body.");
    assert.equal("cta_band" in merged, false);
  });
});
