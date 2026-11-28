import assert from "node:assert/strict";
import test, { describe } from "node:test";
import {
  isAdminAal2Session,
  resolveTutorialsAdminAccess,
  parseYouTubeVideoId,
  validateTutorialFields,
} from "./tutorialsValidation.ts";

describe("parseYouTubeVideoId", () => {
  test("returns raw 11-char ID", () => {
    assert.strictEqual(parseYouTubeVideoId("PE52nhpydiI"), "PE52nhpydiI");
  });

  test("handles standard watch URLs", () => {
    assert.strictEqual(
      parseYouTubeVideoId("https://www.youtube.com/watch?v=PE52nhpydiI&t=10s"),
      "PE52nhpydiI",
    );
    assert.strictEqual(
      parseYouTubeVideoId("http://m.youtube.com/watch?v=PE52nhpydiI"),
      "PE52nhpydiI",
    );
    assert.strictEqual(
      parseYouTubeVideoId("https://music.youtube.com/watch?v=PE52nhpydiI"),
      "PE52nhpydiI",
    );
  });

  test("handles short URL", () => {
    assert.strictEqual(
      parseYouTubeVideoId("https://youtu.be/PE52nhpydiI?si=abc"),
      "PE52nhpydiI",
    );
  });

  test("handles Shorts URL", () => {
    assert.strictEqual(
      parseYouTubeVideoId("https://www.youtube.com/shorts/PE52nhpydiI"),
      "PE52nhpydiI",
    );
  });

  test("handles embed URL", () => {
    assert.strictEqual(
      parseYouTubeVideoId("https://www.youtube-nocookie.com/embed/PE52nhpydiI"),
      "PE52nhpydiI",
    );
  });

  test("rejects empty/whitespace", () => {
    assert.strictEqual(parseYouTubeVideoId(""), null);
    assert.strictEqual(parseYouTubeVideoId("   "), null);
  });

  test("rejects non-YouTube domains", () => {
    assert.strictEqual(parseYouTubeVideoId("https://vimeo.com/123456"), null);
    assert.strictEqual(parseYouTubeVideoId("https://evil.com/watch?v=PE52nhpydiI"), null);
    assert.strictEqual(parseYouTubeVideoId("javascript:alert(1)"), null);
    assert.strictEqual(parseYouTubeVideoId("data:text/html,<script>"), null);
  });

  test("rejects too-short/too-long IDs", () => {
    assert.strictEqual(parseYouTubeVideoId("abc"), null);
    assert.strictEqual(parseYouTubeVideoId("123456789012"), null);
  });
});

describe("validateTutorialFields", () => {
  test("valid input trims whitespace and normalizes video_id", () => {
    const input = {
      videoInput: " https://www.youtube.com/watch?v=PE52nhpydiI&t=10s ",
      title: "  Tutorial Title  ",
      description: "  This is a description  ",
      duration: "  2:45  ",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, true);
    if (result.valid) {
      assert.strictEqual(result.data.video_id, "PE52nhpydiI");
      assert.strictEqual(result.data.title, "Tutorial Title");
      assert.strictEqual(result.data.description, "This is a description");
      assert.strictEqual(result.data.duration, "2:45");
    }
  });

  test("allows empty description", () => {
    const input = {
      videoInput: "PE52nhpydiI",
      title: "Title",
      description: "",
      duration: "2:45",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, true);
    if (result.valid) {
      assert.strictEqual(result.data.description, "");
    }
  });

  test("rejects description > 500 chars", () => {
    const longDesc = "a".repeat(501);
    const input = {
      videoInput: "PE52nhpydiI",
      title: "Title",
      description: longDesc,
      duration: "2:45",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.description, "Description must be 500 characters or fewer.");
  });

  test("rejects empty title", () => {
    const input = {
      videoInput: "PE52nhpydiI",
      title: "",
      description: "Desc",
      duration: "2:45",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.title, "Title is required.");
  });

  test("rejects title > 120 chars", () => {
    const longTitle = "a".repeat(121);
    const input = {
      videoInput: "PE52nhpydiI",
      title: longTitle,
      description: "Desc",
      duration: "2:45",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.title, "Title must be 120 characters or fewer.");
  });

  test("rejects empty duration", () => {
    const input = {
      videoInput: "PE52nhpydiI",
      title: "Title",
      description: "Desc",
      duration: "",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.duration, "Use m:ss format, e.g. 2:45.");
  });

  test("rejects invalid duration formats", () => {
    const invalidDurations = ["99:99", "2:60", "abc"];
    for (const duration of invalidDurations) {
      const input = {
        videoInput: "PE52nhpydiI",
        title: "Title",
        description: "Desc",
        duration,
      };
      const result = validateTutorialFields(input);
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.errors.duration, "Use m:ss format, e.g. 2:45.");
    }
  });

  test("accepts valid duration formats", () => {
    const validDurations = ["2:45", "0:30", "1:10:05"];
    for (const duration of validDurations) {
      const input = {
        videoInput: "PE52nhpydiI",
        title: "Title",
        description: "Desc",
        duration,
      };
      const result = validateTutorialFields(input);
      assert.strictEqual(result.valid, true);
      if (result.valid) {
        assert.strictEqual(result.data.duration, duration);
      }
    }
  });

  test("rejects invalid videoInput with clear error message", () => {
    const input = {
      videoInput: "https://evil.com/watch?v=PE52nhpydiI",
      title: "Title",
      description: "Desc",
      duration: "2:45",
    };
    const result = validateTutorialFields(input);
    assert.strictEqual(result.valid, false);
    assert.strictEqual(result.errors.videoInput, "Enter a valid YouTube link or 11-character video ID.");
  });
});

describe("isAdminAal2Session", () => {
  test("returns true only for admin with aal2 and no MFA", () => {
    const result = isAdminAal2Session({
      profile: { role: "admin" },
      needsMfa: false,
      currentLevel: "aal2",
    });
    assert.strictEqual(result, true);
  });

  test("returns false when profile is null", () => {
    const result = isAdminAal2Session({
      profile: null,
      needsMfa: false,
      currentLevel: "aal2",
    });
    assert.strictEqual(result, false);
  });

  test("returns false when role is not admin", () => {
    const result = isAdminAal2Session({
      profile: { role: "user" },
      needsMfa: false,
      currentLevel: "aal2",
    });
    assert.strictEqual(result, false);
  });

  test("returns false when needsMfa is true", () => {
    const result = isAdminAal2Session({
      profile: { role: "admin" },
      needsMfa: true,
      currentLevel: "aal2",
    });
    assert.strictEqual(result, false);
  });

  test("returns false for trusted-device aal1 session", () => {
    const result = isAdminAal2Session({
      profile: { role: "admin" },
      needsMfa: false,
      currentLevel: "aal1",
    });
    assert.strictEqual(result, false);
  });

  test("returns false for null/undefined currentLevel", () => {
    const result1 = isAdminAal2Session({
      profile: { role: "admin" },
      needsMfa: false,
      currentLevel: null,
    });
    assert.strictEqual(result1, false);

    const result2 = isAdminAal2Session({
      profile: { role: "admin" },
      needsMfa: false,
      currentLevel: undefined,
    });
    assert.strictEqual(result2, false);
  });
});

describe("resolveTutorialsAdminAccess", () => {
  const admin = { role: "admin" };
  test("admin at aal2 gets admin", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: admin, needsMfa: false, currentLevel: "aal2", nextLevel: "aal2" }), "admin");
  });
  test("enrolled admin at aal1 (trusted device) gets stepup, not admin", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: admin, needsMfa: false, currentLevel: "aal1", nextLevel: "aal2" }), "stepup");
  });
  test("admin with no enrolled factor stays public", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: admin, needsMfa: false, currentLevel: "aal1", nextLevel: "aal1" }), "public");
  });
  test("unreadable level stays public (fail closed)", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: admin, needsMfa: false, currentLevel: undefined, nextLevel: undefined }), "public");
  });
  test("non-admin and signed-out never get stepup or admin", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: { role: "user" }, needsMfa: false, currentLevel: "aal1", nextLevel: "aal2" }), "public");
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: null, needsMfa: false, currentLevel: "aal1", nextLevel: "aal2" }), "public");
  });
  test("needsMfa true stays public", () => {
    assert.strictEqual(resolveTutorialsAdminAccess({ profile: admin, needsMfa: true, currentLevel: "aal1", nextLevel: "aal2" }), "public");
  });
});
