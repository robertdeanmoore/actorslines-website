import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  FRONT_PAGE_LIMITS,
  validateBentoContent,
  validateCtaBandContent,
  validateFrontPageImageUrl,
  validateHeroContent,
  validateImageUploadFile,
  validateKbPromoContent,
  validatePortraitAspect,
  validateScreenshotsContent,
  validateSectionContent,
  validateTrustContent,
} from "./frontPageValidation.ts";
import {
  frontPageDefaults,
  type FrontPageSectionKey,
} from "../content/frontPageDefaults.ts";

const SECTIONS: FrontPageSectionKey[] = [
  "hero",
  "bento",
  "screenshots",
  "trust",
  "kb_promo",
  "cta_band",
];

const repeat = (length: number, char = "a") => char.repeat(length);

const heroWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.hero,
  ...overrides,
});
const bentoWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.bento,
  ...overrides,
});
const screenshotsWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.screenshots,
  ...overrides,
});
const trustWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.trust,
  ...overrides,
});
const kbPromoWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.kb_promo,
  ...overrides,
});
const ctaBandWith = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  ...frontPageDefaults.cta_band,
  ...overrides,
});

describe("frontPageDefaults", () => {
  test("every section passes validateSectionContent", () => {
    for (const key of SECTIONS) {
      const result = validateSectionContent(key, frontPageDefaults[key]);
      assert.equal(result.valid, true, `${key} should validate: ${JSON.stringify(result)}`);
    }
  });

  test("each individual default validator passes", () => {
    assert.equal(validateHeroContent(frontPageDefaults.hero).valid, true);
    assert.equal(validateBentoContent(frontPageDefaults.bento).valid, true);
    assert.equal(validateScreenshotsContent(frontPageDefaults.screenshots).valid, true);
    assert.equal(validateTrustContent(frontPageDefaults.trust).valid, true);
    assert.equal(validateKbPromoContent(frontPageDefaults.kb_promo).valid, true);
    assert.equal(validateCtaBandContent(frontPageDefaults.cta_band).valid, true);
  });

  test("default alt texts sit within the 160-character cap", () => {
    assert.ok(frontPageDefaults.hero.imageAlt.length <= FRONT_PAGE_LIMITS.hero.imageAlt);
    assert.ok(
      frontPageDefaults.screenshots.editShot.imageAlt.length <=
        FRONT_PAGE_LIMITS.screenshots.imageAlt,
    );
    assert.ok(
      frontPageDefaults.screenshots.practiceShot.imageAlt.length <=
        FRONT_PAGE_LIMITS.screenshots.imageAlt,
    );
  });

  test("default hero image url is allowlisted", () => {
    assert.equal(validateFrontPageImageUrl(frontPageDefaults.hero.imageUrl), null);
    assert.equal(
      validateFrontPageImageUrl(frontPageDefaults.screenshots.editShot.imageUrl),
      null,
    );
    assert.equal(
      validateFrontPageImageUrl(frontPageDefaults.screenshots.practiceShot.imageUrl),
      null,
    );
  });

  test("default content preserves the current night-theme copy", () => {
    assert.equal(frontPageDefaults.hero.titleMain, "Learn your lines.");
    assert.equal(frontPageDefaults.hero.titleAccent, "Your way.");
    assert.equal(frontPageDefaults.bento.items.length, 6);
    assert.equal(frontPageDefaults.trust.lines.length, 3);
    assert.equal(frontPageDefaults.cta_band.titleLoggedOut, "Coming soon to Google Play");
    assert.equal(frontPageDefaults.cta_band.titleLoggedIn, "Start learning your lines");
  });
});

describe("validateHeroContent", () => {
  test("trims whitespace and normalizes the output", () => {
    const result = validateHeroContent(heroWith({ titleMain: "  Learn your lines.  " }));
    assert.equal(result.valid, true);
    if (result.valid) assert.equal(result.data.titleMain, "Learn your lines.");
  });

  test("titleMain length cap is 28", () => {
    assert.equal(validateHeroContent(heroWith({ titleMain: repeat(28) })).valid, true);
    assert.equal(validateHeroContent(heroWith({ titleMain: repeat(29) })).valid, false);
  });

  test("titleAccent length cap is 18", () => {
    assert.equal(validateHeroContent(heroWith({ titleAccent: repeat(18) })).valid, true);
    assert.equal(validateHeroContent(heroWith({ titleAccent: repeat(19) })).valid, false);
  });

  test("lead length cap is 180", () => {
    assert.equal(validateHeroContent(heroWith({ lead: repeat(180) })).valid, true);
    assert.equal(validateHeroContent(heroWith({ lead: repeat(181) })).valid, false);
  });

  test("imageAlt length cap is 160", () => {
    assert.equal(validateHeroContent(heroWith({ imageAlt: repeat(160) })).valid, true);
    assert.equal(validateHeroContent(heroWith({ imageAlt: repeat(161) })).valid, false);
  });

  test("rejects whitespace-only required fields", () => {
    for (const field of ["titleMain", "titleAccent", "lead", "imageAlt"]) {
      const result = validateHeroContent(heroWith({ [field]: "   " }));
      assert.equal(result.valid, false, `${field} should reject whitespace`);
    }
  });

  test("rejects control characters", () => {
    for (const field of ["titleMain", "titleAccent", "lead", "imageAlt"]) {
      const result = validateHeroContent(heroWith({ [field]: `bad\u0000value` }));
      assert.equal(result.valid, false);
      if (!result.valid) assert.match(result.fieldErrors?.[field] ?? "", /control/i);
    }
  });

  test("rejects a disallowed image url", () => {
    const result = validateHeroContent(heroWith({ imageUrl: "https://evil.com/x.png" }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.imageUrl);
  });

  test("reports per-field errors", () => {
    const result = validateHeroContent(heroWith({ titleMain: repeat(29), lead: "" }));
    assert.equal(result.valid, false);
    if (!result.valid) {
      assert.ok(result.fieldErrors?.titleMain);
      assert.ok(result.fieldErrors?.lead);
    }
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateHeroContent(value).valid, false);
    }
  });
});

describe("validateBentoContent", () => {
  test("title length cap is 50", () => {
    assert.equal(validateBentoContent(bentoWith({ title: repeat(50) })).valid, true);
    assert.equal(validateBentoContent(bentoWith({ title: repeat(51) })).valid, false);
  });

  test("accepts 1 and 12 items, rejects 0 and 13", () => {
    const item = frontPageDefaults.bento.items[0];
    assert.equal(validateBentoContent(bentoWith({ items: [item] })).valid, true);
    assert.equal(
      validateBentoContent(bentoWith({ items: Array.from({ length: 12 }, () => item) })).valid,
      true,
    );
    assert.equal(validateBentoContent(bentoWith({ items: [] })).valid, false);
    assert.equal(
      validateBentoContent(bentoWith({ items: Array.from({ length: 13 }, () => item) })).valid,
      false,
    );
  });

  test("item title cap is 40 and body cap is 140", () => {
    const base = frontPageDefaults.bento.items[0];
    assert.equal(validateBentoContent(bentoWith({ items: [{ ...base, title: repeat(40) }] })).valid, true);
    assert.equal(validateBentoContent(bentoWith({ items: [{ ...base, title: repeat(41) }] })).valid, false);
    assert.equal(validateBentoContent(bentoWith({ items: [{ ...base, body: repeat(140) }] })).valid, true);
    assert.equal(validateBentoContent(bentoWith({ items: [{ ...base, body: repeat(141) }] })).valid, false);
  });

  test("rejects a non-list items value", () => {
    const result = validateBentoContent(bentoWith({ items: "nope" }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.items);
  });

  test("rejects a non-object item", () => {
    const result = validateBentoContent(bentoWith({ items: ["nope"] }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.["items.0"]);
  });

  test("rejects control characters in an item body", () => {
    const base = frontPageDefaults.bento.items[0];
    const result = validateBentoContent(bentoWith({ items: [{ ...base, body: `x\u0007y` }] }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.["items.0.body"]);
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateBentoContent(value).valid, false);
    }
  });
});

describe("validateScreenshotsContent", () => {
  test("eyebrow cap is 30 and title cap is 50", () => {
    assert.equal(validateScreenshotsContent(screenshotsWith({ eyebrow: repeat(30) })).valid, true);
    assert.equal(validateScreenshotsContent(screenshotsWith({ eyebrow: repeat(31) })).valid, false);
    assert.equal(validateScreenshotsContent(screenshotsWith({ title: repeat(50) })).valid, true);
    assert.equal(validateScreenshotsContent(screenshotsWith({ title: repeat(51) })).valid, false);
  });

  test("slot caption and alt caps are enforced", () => {
    const base = frontPageDefaults.screenshots.editShot;
    const withSlot = (slot: Record<string, unknown>) =>
      screenshotsWith({ editShot: { ...base, ...slot } });

    assert.equal(validateScreenshotsContent(withSlot({ captionTitle: repeat(40) })).valid, true);
    assert.equal(validateScreenshotsContent(withSlot({ captionTitle: repeat(41) })).valid, false);
    assert.equal(validateScreenshotsContent(withSlot({ captionBody: repeat(160) })).valid, true);
    assert.equal(validateScreenshotsContent(withSlot({ captionBody: repeat(161) })).valid, false);
    assert.equal(validateScreenshotsContent(withSlot({ imageAlt: repeat(160) })).valid, true);
    assert.equal(validateScreenshotsContent(withSlot({ imageAlt: repeat(161) })).valid, false);
  });

  test("reports errors against editShot and practiceShot", () => {
    const result = validateScreenshotsContent(
      screenshotsWith({
        editShot: { ...frontPageDefaults.screenshots.editShot, imageUrl: "/nope/x.png" },
        practiceShot: { ...frontPageDefaults.screenshots.practiceShot, captionTitle: "" },
      }),
    );
    assert.equal(result.valid, false);
    if (!result.valid) {
      assert.ok(result.fieldErrors?.["editShot.imageUrl"]);
      assert.ok(result.fieldErrors?.["practiceShot.captionTitle"]);
    }
  });

  test("rejects a missing slot object", () => {
    const result = validateScreenshotsContent(screenshotsWith({ editShot: null }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.editShot);
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateScreenshotsContent(value).valid, false);
    }
  });
});

describe("validateTrustContent", () => {
  test("requires exactly three lines", () => {
    assert.equal(validateTrustContent(trustWith({ lines: ["a", "b", "c"] })).valid, true);
    assert.equal(validateTrustContent(trustWith({ lines: ["a", "b"] })).valid, false);
    assert.equal(validateTrustContent(trustWith({ lines: ["a", "b", "c", "d"] })).valid, false);
  });

  test("line cap is 180", () => {
    assert.equal(
      validateTrustContent(trustWith({ lines: [repeat(180), "b", "c"] })).valid,
      true,
    );
    assert.equal(
      validateTrustContent(trustWith({ lines: [repeat(181), "b", "c"] })).valid,
      false,
    );
  });

  test("rejects an empty line", () => {
    const result = validateTrustContent(trustWith({ lines: ["a", "   ", "c"] }));
    assert.equal(result.valid, false);
    if (!result.valid) assert.ok(result.fieldErrors?.["lines.1"]);
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateTrustContent(value).valid, false);
    }
  });
});

describe("validateKbPromoContent", () => {
  test("title cap is 50 and body cap is 240", () => {
    assert.equal(validateKbPromoContent(kbPromoWith({ title: repeat(50) })).valid, true);
    assert.equal(validateKbPromoContent(kbPromoWith({ title: repeat(51) })).valid, false);
    assert.equal(validateKbPromoContent(kbPromoWith({ body: repeat(240) })).valid, true);
    assert.equal(validateKbPromoContent(kbPromoWith({ body: repeat(241) })).valid, false);
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateKbPromoContent(value).valid, false);
    }
  });
});

describe("validateCtaBandContent", () => {
  test("title caps are 50 and body cap is 240", () => {
    assert.equal(validateCtaBandContent(ctaBandWith({ titleLoggedOut: repeat(50) })).valid, true);
    assert.equal(validateCtaBandContent(ctaBandWith({ titleLoggedOut: repeat(51) })).valid, false);
    assert.equal(validateCtaBandContent(ctaBandWith({ titleLoggedIn: repeat(50) })).valid, true);
    assert.equal(validateCtaBandContent(ctaBandWith({ titleLoggedIn: repeat(51) })).valid, false);
    assert.equal(validateCtaBandContent(ctaBandWith({ bodyLoggedOut: repeat(240) })).valid, true);
    assert.equal(validateCtaBandContent(ctaBandWith({ bodyLoggedOut: repeat(241) })).valid, false);
  });

  test("rejects non-object input", () => {
    for (const value of [null, undefined, 42, "text", []]) {
      assert.equal(validateCtaBandContent(value).valid, false);
    }
  });
});

describe("validateSectionContent", () => {
  test("dispatches to the matching validator", () => {
    for (const key of SECTIONS) {
      assert.equal(validateSectionContent(key, frontPageDefaults[key]).valid, true);
    }
  });

  test("returns a failure for a mismatched shape", () => {
    const result = validateSectionContent("hero", {});
    assert.equal(result.valid, false);
  });
});

describe("validateFrontPageImageUrl", () => {
  test("allows the three sanctioned sources", () => {
    assert.equal(validateFrontPageImageUrl("/app-screenshots/al-edit-864.webp"), null);
    assert.equal(validateFrontPageImageUrl("/app-screenshots/al-edit-540.png"), null);
    assert.equal(validateFrontPageImageUrl("/images/hero.jpg"), null);
    assert.equal(validateFrontPageImageUrl("/images/nested/hero.jpeg"), null);
    assert.equal(
      validateFrontPageImageUrl(
        "https://dicywovaxxuwnkidinpn.supabase.co/storage/v1/object/public/front-page-assets/2026/hero.webp",
      ),
      null,
    );
  });

  test("trims surrounding whitespace before checking", () => {
    assert.equal(validateFrontPageImageUrl("  /images/hero.png  "), null);
  });

  test("rejects everything else", () => {
    const rejected = [
      "",
      "   ",
      "http://example.com/a.png",
      "/app-screenshots/../../etc/passwd.png",
      "/images/../secret.png",
      "/app-screenshots/a.png?v=1",
      "/app-screenshots/a.png#fragment",
      "/other/a.png",
      "app-screenshots/a.png",
      "/images/a.svg",
      "/images/a",
      "/images/a.PNG",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "https://dicywovaxxuwnkidinpn.supabase.co/storage/v1/object/public/other/a.png",
      "https://evil.com/app-screenshots/a.png",
    ];
    for (const url of rejected) {
      assert.notEqual(validateFrontPageImageUrl(url), null, `should reject: ${url}`);
    }
  });

  test("rejects control characters", () => {
    assert.notEqual(validateFrontPageImageUrl("/images/a\u0000b.png"), null);
  });
});

describe("validateImageUploadFile", () => {
  const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0, 0]);
  const WEBP_BYTES = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);

  test("accepts valid PNG, JPEG and WebP files", () => {
    assert.equal(validateImageUploadFile({ name: "a.png", type: "image/png", size: 1000 }, PNG_BYTES), null);
    assert.equal(validateImageUploadFile({ name: "a.jpg", type: "image/jpeg", size: 1000 }, JPEG_BYTES), null);
    assert.equal(validateImageUploadFile({ name: "a.jpeg", type: "image/jpeg", size: 1000 }, JPEG_BYTES), null);
    assert.equal(validateImageUploadFile({ name: "a.webp", type: "image/webp", size: 1000 }, WEBP_BYTES), null);
  });

  test("treats the extension as case-insensitive", () => {
    assert.equal(validateImageUploadFile({ name: "A.PNG", type: "image/png", size: 10 }, PNG_BYTES), null);
  });

  test("rejects a disallowed extension", () => {
    assert.notEqual(validateImageUploadFile({ name: "a.gif", type: "image/gif", size: 10 }, PNG_BYTES), null);
  });

  test("rejects a disallowed MIME type", () => {
    assert.notEqual(validateImageUploadFile({ name: "a.png", type: "image/gif", size: 10 }, PNG_BYTES), null);
  });

  test("enforces the size bounds", () => {
    assert.notEqual(validateImageUploadFile({ name: "a.png", type: "image/png", size: 0 }, PNG_BYTES), null);
    assert.equal(
      validateImageUploadFile({ name: "a.png", type: "image/png", size: 2097152 }, PNG_BYTES),
      null,
    );
    assert.notEqual(
      validateImageUploadFile({ name: "a.png", type: "image/png", size: 2097153 }, PNG_BYTES),
      null,
    );
  });

  test("rejects a magic-byte mismatch for the declared type", () => {
    assert.notEqual(validateImageUploadFile({ name: "a.png", type: "image/png", size: 10 }, JPEG_BYTES), null);
    assert.notEqual(validateImageUploadFile({ name: "a.jpg", type: "image/jpeg", size: 10 }, PNG_BYTES), null);
    assert.notEqual(validateImageUploadFile({ name: "a.webp", type: "image/webp", size: 10 }, PNG_BYTES), null);
  });

  test("WebP requires both RIFF and WEBP markers", () => {
    const riffOnly = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.notEqual(validateImageUploadFile({ name: "a.webp", type: "image/webp", size: 10 }, riffOnly), null);
  });
});

describe("validatePortraitAspect", () => {
  test("accepts the natural 864x1829 screenshot ratio", () => {
    assert.equal(validatePortraitAspect(864, 1829), null);
  });

  test("enforces the 540-pixel minimum width", () => {
    assert.notEqual(validatePortraitAspect(539, 1000), null);
    assert.equal(validatePortraitAspect(540, 1000), null);
  });

  test("rejects landscape and square images", () => {
    assert.notEqual(validatePortraitAspect(1000, 1000), null);
    assert.notEqual(validatePortraitAspect(1000, 800), null);
  });

  test("enforces the 0.40 to 0.62 ratio window", () => {
    assert.equal(validatePortraitAspect(4000, 10000), null);
    assert.equal(validatePortraitAspect(6200, 10000), null);
    assert.notEqual(validatePortraitAspect(3900, 10000), null);
    assert.notEqual(validatePortraitAspect(6300, 10000), null);
  });

  test("rejects non-finite dimensions", () => {
    assert.notEqual(validatePortraitAspect(Number.NaN, 1000), null);
    assert.notEqual(validatePortraitAspect(1000, Number.POSITIVE_INFINITY), null);
  });
});
