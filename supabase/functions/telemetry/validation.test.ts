import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_SETTING_KEYS,
  clampOccurredAt,
  dedupeSettingRows,
  extractSettingsBaseline,
  selectAdmittedSettings,
  type SettingRow,
  validateSettingEntry,
} from "./validation.ts";

test("validateSettingEntry accepts valid allow-listed settings", () => {
  assert.deepEqual(validateSettingEntry("theme_mode", "DARK"), { key: "theme_mode", value: "DARK" });
  assert.deepEqual(validateSettingEntry("line_text_size", "16"), { key: "line_text_size", value: "16" });
  assert.deepEqual(validateSettingEntry("tts_speed", "1.2"), { key: "tts_speed", value: "1.2" });
  assert.deepEqual(validateSettingEntry("cue_pacing_ms", "-250"), { key: "cue_pacing_ms", value: "-250" });
  assert.deepEqual(
    validateSettingEntry("reveal_column_order", "FIRST_WORD,HIDDEN,FIRST_LETTERS,RANDOM,BLANK_ALL"),
    { key: "reveal_column_order", value: "FIRST_WORD,HIDDEN,FIRST_LETTERS,RANDOM,BLANK_ALL" },
  );
  assert.deepEqual(validateSettingEntry("kokoro_voice_selection", "STOCK_SID_10"), {
    key: "kokoro_voice_selection",
    value: "STOCK_SID_10",
  });
});

test("validateSettingEntry rejects unknown, excluded, or out-of-range values", () => {
  for (const [k, v] of [
    ["openrouter_api_key", "sk-or-123"],
    ["openrouter_model_id", "gpt-4"],
    ["word_recognition_overrides", "hamlet"],
    ["telemetry_install_id", "uuid"],
    ["telemetry_enabled", "true"],
    ["__proto__", "DARK"],
    ["constructor", "DARK"],
    ["theme_mode", "PURPLE"],
    ["line_text_size", "99"],
    ["tts_speed", "5.0"],
    ["kokoro_voice_selection", "STOCK_SID_11"],
    ["kokoro_voice_selection", "Hamlet"],
    ["reveal_column_order", "HIDDEN,HIDDEN,FIRST_LETTERS,RANDOM,BLANK_ALL"],
  ]) {
    assert.equal(validateSettingEntry(k, v), null, `expected rejection for ${k}=${v}`);
  }
});

test("extractSettingsBaseline filters invalid keys and coerces booleans/numbers", () => {
  const res = extractSettingsBaseline({
    theme_mode: "LIGHT",
    show_stage_directions: true,
    line_text_size: 18,
    openrouter_api_key: "secret",
    unknown_key: "foo",
    tts_speed: "9.9",
  });
  assert.deepEqual(res, [
    { key: "theme_mode", value: "LIGHT" },
    { key: "show_stage_directions", value: "true" },
    { key: "line_text_size", value: "18" },
  ]);
  assert.ok(Object.keys(ALLOWED_SETTING_KEYS).length >= 45);
});

test("clampOccurredAt accepts recent past/slight future and clamps out-of-bounds", () => {
  const now = Date.UTC(2026, 11, 15, 12, 0, 0);
  const twoMinFuture = now + 2 * 60 * 1000;
  const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
  const tenMinFuture = now + 10 * 60 * 1000;
  const fortyDaysAgo = now - 40 * 24 * 60 * 60 * 1000;

  assert.equal(clampOccurredAt(twoMinFuture, now), new Date(twoMinFuture).toISOString());
  assert.equal(clampOccurredAt(tenDaysAgo, now), new Date(tenDaysAgo).toISOString());
  assert.equal(clampOccurredAt(tenMinFuture, now), new Date(now).toISOString());
  assert.equal(clampOccurredAt(fortyDaysAgo, now), new Date(now).toISOString());
  assert.equal(clampOccurredAt(null, now), new Date(now).toISOString());
  assert.equal(clampOccurredAt(Number.NaN, now), new Date(now).toISOString());
});

test("dedupeSettingRows keeps latest occurred_at per (install_id, setting_key)", () => {
  const rows: SettingRow[] = [
    {
      install_id: "inst-1",
      setting_key: "theme_mode",
      setting_value: "DARK",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:05:00.000Z",
    },
    {
      install_id: "inst-1",
      setting_key: "theme_mode",
      setting_value: "LIGHT",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:01:00.000Z",
    },
    {
      install_id: "inst-1",
      setting_key: "line_text_size",
      setting_value: "16",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:02:00.000Z",
    },
    {
      install_id: "inst-2",
      setting_key: "theme_mode",
      setting_value: "PAPER",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:03:00.000Z",
    },
  ];
  assert.deepEqual(dedupeSettingRows(rows), [
    {
      install_id: "inst-1",
      setting_key: "theme_mode",
      setting_value: "DARK",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:05:00.000Z",
    },
    {
      install_id: "inst-1",
      setting_key: "line_text_size",
      setting_value: "16",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:02:00.000Z",
    },
    {
      install_id: "inst-2",
      setting_key: "theme_mode",
      setting_value: "PAPER",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:03:00.000Z",
    },
  ]);
});

test("selectAdmittedSettings excludes settings from events dropped past room", () => {
  const settingsPerEvent: SettingRow[][] = [
    [
      {
        install_id: "inst-1",
        setting_key: "theme_mode",
        setting_value: "LIGHT",
        app_version: "1.0",
        occurred_at: "2026-12-15T10:00:00.000Z",
      },
      {
        install_id: "inst-1",
        setting_key: "line_text_size",
        setting_value: "14",
        app_version: "1.0",
        occurred_at: "2026-12-15T10:00:00.000Z",
      },
    ],
    [],
    [
      {
        install_id: "inst-1",
        setting_key: "theme_mode",
        setting_value: "DARK",
        app_version: "1.0",
        occurred_at: "2026-12-15T10:05:00.000Z",
      },
    ],
  ];
  assert.deepEqual(selectAdmittedSettings(settingsPerEvent, 2), [
    {
      install_id: "inst-1",
      setting_key: "theme_mode",
      setting_value: "LIGHT",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:00:00.000Z",
    },
    {
      install_id: "inst-1",
      setting_key: "line_text_size",
      setting_value: "14",
      app_version: "1.0",
      occurred_at: "2026-12-15T10:00:00.000Z",
    },
  ]);
  assert.deepEqual(selectAdmittedSettings(settingsPerEvent, 0), []);
});

