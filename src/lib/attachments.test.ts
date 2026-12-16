import assert from "node:assert/strict";
import test from "node:test";
import {
  attachmentState,
  deviceSummary,
  formatBytes,
  normalizeAttachmentFile,
  summariseAttachments,
  type AttachmentRow,
} from "./attachments.ts";

function row(over: Partial<AttachmentRow> = {}): AttachmentRow {
  return {
    id: 1,
    request_id: 100,
    kind: "image",
    declared_mime: "image/png",
    declared_size: 2048,
    storage_path: "100/shot.png",
    status: "confirmed",
    created_at: "2026-11-27T00:00:00Z",
    confirmed_at: "2026-11-27T00:00:01Z",
    ...over,
  };
}

test("formatBytes boundaries", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(5242880), "5.0 MB");
  assert.equal(formatBytes(-1), "unknown");
  assert.equal(formatBytes(NaN), "unknown");
  assert.equal(formatBytes(Infinity), "unknown");
});

test("attachmentState maps each status", () => {
  assert.equal(attachmentState(row({ status: "confirmed" })), "viewable");
  assert.equal(attachmentState(row({ status: "pending" })), "incomplete");
  assert.equal(attachmentState(row({ status: "rejected" })), "rejected");
  assert.equal(attachmentState(row({ status: "expunged" })), "expunged");
});

test("summariseAttachments: expunged status -> expunged state, not the flag", () => {
  const s = summariseAttachments([row({ status: "expunged", expunged_at: "2026-12-01T10:00:00Z" })], true);
  assert.equal(s.incompleteFlag, false);
  assert.equal(s.headline, "1 attachment");
  assert.equal(s.items[0].state, "expunged");
});

test("normalizeAttachmentFile: MIME aliases", () => {
  assert.equal(normalizeAttachmentFile({ name: "a.m4a", type: "audio/x-m4a", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.m4a", type: "audio/m4a", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.m4a", type: "audio/mp4a-latm", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.m4a", type: "video/mp4", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.mp4", type: "video/mp4", size: 10 }, "audio").mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "clip.mp4", type: "video/mp4", size: 10 }).ok, false);
  assert.equal(normalizeAttachmentFile({ name: "a.mp3", type: "audio/mp3", size: 10 }).mime, "audio/mpeg");
  assert.equal(normalizeAttachmentFile({ name: "a.aac", type: "audio/x-aac", size: 10 }).mime, "audio/aac");
  assert.equal(normalizeAttachmentFile({ name: "a.ogg", type: "application/ogg", size: 10 }).mime, "audio/ogg");
  assert.equal(normalizeAttachmentFile({ name: "a.webm", type: "video/webm", size: 10 }).mime, "audio/webm");
});

test("normalizeAttachmentFile: all 5 stated audio formats normalize cleanly", () => {
  const cases = [
    { name: "voice.m4a", type: "audio/mp4", expected: "audio/mp4" },
    { name: "voice.aac", type: "audio/aac", expected: "audio/aac" },
    { name: "voice.ogg", type: "audio/ogg", expected: "audio/ogg" },
    { name: "voice.mp3", type: "audio/mpeg", expected: "audio/mpeg" },
    { name: "voice.webm", type: "audio/webm", expected: "audio/webm" },
  ];
  for (const c of cases) {
    const res = normalizeAttachmentFile({ name: c.name, type: c.type, size: 1024 }, "audio");
    assert.equal(res.ok, true, c.name);
    if (res.ok) {
      assert.equal(res.kind, "audio");
      assert.equal(res.mime, c.expected);
    }
  }
});

test("normalizeAttachmentFile: strips MIME parameters", () => {
  assert.equal(
    normalizeAttachmentFile({ name: "a.webm", type: "audio/webm;codecs=opus", size: 10 }).mime,
    "audio/webm",
  );
  assert.equal(
    normalizeAttachmentFile({ name: "a.jpg", type: "image/jpeg;charset=utf-8", size: 10 }).mime,
    "image/jpeg",
  );
});

test("normalizeAttachmentFile: empty MIME falls back to extension", () => {
  assert.equal(normalizeAttachmentFile({ name: "a.png", type: "", size: 10 }).mime, "image/png");
  assert.equal(normalizeAttachmentFile({ name: "a.JPG", type: "", size: 10 }).mime, "image/jpeg");
  assert.equal(normalizeAttachmentFile({ name: "a.jpeg", type: "", size: 10 }).mime, "image/jpeg");
  assert.equal(normalizeAttachmentFile({ name: "a.webp", type: "", size: 10 }).mime, "image/webp");
  assert.equal(normalizeAttachmentFile({ name: "a.m4a", type: "", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.mp4", type: "", size: 10 }).mime, "audio/mp4");
  assert.equal(normalizeAttachmentFile({ name: "a.aac", type: "", size: 10 }).mime, "audio/aac");
  assert.equal(normalizeAttachmentFile({ name: "a.ogg", type: "", size: 10 }).mime, "audio/ogg");
  assert.equal(normalizeAttachmentFile({ name: "a.oga", type: "", size: 10 }).mime, "audio/ogg");
  assert.equal(normalizeAttachmentFile({ name: "a.mp3", type: "", size: 10 }).mime, "audio/mpeg");
  assert.equal(normalizeAttachmentFile({ name: "a.webm", type: "", size: 10 }).mime, "audio/webm");
  assert.equal(normalizeAttachmentFile({ name: "a.txt", type: "", size: 10 }).ok, false);
});

test("normalizeAttachmentFile: empty file rejected", () => {
  assert.deepEqual(
    normalizeAttachmentFile({ name: "a.png", type: "image/png", size: 0 }),
    { ok: false, error: "File is empty." },
  );
  assert.deepEqual(
    normalizeAttachmentFile({ name: "a.m4a", type: "audio/mp4", size: -1 }),
    { ok: false, error: "File is empty." },
  );
});

test("normalizeAttachmentFile: unsupported MIME rejected", () => {
  assert.equal(normalizeAttachmentFile({ name: "a.wav", type: "audio/wav", size: 10 }).ok, false);
  assert.equal(normalizeAttachmentFile({ name: "a.flac", type: "audio/flac", size: 10 }).ok, false);
  assert.equal(normalizeAttachmentFile({ name: "a.gif", type: "image/gif", size: 10 }).ok, false);
});

test("normalizeAttachmentFile: size caps", () => {
  const okImage = normalizeAttachmentFile({ name: "a.png", type: "image/png", size: 5 * 1024 * 1024 });
  assert.equal(okImage.ok, true);
  const bigImage = normalizeAttachmentFile({ name: "a.png", type: "image/png", size: 5 * 1024 * 1024 + 1 });
  assert.equal(bigImage.ok, false);

  const okAudio = normalizeAttachmentFile({ name: "a.m4a", type: "audio/mp4", size: 10 * 1024 * 1024 });
  assert.equal(okAudio.ok, true);
  const bigAudio = normalizeAttachmentFile({ name: "a.m4a", type: "audio/mp4", size: 10 * 1024 * 1024 + 1 });
  assert.equal(bigAudio.ok, false);
});

test("summariseAttachments: empty with complete -> no attachments and no flag", () => {
  const s = summariseAttachments([], true);
  assert.equal(s.headline, "No attachments");
  assert.equal(s.incompleteFlag, false);
  assert.deepEqual(s.items, []);
});

test("summariseAttachments: empty with attachmentsComplete false -> flag", () => {
  const s = summariseAttachments([], false);
  assert.equal(s.headline, "Attachment upload incomplete");
  assert.equal(s.incompleteFlag, true);
});

test("summariseAttachments: one confirmed image -> 1 attachment", () => {
  const s = summariseAttachments([row()], true);
  assert.equal(s.headline, "1 attachment");
  assert.equal(s.incompleteFlag, false);
  assert.equal(s.items[0].label, "Screenshot");
  assert.equal(s.items[0].sizeLabel, "2.0 KB");
});

test("summariseAttachments: image and audio -> 2 attachments, image first even when audio listed first", () => {
  const s = summariseAttachments([
    row({ id: 2, kind: "audio", declared_mime: "audio/ogg", declared_size: 3145728 }),
    row({ id: 1, declared_size: 1024 }),
  ], true);
  assert.equal(s.headline, "2 attachments");
  assert.deepEqual(s.items.map((i) => i.id), [1, 2]);
  assert.deepEqual(s.items.map((i) => i.kind), ["image", "audio"]);
  assert.equal(s.items[1].label, "Audio recording");
  assert.equal(s.items[1].sizeLabel, "3.0 MB");
});

test("summariseAttachments: pending row sets the flag even when attachmentsComplete is true", () => {
  const s = summariseAttachments([row({ status: "pending" })], true);
  assert.equal(s.incompleteFlag, true);
  assert.equal(s.headline, "Attachment upload incomplete");
  assert.equal(s.items[0].state, "incomplete");
});

test("summariseAttachments: a rejected row alone does not set the flag", () => {
  const s = summariseAttachments([row({ status: "rejected" })], true);
  assert.equal(s.incompleteFlag, false);
  assert.equal(s.headline, "1 attachment");
  assert.equal(s.items[0].state, "rejected");
});

test("summariseAttachments: null and undefined attachmentsComplete with no rows -> no flag", () => {
  assert.equal(summariseAttachments([], null).incompleteFlag, false);
  assert.equal(summariseAttachments([], undefined).incompleteFlag, false);
  assert.equal(summariseAttachments([], null).headline, "No attachments");
});

test("summariseAttachments: labels and size labels", () => {
  const s = summariseAttachments([
    row({ id: 1, kind: "image", declared_size: 0 }),
    row({ id: 2, kind: "audio", declared_size: -5 }),
  ], true);
  assert.equal(s.items[0].label, "Screenshot");
  assert.equal(s.items[0].sizeLabel, "0 B");
  assert.equal(s.items[1].label, "Audio recording");
  assert.equal(s.items[1].sizeLabel, "unknown");
});

test("deviceSummary: web -> null", () => {
  assert.equal(deviceSummary({ source: "web", app_version: "4.9.0", device_model: "Pixel 7", android_sdk: 34 }), null);
});

test("deviceSummary: undefined source -> null", () => {
  assert.equal(deviceSummary({}), null);
  assert.equal(deviceSummary({ source: null }), null);
});

test("deviceSummary: app with all parts joins in order", () => {
  assert.equal(
    deviceSummary({ source: "app", app_version: "4.9.0", device_model: "Pixel 7", android_sdk: 34 }),
    "App 4.9.0 · Pixel 7 · Android API 34",
  );
});

test("deviceSummary: app with only version", () => {
  assert.equal(deviceSummary({ source: "app", app_version: "4.9.0" }), "App 4.9.0");
});

test("deviceSummary: app with blanks -> literal fallback", () => {
  assert.equal(deviceSummary({ source: "app" }), "Sent from the Android app");
  assert.equal(
    deviceSummary({ source: "app", app_version: "", device_model: "  ", android_sdk: null }),
    "Sent from the Android app",
  );
});

test("deviceSummary: whitespace-only device_model skipped", () => {
  assert.equal(
    deviceSummary({ source: "app", app_version: "4.9.0", device_model: "   ", android_sdk: 34 }),
    "App 4.9.0 · Android API 34",
  );
});
