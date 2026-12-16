import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AUDIO_MAX_BYTES, captchaRequired, IMAGE_MAX_BYTES, isServerCall, kindLabel, parseKind,
  storagePathFor, triageRequestBucket, validateAttachments,
} from "./policy.ts";

test("captcha skipped only for admin on manual triage", () => {
  assert.equal(captchaRequired("triage-report", true), false);
});
test("captcha kept for non-admin triage and for submit, admin or not", () => {
  assert.equal(captchaRequired("triage-report", false), true);
  assert.equal(captchaRequired("submit-request", true), true);
  assert.equal(captchaRequired("submit-request", false), true);
});
test("triage bucket is per request", () => {
  assert.equal(triageRequestBucket(3), "triage-req:3");
  assert.notEqual(triageRequestBucket(3), triageRequestBucket(4));
});
test("kind defaults to enhancement when absent, accepts the two kinds, refuses anything else", () => {
  assert.equal(parseKind(undefined), "enhancement");
  assert.equal(parseKind(null), "enhancement");
  assert.equal(parseKind("support"), "support");
  assert.equal(parseKind("enhancement"), "enhancement");
  for (const bad of ["bogus", "", "Support", 1, true, {}, []]) assert.equal(parseKind(bad), null, String(bad));
});
test("kind labels", () => {
  assert.equal(kindLabel("support"), "Support");
  assert.equal(kindLabel("enhancement"), "Enhancement");
});

test("isServerCall: exact service key accepted", () => {
  assert.equal(isServerCall("Bearer sk-live-abc123", "sk-live-abc123"), true);
});
test("isServerCall: wrong key, same or different length, refused", () => {
  assert.equal(isServerCall("Bearer sk-live-abc124", "sk-live-abc123"), false);
  assert.equal(isServerCall("Bearer sk-live-abc12", "sk-live-abc123"), false);
  assert.equal(isServerCall("Bearer sk-live-abc1234", "sk-live-abc123"), false);
  assert.equal(isServerCall("Bearer sk-live-abc123sk-live-abc123", "sk-live-abc123"), false);
});
test("isServerCall: missing or empty header or key refused (fails closed)", () => {
  assert.equal(isServerCall(null, "k"), false);
  assert.equal(isServerCall(undefined, "k"), false);
  assert.equal(isServerCall("", "k"), false);
  assert.equal(isServerCall("Bearer ", "k"), false);
  assert.equal(isServerCall("Bearer ", ""), false);
  assert.equal(isServerCall("Bearer k", ""), false);
  assert.equal(isServerCall("Bearer k", undefined), false);
});
test("isServerCall: non-bearer schemes refused", () => {
  assert.equal(isServerCall("k", "k"), false);
  assert.equal(isServerCall("Basic k", "k"), false);
  assert.equal(isServerCall("bearer k", "k"), false);
  assert.equal(isServerCall("Token Bearer k", "k"), false);
});

test("validateAttachments: accepts empty/null, image<=5MB, audio<=10MB incl audio/webm", () => {
  assert.deepEqual(validateAttachments(undefined), { ok: true, value: [] });
  assert.deepEqual(validateAttachments(null), { ok: true, value: [] });
  assert.equal(validateAttachments([
    { kind: "image", mime: "image/png", size: IMAGE_MAX_BYTES },
    { kind: "audio", mime: "audio/webm", size: AUDIO_MAX_BYTES },
  ]).ok, true);
});

test("validateAttachments: rejects oversized, wrong kind, duplicate kind, bad mime", () => {
  assert.equal(validateAttachments([{ kind: "image", mime: "image/png", size: IMAGE_MAX_BYTES + 1 }]).ok, false);
  assert.equal(validateAttachments([{ kind: "audio", mime: "audio/webm", size: AUDIO_MAX_BYTES + 1 }]).ok, false);
  assert.equal(validateAttachments([{ kind: "audio", mime: "audio/wav", size: 100 }]).ok, false);
  assert.equal(validateAttachments([{ kind: "image", mime: "audio/webm", size: 100 }]).ok, false);
  assert.equal(validateAttachments([
    { kind: "audio", mime: "audio/mp4", size: 100 },
    { kind: "audio", mime: "audio/webm", size: 100 },
  ]).ok, false);
});

test("storagePathFor: builds request/{id}/{uuid}.{ext} including webm", () => {
  const uuid = "123e4567-e89b-42d3-a456-426614174000";
  assert.equal(storagePathFor(9, uuid, "audio/webm"), `request/9/${uuid}.webm`);
  assert.equal(storagePathFor(9, uuid, "audio/wav"), null);
  assert.equal(storagePathFor(0, uuid, "audio/webm"), null);
});
