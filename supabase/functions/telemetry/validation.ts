// Strict server-side allow-list & timestamp clamping for Actors Lines telemetry ingest.
// Pure helpers (no Deno/Supabase imports) so they can be unit-tested with `node --test`.

const isBool = (v: string): boolean => v === "true" || v === "false";

const oneOf =
  (...allowed: string[]) =>
  (v: string): boolean =>
    allowed.includes(v);

const intRange =
  (min: number, max: number) =>
  (v: string): boolean => {
    if (!/^-?\d+$/.test(v)) return false;
    const n = Number(v);
    return Number.isSafeInteger(n) && n >= min && n <= max;
  };

const floatRange =
  (min: number, max: number) =>
  (v: string): boolean => {
    if (!/^-?\d+(?:\.\d+)?$/.test(v)) return false;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max;
  };

const REVEAL_MODES = new Set(["HIDDEN", "FIRST_WORD", "FIRST_LETTERS", "RANDOM", "BLANK_ALL"]);
function isRevealColumnOrder(v: string): boolean {
  const parts = v.split(",");
  if (parts.length !== REVEAL_MODES.size) return false;
  const seen = new Set(parts);
  if (seen.size !== REVEAL_MODES.size) return false;
  for (const p of seen) {
    if (!REVEAL_MODES.has(p)) return false;
  }
  return true;
}

const KOKORO_RE = /^(?:SYSTEM_DEFAULT|BLENDED|STOCK_SID_(?:[0-9]|10))$/;

export const ALLOWED_SETTING_KEYS: Record<string, (v: string) => boolean> = {
  // Core / Scene List / Display
  theme_mode: oneOf("SYSTEM", "LIGHT", "DARK"),
  paper_mode: oneOf("FOLLOW_THEME", "LIGHT", "DARK"),
  line_text_size: intRange(12, 22),
  script_font: oneOf(
    "LITERATA",
    "COURIER_PRIME",
    "EB_GARAMOND",
    "SOURCE_SERIF",
    "LORA",
    "PT_SERIF",
    "INTER",
    "OPEN_SANS",
    "SOURCE_SANS",
    "ATKINSON_HYPERLEGIBLE",
  ),
  open_to_last_play: isBool,
  scene_entry_mode: oneOf("EDIT", "RUN"),
  default_run_mode: oneOf("NONE", "LEARN", "PRACTICE", "REHEARSAL"),
  auto_start_voice_entry: isBool,
  check_for_updates_enabled: isBool,
  heatmap_view_range_type: oneOf("ALL_TIME", "LAST_24H", "LAST_7D", "LAST_4W", "OLDER_THAN"),

  // Practice Mode
  show_stage_directions: isBool,
  practice_cue_to_cue: isBool,
  practice_my_lines_only: isBool,
  practice_manual_mode: isBool,
  run_loop_mode: isBool,
  abbreviate_long_cue_lines: isBool,
  abbreviate_max_words: intRange(1, 200),
  remember_progress: isBool,
  include_skipped_lines: isBool,
  default_section_length: intRange(1, 100),
  default_non_character_section_length: intRange(10, 200),
  align_sections_across_modes: isBool,
  pause_resume_behaviour: oneOf("RESTART", "RESUME"),
  highlighter_colour: oneOf("YELLOW", "GREEN", "PINK", "BLUE"),
  highlighter_opacity: intRange(10, 100),
  random_words_shown_percent: intRange(10, 100),
  reveal_column_order: isRevealColumnOrder,
  accuracy_green_amber: intRange(0, 100),
  accuracy_amber_red: intRange(0, 100),

  // Play Mode / Run Modes
  practice_cue_trigger_mode: oneOf("TIMED", "SPEECH_TRIGGERED"),
  practice_speech_trigger_backstop_type: oneOf("STAGE_CLOCK", "TRAILING_SILENCE"),
  practice_stage_clock_padding_percent: intRange(0, 100),
  practice_incomplete_line_backstop: oneOf("TWO_SECONDS", "THREE_SECONDS", "OFF"),
  practice_speech_trigger_short_line_fallback: oneOf("HYBRID", "FIXED_TIME"),
  cue_pacing_ms: intRange(-1000, 1000),
  recall_timing_adjustment_percent: intRange(-50, 50),
  skip_sound: oneOf("TAP", "VOICE", "NONE"),
  selftape_mode: isBool,
  selftape_my_lines: isBool,
  play_recordings_in_runs: isBool,

  // Voice & Speech / Kokoro
  tts_speed: floatRange(0.5, 2.0),
  cache_synthesized_speech: isBool,
  voice_commands_enabled: isBool,
  prompt_word_count: intRange(1, 10),
  kokoro_voice_selection: (v: string) => KOKORO_RE.test(v),
  tts_model_installed: isBool,
  asr_model_installed: isBool,

  // AI & Experimental
  use_ai_refiner: isBool,
  use_ai_voice_commands: isBool,
  use_ai_memory_links: isBool,
};

export function validateSettingEntry(
  rawKey: unknown,
  rawValue: unknown,
): { key: string; value: string } | null {
  if (typeof rawKey !== "string" || typeof rawValue !== "string") return null;
  const key = rawKey.trim();
  const value = rawValue.trim();
  if (!key || !value || key.length > 64 || value.length > 64) return null;
  const validator = Object.prototype.hasOwnProperty.call(ALLOWED_SETTING_KEYS, key)
    ? ALLOWED_SETTING_KEYS[key]
    : undefined;
  if (!validator || !validator(value)) return null;
  return { key, value };
}

export function extractSettingsBaseline(
  params: unknown,
): Array<{ key: string; value: string }> {
  if (!params || typeof params !== "object" || Array.isArray(params)) return [];
  const out: Array<{ key: string; value: string }> = [];
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    const entry = validateSettingEntry(k, typeof v === "boolean" || typeof v === "number" ? String(v) : v);
    if (entry) out.push(entry);
  }
  return out;
}

const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_PAST_MS = 30 * 24 * 60 * 60 * 1000;

/** Clamps client occurredAt (epoch ms) to [now - 30d, now + 5m]; falls back to nowMs. */
export function clampOccurredAt(raw: unknown, nowMs = Date.now()): string {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return new Date(nowMs).toISOString();
  }
  if (raw > nowMs + MAX_FUTURE_MS || raw < nowMs - MAX_PAST_MS) {
    return new Date(nowMs).toISOString();
  }
  return new Date(raw).toISOString();
}

export interface SettingRow {
  install_id: string;
  setting_key: string;
  setting_value: string;
  app_version: string | null;
  occurred_at: string;
}

/** Deduplicates setting rows by (install_id, setting_key), keeping the latest occurred_at (ties keep later row). */
export function dedupeSettingRows<
  T extends { install_id: string; setting_key: string; occurred_at: string },
>(rows: readonly T[]): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    const k = `${row.install_id}\0${row.setting_key}`;
    const prev = byKey.get(k);
    if (!prev || Date.parse(row.occurred_at) >= Date.parse(prev.occurred_at)) {
      byKey.set(k, row);
    }
  }
  return Array.from(byKey.values());
}

/** Collects setting rows only from the `room` admitted events and deduplicates them. */
export function selectAdmittedSettings<
  T extends { install_id: string; setting_key: string; occurred_at: string },
>(settingsPerEvent: readonly (readonly T[])[], room: number): T[] {
  if (room <= 0) return [];
  return dedupeSettingRows(settingsPerEvent.slice(0, room).flat());
}

