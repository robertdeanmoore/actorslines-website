import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { isNightTheme } from "../../lib/theme";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import { Badge } from "../../components/ui/Badge";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";

// Rows from the security-definer aggregate views / RPCs (admin-only) + the raw reports table.
type EventCount = { event_name: string; total: number; installs: number; last_seen: string };
type ValueCount = {
  event_name: string;
  item: string | null;
  value: string | null;
  total: number;
  installs: number;
  is_legacy?: boolean;
};
type SessionStats = {
  app_opens: number;
  active_installs: number;
  sessions: number;
  avg_duration_ms: number | null;
  max_duration_ms: number | null;
};
type VersionRow = { app_version: string };
type BreakdownRow = { app_version?: string; device_class?: string; installs: number; events: number };
type TelemetrySummary = {
  event_counts: EventCount[];
  value_counts: ValueCount[];
  session_stats: SessionStats;
  version_breakdown?: BreakdownRow[];
  device_breakdown?: BreakdownRow[];
};
type SettledSetting = { setting_key: string; setting_value: string; installs: number; total_devices: number };
type SettledRow = {
  key: string;
  devices: number;
  values: { value: string; installs: number }[];
  changes: number;
};
type ReportStatus = "new" | "triaged" | "resolved";
type Report = {
  id: number;
  install_id: string;
  kind: "ocr" | "speech";
  recognized_text: string | null;
  expected_text: string | null;
  engine: string | null;
  confidence: number | null;
  note: string | null;
  app_version: string | null;
  device_class: string | null;
  status: ReportStatus;
  received_at: string;
};

type DateRange = "7d" | "30d" | "90d" | "all";
type ReportFilter = "all" | ReportStatus;

const RANGE_LABELS: Record<DateRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

function formatDuration(ms: number | null): string {
  if (ms == null || ms <= 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function semverParts(v: string): number[] {
  return v.split(".").map((p) => parseInt(p, 10) || 0);
}

function versionGte(v: string, min: string): boolean {
  const a = semverParts(v);
  const b = semverParts(min);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

function rangeWindow(range: DateRange): { p_from: string | null; p_to: string | null } {
  if (range === "all") return { p_from: null, p_to: null };
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  return { p_from: new Date(Date.now() - days * 86_400_000).toISOString(), p_to: null };
}

function titleCase(key: string): string {
  return key
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

const FEATURE_LABELS: Record<string, string> = {
  practice: "Practice",
  learn: "Teach & Fill-in-Teach",
  line_review: "Line Review",
  script_analysis: "Script Analysis",
  scene_editor: "Edit",
  edit: "Edit",
  selftape_record: "Selftape",
  import_scene: "Import Scene",
  import_whole_play: "Import Whole Play",
  score_speech: "Score Speech",
  memory_links: "Memory Links",
  voice_commands: "Voice Commands",
};

// Legacy feature keys retired before the current telemetry naming (pre-4.5.2), plus is_legacy flags.
const LEGACY_FEATURE_KEYS = new Set(["rehearsal"]);

const SETTING_GROUPS: { id: string; label: string; keys: string[] }[] = [
  {
    id: "practice",
    label: "Practice Mode",
    keys: [
      "show_stage_directions",
      "practice_cue_to_cue",
      "practice_my_lines_only",
      "practice_manual_mode",
      "run_loop_mode",
      "abbreviate_long_cue_lines",
      "abbreviate_max_words",
      "remember_progress",
      "include_skipped_lines",
      "default_section_length",
      "default_non_character_section_length",
      "align_sections_across_modes",
      "pause_resume_behaviour",
      "highlighter_colour",
      "highlighter_opacity",
      "random_words_shown_percent",
      "reveal_column_order",
      "accuracy_green_amber",
      "accuracy_amber_red",
    ],
  },
  {
    id: "play",
    label: "Play Mode",
    keys: [
      "practice_cue_trigger_mode",
      "practice_speech_trigger_backstop_type",
      "practice_stage_clock_padding_percent",
      "practice_incomplete_line_backstop",
      "practice_speech_trigger_short_line_fallback",
      "cue_pacing_ms",
      "recall_timing_adjustment_percent",
      "skip_sound",
      "selftape_mode",
      "selftape_my_lines",
      "play_recordings_in_runs",
    ],
  },
  {
    id: "core",
    label: "Core / Scene List",
    keys: [
      "theme_mode",
      "paper_mode",
      "script_font",
      "line_text_size",
      "open_to_last_play",
      "scene_entry_mode",
      "default_run_mode",
      "auto_start_voice_entry",
      "check_for_updates_enabled",
      "heatmap_view_range_type",
    ],
  },
  {
    id: "voice",
    label: "Voice & Speech",
    keys: [
      "tts_speed",
      "cache_synthesized_speech",
      "voice_commands_enabled",
      "prompt_word_count",
      "kokoro_voice_selection",
      "tts_model_installed",
      "asr_model_installed",
    ],
  },
  {
    id: "ai",
    label: "AI",
    keys: ["use_ai_refiner", "use_ai_voice_commands", "use_ai_memory_links"],
  },
];

const SETTING_LABELS: Record<string, string> = {
  show_stage_directions: "Show stage directions",
  practice_cue_to_cue: "Cue-to-cue mode",
  practice_my_lines_only: "My lines only",
  practice_manual_mode: "Manual advance (vs auto run)",
  run_loop_mode: "Loop scene",
  abbreviate_long_cue_lines: "Shorten long cue lines",
  abbreviate_max_words: "Shorten long lines max words",
  remember_progress: "Remember my progress",
  include_skipped_lines: "Include skipped lines",
  default_section_length: "Default section length",
  default_non_character_section_length: "Section length (other characters)",
  align_sections_across_modes: "Align sections across modes",
  pause_resume_behaviour: "Pause & resume behaviour",
  highlighter_colour: "Highlighter colour",
  highlighter_opacity: "Highlighter opacity (%)",
  random_words_shown_percent: "Random words shown (%)",
  reveal_column_order: "Hide & reveal column order",
  accuracy_green_amber: "Accuracy green threshold (%)",
  accuracy_amber_red: "Accuracy amber threshold (%)",
  practice_cue_trigger_mode: "Cue advance mode",
  practice_speech_trigger_backstop_type: "Speech trigger backstop type",
  practice_stage_clock_padding_percent: "Stage clock extra time (%)",
  practice_incomplete_line_backstop: "Incomplete line backstop",
  practice_speech_trigger_short_line_fallback: "Short lines (1–2 words)",
  cue_pacing_ms: "Cue pace (ms)",
  recall_timing_adjustment_percent: "Recall timing adjustment (%)",
  skip_sound: "Sound when skipping lines",
  selftape_mode: "Selftape mode",
  selftape_my_lines: "Record my lines",
  play_recordings_in_runs: "Play recordings in runs",
  theme_mode: "App theme",
  paper_mode: "Script paper mode",
  script_font: "Script font",
  line_text_size: "Script text size (sp)",
  open_to_last_play: "Open to last play",
  scene_entry_mode: "Opening a play's scenes",
  default_run_mode: "Default run mode",
  auto_start_voice_entry: "Auto-start voice adding lines",
  check_for_updates_enabled: "Check for app updates",
  heatmap_view_range_type: "Heatmap view range",
  tts_speed: "Reading speed",
  cache_synthesized_speech: "Cache synthesized speech",
  voice_commands_enabled: "Listen for spoken commands",
  prompt_word_count: "Words read for a prompt",
  kokoro_voice_selection: "Character voice type (Kokoro)",
  tts_model_installed: "Kokoro neural model installed",
  asr_model_installed: "Zipformer transcribe model installed",
  use_ai_refiner: "On-device AI script refiner",
  use_ai_voice_commands: "On-device AI voice commands",
  use_ai_memory_links: "On-device AI memory links",
};

function settingLabel(key: string): string {
  return SETTING_LABELS[key] ?? titleCase(key);
}

function settingValueLabel(value: string): string {
  if (value === "true") return "On";
  if (value === "false") return "Off";
  return titleCase(value);
}

const ACTIVITY_TOOLTIP =
  "Total setting_changed events in this period. High count vs. device count means users frequently toggle or adjust this.";

export default function TelemetryPage() {
  const night = isNightTheme();

  const [counts, setCounts] = useState<EventCount[]>([]);
  const [values, setValues] = useState<ValueCount[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [sessions, setSessions] = useState<SessionStats | null>(null);
  const [versions, setVersions] = useState<string[]>([]);
  const [versionBreakdown, setVersionBreakdown] = useState<BreakdownRow[] | null>(null);
  const [deviceBreakdown, setDeviceBreakdown] = useState<BreakdownRow[] | null>(null);
  const [settled, setSettled] = useState<SettledRow[]>([]);

  const [range, setRange] = useState<DateRange>("30d");
  const [minVersion, setMinVersion] = useState<string>("");
  const [reportFilter, setReportFilter] = useState<ReportFilter>("all");
  const [settingsTab, setSettingsTab] = useState<string>("practice");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(r: DateRange, mv: string) {
    const first = loading;
    if (first) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const { p_from, p_to } = rangeWindow(r);
      const params = { p_min_version: mv === "" ? null : mv, p_from, p_to };

      const [sumRes, verRes, setRes] = await Promise.all([
        supabase.rpc("get_telemetry_summary", params),
        supabase.rpc("get_telemetry_versions"),
        supabase.rpc("get_settled_settings", params),
      ]);

      let repQuery = supabase
        .from("recognition_reports")
        .select("*")
        .order("received_at", { ascending: false })
        .limit(200);
      if (p_from) repQuery = repQuery.gte("received_at", p_from);
      if (p_to) repQuery = repQuery.lte("received_at", p_to);
      const repRes = await repQuery;
      if (repRes.error) throw new Error(repRes.error.message);
      const allReports = (repRes.data as Report[]) ?? [];
      const filteredReports = mv === "" ? allReports : allReports.filter((x) => x.app_version != null && versionGte(x.app_version, mv));

      let freshValues: ValueCount[] | null = null;
      if (!sumRes.error && sumRes.data) {
        const d = sumRes.data as TelemetrySummary;
        freshValues = d.value_counts ?? [];
        setCounts(d.event_counts ?? []);
        setValues(freshValues);
        setSessions(d.session_stats ?? null);
        setVersionBreakdown(d.version_breakdown ?? null);
        setDeviceBreakdown(d.device_breakdown ?? null);
      } else {
        // Graceful fallback: the RPC is not deployed yet — read the flat aggregate views.
        const [c, v, s] = await Promise.all([
          supabase.from("telemetry_event_counts").select("*"),
          supabase.from("telemetry_value_counts").select("*"),
          supabase.from("telemetry_session_stats").select("*").maybeSingle(),
        ]);
        if (c.error || v.error || s.error) {
          throw new Error(c.error?.message ?? v.error?.message ?? s.error?.message ?? "Unknown error");
        }
        freshValues = (v.data as ValueCount[]) ?? [];
        setCounts((c.data as EventCount[]) ?? []);
        setValues(freshValues);
        setSessions((s.data as SessionStats) ?? null);
        setVersionBreakdown(null);
        setDeviceBreakdown(null);
      }

      if (!verRes.error && verRes.data) {
        const uniq = Array.from(new Set((verRes.data as VersionRow[]).map((x) => x.app_version)));
        setVersions(uniq.sort((a, b) => compareVersions(b, a)));
      } else {
        const uniq = Array.from(
          new Set(allReports.map((x) => x.app_version).filter((x): x is string => Boolean(x))),
        );
        setVersions(uniq.sort((a, b) => compareVersions(b, a)));
      }

      if (!setRes.error && setRes.data) {
        setSettled(groupSettled((setRes.data as SettledSetting[]) ?? []));
      } else {
        // Fallback: approximate the settled distribution from raw setting_changed aggregates.
        setSettled(settledFromValueCounts(freshValues ?? values));
      }
      setReports(filteredReports);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void load(range, minVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, minVersion]);

  async function setStatus(id: number, status: ReportStatus) {
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    await supabase.from("recognition_reports").update({ status }).eq("id", id);
  }

  const totalEvents = counts.reduce((s, c) => s + c.total, 0);
  const activeDevices = sessions?.active_installs ?? Math.max(0, ...counts.map((c) => c.installs));
  const newReports = reports.filter((r) => r.status === "new").length;
  const filtersActive = range !== "30d" || minVersion !== "";

  const features = useMemo(
    () =>
      values
        .filter((v) => v.event_name === "feature_used" && v.item)
        .sort((a, b) => b.total - a.total),
    [values],
  );
  const currentFeatures = features.filter((f) => !f.is_legacy && !LEGACY_FEATURE_KEYS.has(f.item ?? ""));
  const legacyFeatures = features.filter((f) => f.is_legacy || LEGACY_FEATURE_KEYS.has(f.item ?? ""));

  const changesByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of values) {
      if (v.event_name === "setting_changed" && v.item) {
        m.set(v.item, (m.get(v.item) ?? 0) + v.total);
      }
    }
    return m;
  }, [values]);

  const settingsByKey = useMemo(() => {
    const m = new Map<string, SettledRow>();
    for (const row of settled) m.set(row.key, row);
    return m;
  }, [settled]);

  const settingsTabIds = useMemo(() => {
    const withData = new Set(settled.map((s) => s.key));
    const known = new Set(SETTING_GROUPS.flatMap((g) => g.keys));
    const hasOther = Array.from(withData).some((k) => !known.has(k));
    return hasOther ? [...SETTING_GROUPS.map((g) => g.id), "other"] : SETTING_GROUPS.map((g) => g.id);
  }, [settled]);

  function jumpToReports() {
    setReportFilter("new");
    document.getElementById("recognition-reports")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetFilters() {
    setRange("30d");
    setMinVersion("");
  }

  const shownReports = reportFilter === "all" ? reports : reports.filter((r) => r.status === reportFilter);

  const pageBody = (
    <PageBody
      loading={loading}
      refreshing={refreshing}
      error={error}
      hasData={totalEvents > 0 || reports.length > 0}
      filtersActive={filtersActive}
      onRetry={() => void load(range, minVersion)}
      onReset={resetFilters}
    >
      <KpiStrip
        night={night}
        activeDevices={activeDevices}
        totalEvents={totalEvents}
        totalSessions={sessions?.sessions ?? 0}
        appOpens={sessions?.app_opens ?? 0}
        avgDurationMs={sessions?.avg_duration_ms ?? null}
        maxDurationMs={sessions?.max_duration_ms ?? null}
        newReports={newReports}
        totalReports={reports.length}
        onPendingClick={jumpToReports}
      />
      <FeaturesCard night={night} features={currentFeatures} legacy={legacyFeatures} activeDevices={activeDevices} />
      <SettingsCard
        night={night}
        tab={settingsTab}
        onTab={setSettingsTab}
        tabIds={settingsTabIds}
        rows={settingsByKey}
        changes={changesByKey}
      />
      <DeviceBreakdownCard
        night={night}
        versionRows={versionBreakdown}
        deviceRows={deviceBreakdown}
        reports={reports}
      />
      <ReportsCard
        night={night}
        reports={shownReports}
        totalReports={reports.length}
        newReports={newReports}
        filter={reportFilter}
        onFilter={setReportFilter}
        onStatus={setStatus}
      />
    </PageBody>
  );

  const header = night ? (
    <div className="al-page-head">
      <h1 className="al-page-title">Usage telemetry</h1>
      <LinkButton to="/admin" variant="ghost">
        ← Request queue
      </LinkButton>
    </div>
  ) : (
    <div className="flex items-center gap-3">
      <h1 className="flex-1 text-2xl font-bold text-brand">Usage telemetry</h1>
      <Link to="/admin" className="text-sm text-brand hover:underline">
        ← Request queue
      </Link>
    </div>
  );

  const privacyNote = night ? (
    <p className="max-w-prose text-sm text-fg-muted">
      Anonymous, opt-in data from the app. No accounts, names, or script content — install ids are random
      and user-resettable. Recognition reports carry only the short snippet a user chose to send. See the{" "}
      <Link to="/privacy" className="al-back-link">
        privacy policy
      </Link>
      .
    </p>
  ) : (
    <p className="max-w-prose text-xs text-gray-500">
      Anonymous, opt-in data from the app. No accounts, names, or script content — install ids are random
      and user-resettable. Recognition reports carry only the short snippet a user chose to send. See the{" "}
      <Link to="/privacy" className="text-brand hover:underline">
        privacy policy
      </Link>
      .
    </p>
  );

  const filterBar = (
    <FilterBar
      night={night}
      disabled={loading}
      range={range}
      onRange={setRange}
      versions={versions}
      minVersion={minVersion}
      onMinVersion={setMinVersion}
      summary={`${RANGE_LABELS[range]}${minVersion ? ` · From v${minVersion}+` : ""} · ${activeDevices.toLocaleString()} active devices`}
      canReset={filtersActive}
      onReset={resetFilters}
    />
  );

  if (night) {
    return (
      <Container size="page" className="al-members space-y-6">
        {header}
        {privacyNote}
        {filterBar}
        {pageBody}
      </Container>
    );
  }
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {header}
      {privacyNote}
      {filterBar}
      {pageBody}
    </div>
  );
}

function compareVersions(a: string, b: string): number {
  const pa = semverParts(a);
  const pb = semverParts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function groupSettled(rows: SettledSetting[]): SettledRow[] {
  const byKey = new Map<string, SettledRow>();
  for (const r of rows) {
    if (!r.setting_key) continue;
    let entry = byKey.get(r.setting_key);
    if (!entry) {
      entry = { key: r.setting_key, devices: 0, values: [], changes: 0 };
      byKey.set(r.setting_key, entry);
    }
    entry.devices = Math.max(entry.devices, r.total_devices ?? 0);
    entry.values.push({ value: r.setting_value ?? "—", installs: r.installs ?? 0 });
  }
  for (const entry of byKey.values()) {
    entry.values.sort((a, b) => b.installs - a.installs);
  }
  return Array.from(byKey.values());
}

// Approximation used only when get_settled_settings is not deployed: distribute devices across the
// recorded setting_changed values (devices counted once per (key, value) pair).
function settledFromValueCounts(values: ValueCount[]): SettledRow[] {
  const byKey = new Map<string, SettledRow>();
  for (const v of values) {
    if (v.event_name !== "setting_changed" || !v.item) continue;
    let entry = byKey.get(v.item);
    if (!entry) {
      entry = { key: v.item, devices: 0, values: [], changes: 0 };
      byKey.set(v.item, entry);
    }
    entry.changes += v.total;
    if (v.value) entry.values.push({ value: v.value, installs: v.installs });
  }
  for (const entry of byKey.values()) {
    entry.values.sort((a, b) => b.installs - a.installs);
    entry.devices = Math.max(1, entry.values.reduce((s, x) => s + x.installs, 0));
  }
  return Array.from(byKey.values());
}

// ---------------------------------------------------------------------------
// Page body states (loading skeleton, refetch dim, error, empty)
// ---------------------------------------------------------------------------

function PageBody({
  loading,
  refreshing,
  error,
  hasData,
  filtersActive,
  onRetry,
  onReset,
  children,
}: {
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  hasData: boolean;
  filtersActive: boolean;
  onRetry: () => void;
  onReset: () => void;
  children: ReactNode;
}) {
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <Skeleton height="5.5rem" />
          <Skeleton height="5.5rem" />
          <Skeleton height="5.5rem" />
          <Skeleton height="5.5rem" />
        </div>
        <Skeleton lines={5} />
        <Skeleton lines={5} />
      </div>
    );
  }
  if (error) {
    return <ErrorState title="Could not load telemetry" message={error} onRetry={onRetry} />;
  }
  if (!hasData) {
    return filtersActive ? (
      <EmptyState
        title="No data for these filters"
        action={
          <Button variant="secondary" onClick={onReset}>
            Reset filters
          </Button>
        }
      >
        No telemetry events match the current date range and release floor. Try widening them.
      </EmptyState>
    ) : (
      <EmptyState title="No telemetry data yet">
        Opt-in anonymous data appears here once devices start sending events from the app.
      </EmptyState>
    );
  }
  return (
    <div
      className={
        refreshing ? "space-y-6 opacity-60 pointer-events-none transition-opacity" : "space-y-6 transition-opacity"
      }
    >
      <div aria-live="polite" role="status" className="sr-only">
        {refreshing ? "Updating…" : ""}
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section: Filter bar
// ---------------------------------------------------------------------------

function FilterBar({
  night,
  disabled,
  range,
  onRange,
  versions,
  minVersion,
  onMinVersion,
  summary,
  canReset,
  onReset,
}: {
  night: boolean;
  disabled: boolean;
  range: DateRange;
  onRange: (r: DateRange) => void;
  versions: string[];
  minVersion: string;
  onMinVersion: (v: string) => void;
  summary: string;
  canReset: boolean;
  onReset: () => void;
}) {
  const ranges: DateRange[] = ["7d", "30d", "90d", "all"];
  return (
    <div className={disabled ? "opacity-60 pointer-events-none" : undefined}>
      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Date range" className="flex flex-wrap items-center gap-1.5">
            {ranges.map((r) =>
              night ? (
                <button
                  key={r}
                  type="button"
                  className={`al-queue-seg min-h-[44px] px-3.5${range === r ? " al-queue-seg--active" : ""}`}
                  aria-pressed={range === r}
                  onClick={() => onRange(r)}
                >
                  {RANGE_LABELS[r]}
                </button>
              ) : (
                <button
                  key={r}
                  type="button"
                  className={`min-h-[44px] rounded-full px-3.5 text-sm font-medium transition-colors ${
                    range === r
                      ? "bg-brand text-white"
                      : "bg-white text-gray-600 shadow-sm border border-gray-200 hover:bg-gray-50"
                  }`}
                  aria-pressed={range === r}
                  onClick={() => onRange(r)}
                >
                  {RANGE_LABELS[r]}
                </button>
              ),
            )}
          </div>
          <select
            aria-label="From app release"
            value={minVersion}
            onChange={(e) => onMinVersion(e.target.value)}
            className={
              night
                ? "al-queue-chip min-h-[44px] rounded-xl px-3 text-sm bg-surface text-fg"
                : "min-h-[44px] rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700 shadow-sm"
            }
          >
            <option value="">All releases</option>
            {versions.map((v) => (
              <option key={v} value={v}>
                v{v}+
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-sm tabular-nums ${night ? "text-fg-muted" : "text-gray-500"}`}>
            Showing: {summary}
          </span>
          {canReset &&
            (night ? (
              <button type="button" className="al-queue-chip min-h-[44px]" onClick={onReset}>
                Reset
              </button>
            ) : (
              <button
                type="button"
                className="min-h-[44px] rounded-full px-3 text-sm font-medium text-brand hover:underline"
                onClick={onReset}
              >
                Reset
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section: KPI summary strip (4 cards preserving 6 metrics)
// ---------------------------------------------------------------------------

function KpiStrip({
  night,
  activeDevices,
  totalEvents,
  totalSessions,
  appOpens,
  avgDurationMs,
  maxDurationMs,
  newReports,
  totalReports,
  onPendingClick,
}: {
  night: boolean;
  activeDevices: number;
  totalEvents: number;
  totalSessions: number;
  appOpens: number;
  avgDurationMs: number | null;
  maxDurationMs: number | null;
  newReports: number;
  totalReports: number;
  onPendingClick: () => void;
}) {
  const pendingCard = night ? (
    <Card>
      <button type="button" onClick={onPendingClick} className="w-full text-left cursor-pointer">
        <KpiValue value={newReports.toLocaleString()} />
        <KpiSub night>
          <span className="inline-flex items-center gap-1.5">
            {newReports > 0 && <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-warn" />}
            Pending recognition reports
          </span>
          <span>
            {totalReports.toLocaleString()} total reports
          </span>
        </KpiSub>
      </button>
    </Card>
  ) : (
    <button
      type="button"
      onClick={onPendingClick}
      className="w-full text-left bg-white rounded-xl shadow-sm px-4 py-3 cursor-pointer hover:shadow"
    >
      <div className="text-2xl font-bold text-gray-900 tabular-nums">{newReports.toLocaleString()}</div>
      <div className="text-xs text-gray-500">
        <span className="inline-flex items-center gap-1.5">
          {newReports > 0 && <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-amber-500" />}
          Pending recognition reports
        </span>
        <span className="ml-1">· {totalReports.toLocaleString()} total reports</span>
      </div>
    </button>
  );

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <KpiCard
        night={night}
        value={activeDevices.toLocaleString()}
        label="Active devices"
        sub={`${totalEvents.toLocaleString()} events logged`}
      />
      <KpiCard
        night={night}
        value={totalSessions.toLocaleString()}
        label="Total sessions"
        sub={`${appOpens.toLocaleString()} app opens`}
      />
      <KpiCard
        night={night}
        value={formatDuration(avgDurationMs)}
        label="Avg session duration"
        sub={`Max ${formatDuration(maxDurationMs)}`}
      />
      {pendingCard}
    </div>
  );
}

function KpiCard({
  night,
  value,
  label,
  sub,
}: {
  night: boolean;
  value: string;
  label: string;
  sub: string;
}) {
  if (night) {
    return (
      <Card>
        <KpiValue value={value} />
        <KpiSub night>
          <span>{label}</span>
          <span>{sub}</span>
        </KpiSub>
      </Card>
    );
  }
  return (
    <div className="bg-white rounded-xl shadow-sm px-4 py-3">
      <div className="text-2xl font-bold text-gray-900 tabular-nums">{value}</div>
      <div className="text-xs text-gray-500">
        {label} · {sub}
      </div>
    </div>
  );
}

function KpiValue({ value }: { value: string }) {
  return <div className="text-2xl font-bold tabular-nums">{value}</div>;
}

function KpiSub({ night, children }: { night: boolean; children: ReactNode }) {
  return (
    <div className={`text-xs ${night ? "text-fg-muted" : "text-gray-500"} flex flex-col gap-0.5`}>{children}</div>
  );
}

// ---------------------------------------------------------------------------
// Section 1: Features used (+ legacy disclosure)
// ---------------------------------------------------------------------------

function FeaturesCard({
  night,
  features,
  legacy,
  activeDevices,
}: {
  night: boolean;
  features: ValueCount[];
  legacy: ValueCount[];
  activeDevices: number;
}) {
  const max = Math.max(...features.map((f) => f.total), 1);
  return (
    <Card as="article">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={sectionTitle(night)}>Features used</h2>
        <span className={`text-xs ${night ? "text-fg-muted" : "text-gray-400"}`}>
          Sorted by total uses · % of {activeDevices.toLocaleString()} active devices
        </span>
      </div>
      {features.length === 0 ? (
        <p className={`mt-3 text-sm ${night ? "text-fg-muted" : "text-gray-500"}`}>No data yet.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {features.map((f, i) => (
            <li key={i}>
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-32 shrink-0 min-w-0 truncate sm:w-44 text-sm font-medium ${
                    night ? "text-fg" : "text-gray-700"
                  }`}
                  title={f.item ?? undefined}
                >
                  {FEATURE_LABELS[f.item ?? ""] ?? titleCase(f.item ?? "—")}
                </div>
                <div
                  className={`h-3 flex-1 min-w-0 rounded-full overflow-hidden ${
                    night ? "bg-raised" : "bg-gray-100"
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                      night ? "" : "bg-brand"
                    }`}
                    style={night ? { width: `${Math.max(4, (f.total / max) * 100)}%`, background: "var(--accent)" } : { width: `${Math.max(4, (f.total / max) * 100)}%` }}
                  />
                </div>
                <div className={`w-28 shrink-0 text-right text-sm tabular-nums ${night ? "text-fg" : "text-gray-900"}`}>
                  {f.total.toLocaleString()} uses
                  <div className={`text-xs tabular-nums ${night ? "text-fg-muted" : "text-gray-500"}`}>
                    {activeDevices > 0 ? Math.round((f.installs / activeDevices) * 100) : 0}% of devices · n ={" "}
                    {f.installs}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {legacy.length > 0 && (
        <details className="mt-4">
          <summary
            className={`cursor-pointer text-sm ${night ? "text-fg-muted" : "text-gray-500"} hover:underline`}
          >
            Legacy features (pre-4.5.2) · {legacy.length} retired {legacy.length === 1 ? "feature" : "features"}
          </summary>
          <ul className="mt-2 space-y-1.5 border-t pt-2 text-sm">
            {legacy.map((f, i) => (
              <li key={i} className={`flex items-center justify-between gap-3 ${night ? "text-fg-muted" : "text-gray-500"}`}>
                <span>
                  {FEATURE_LABELS[f.item ?? ""] ?? titleCase(f.item ?? "—")}{" "}
                  <span className={night ? "text-fg-faint" : "text-gray-400"}>(retired v4.5.2)</span>
                </span>
                <span className="tabular-nums">
                  {f.total.toLocaleString()} uses · n = {f.installs}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Section 2: Preferred / settled settings (grouped by menu)
// ---------------------------------------------------------------------------

function SettingsCard({
  night,
  tab,
  onTab,
  tabIds,
  rows,
  changes,
}: {
  night: boolean;
  tab: string;
  onTab: (id: string) => void;
  tabIds: string[];
  rows: Map<string, SettledRow>;
  changes: Map<string, number>;
}) {
  const groups: { id: string; label: string; keys: string[] }[] = [
    ...SETTING_GROUPS,
    { id: "other", label: "Other", keys: [] },
  ];
  const keysWith = (g: { id: string; keys: string[] }) =>
    g.id === "other"
      ? Array.from(rows.keys()).filter((k) => !SETTING_GROUPS.some((sg) => sg.keys.includes(k)))
      : g.keys.filter((k) => rows.has(k));

  const activeGroup = groups.find((g) => g.id === tab) ?? groups[0];
  const activeKeys = keysWith(activeGroup);

  return (
    <Card as="article">
      <h2 className={sectionTitle(night)}>Preferred settings</h2>
      <p className={`mt-1 text-xs max-w-prose ${night ? "text-fg-muted" : "text-gray-500"}`}>
        What customers keep: the latest known value per active device, grouped by the app menu where each
        setting lives.
      </p>
      <div
        role="tablist"
        aria-label="Settings groups"
        className={`mt-3 flex gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] ${
          night ? "" : "pb-1"
        }`}
      >
        {groups
          .filter((g) => tabIds.includes(g.id))
          .map((g) => {
            const n = keysWith(g).length;
            const selected = tab === g.id;
            const className = night
              ? `al-queue-seg shrink-0 min-h-[44px] px-3.5${selected ? " al-queue-seg--active" : ""}`
              : `shrink-0 min-h-[44px] rounded-full px-3.5 text-sm font-medium transition-colors ${
                  selected
                    ? "bg-brand text-white"
                    : "bg-white text-gray-600 shadow-sm border border-gray-200 hover:bg-gray-50"
                }`;
            return (
              <button
                key={g.id}
                role="tab"
                aria-selected={selected}
                type="button"
                className={className}
                onClick={() => onTab(g.id)}
              >
                {g.label}
                {n > 0 ? ` (${n})` : ""}
              </button>
            );
          })}
      </div>
      <div role="tabpanel" aria-label={activeGroup.label}>
        {activeKeys.length === 0 ? (
          <p className={`mt-4 text-sm ${night ? "text-fg-muted" : "text-gray-500"}`}>
            No data yet for this release/range.
          </p>
        ) : (
          <ul className="mt-2">
            {activeKeys.map((key) => {
              const row = rows.get(key);
              if (!row) return null;
              return (
                <li key={key} className={`border-b py-3 last:border-b-0 ${night ? "border-fg/10" : "border-gray-100"}`}>
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className={`text-sm font-medium ${night ? "text-fg" : "text-gray-900"}`}>
                        {settingLabel(key)}
                      </span>
                      <span className={`flex items-center gap-2 text-xs ${night ? "text-fg-muted" : "text-gray-500"}`}>
                        <span className="tabular-nums">n = {row.devices} devices</span>
                        <span title={ACTIVITY_TOOLTIP}>
                          <ActivityBadge night={night} changes={changes.get(key) ?? row.changes} devices={row.devices} />
                        </span>
                      </span>
                    </div>
                    <DistributionBar night={night} row={row} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function ActivityBadge({
  night,
  changes,
  devices,
}: {
  night: boolean;
  changes: number;
  devices: number;
}) {
  const active = devices > 0 && changes >= 5 * devices;
  const label = `${active ? "Active" : "Low activity"} · ${changes.toLocaleString()} changes`;
  if (night) {
    return (
      <Badge tone={active ? "warn" : "neutral"}>
        <span className="whitespace-nowrap">{label}</span>
      </Badge>
    );
  }
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${
        active ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-600"
      }`}
    >
      {label}
    </span>
  );
}

// Stacked horizontal distribution bar + inline legend (accessible on both themes).
function DistributionBar({ night, row }: { night: boolean; row: SettledRow }) {
  const segments = useMemo(() => {
    const top = row.values.slice(0, 4);
    const rest = row.values.slice(4);
    const segs = top.map((v) => ({ label: settingValueLabel(v.value), installs: v.installs }));
    if (rest.length > 0) {
      segs.push({ label: "Other", installs: rest.reduce((s, v) => s + v.installs, 0) });
    }
    const total = Math.max(
      segs.reduce((s, v) => s + v.installs, 0),
      1,
    );
    return segs.map((s) => ({ ...s, pct: Math.round((s.installs / total) * 100) }));
  }, [row]);

  const fills: string[] = night
    ? ["var(--accent)", "var(--link)", "var(--ok)", "var(--info)", "var(--fg-faint)"]
    : ["bg-brand", "bg-blue-300", "bg-green-700", "bg-slate-500", "bg-gray-600"];
  const fillText: string[] = night
    ? ["var(--on-accent)", "var(--on-accent)", "var(--on-accent)", "var(--on-accent)", "var(--on-accent)"]
    : ["text-white", "text-gray-900", "text-white", "text-white", "text-white"];

  return (
    <div className="mt-2">
      <div
        className={`h-6 w-full rounded-full overflow-hidden flex ${night ? "bg-raised" : "bg-gray-100"}`}
        role="img"
        aria-label={segments.map((s) => `${s.label} ${s.pct}%`).join(", ")}
      >
        {segments.map((s, i) => (
          <div
            key={i}
            className={`flex items-center justify-center min-w-0 ${night ? "" : fills[i]}`}
            style={{ width: `${s.pct}%`, background: night ? fills[i] : undefined }}
          >
            {s.pct >= 14 && (
              <span
                className={`truncate px-1 text-[11px] font-semibold tabular-nums ${
                  night ? "" : fillText[i]
                }`}
                style={night ? { color: fillText[i] } : undefined}
              >
                {s.pct}%
              </span>
            )}
          </div>
        ))}
      </div>
      <div className={`mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs ${night ? "text-fg-muted" : "text-gray-500"}`}>
        {segments.map((s, i) => (
          <span key={i} className="inline-flex items-center gap-1.5 tabular-nums">
            <span
              aria-hidden="true"
              className={`inline-block h-2.5 w-2.5 rounded-full ${night ? "" : fills[i]}`}
              style={night ? { background: fills[i] } : undefined}
            />
            {s.label} {s.pct}% ({s.installs})
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section 3: Device & release breakdown + recognition reports
// ---------------------------------------------------------------------------

function DeviceBreakdownCard({
  night,
  versionRows,
  deviceRows,
  reports,
}: {
  night: boolean;
  versionRows: BreakdownRow[] | null;
  deviceRows: BreakdownRow[] | null;
  reports: Report[];
}) {
  const versions =
    versionRows && versionRows.length > 0
      ? versionRows.map((r) => ({ label: `v${r.app_version}`, installs: r.installs }))
      : countBy(reports, (r) => r.app_version).slice(0, 6);
  const devices =
    deviceRows && deviceRows.length > 0
      ? deviceRows.map((r) => ({ label: r.device_class ?? "—", installs: r.installs }))
      : countBy(reports, (r) => r.device_class).slice(0, 6);

  if (versions.length === 0 && devices.length === 0) return null;

  return (
    <Card as="article">
      <h2 className={sectionTitle(night)}>Devices & releases</h2>
      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <h3 className={`text-sm font-semibold ${night ? "text-fg" : "text-gray-900"}`}>Active releases</h3>
          <MiniBars night={night} rows={versions} emptyLabel="No release data yet." />
        </div>
        <div>
          <h3 className={`text-sm font-semibold ${night ? "text-fg" : "text-gray-900"}`}>Top device classes</h3>
          <MiniBars night={night} rows={devices} emptyLabel="No device data yet." />
        </div>
      </div>
    </Card>
  );
}

function countBy(reports: Report[], pick: (r: Report) => string | null) {
  const m = new Map<string, number>();
  for (const r of reports) {
    const k = pick(r);
    if (!k) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return Array.from(m.entries())
    .map(([label, installs]) => ({ label, installs }))
    .sort((a, b) => b.installs - a.installs);
}

function MiniBars({
  night,
  rows,
  emptyLabel,
}: {
  night: boolean;
  rows: { label: string; installs: number }[];
  emptyLabel: string;
}) {
  if (rows.length === 0) {
    return <p className={`mt-2 text-sm ${night ? "text-fg-muted" : "text-gray-500"}`}>{emptyLabel}</p>;
  }
  const max = Math.max(...rows.map((r) => r.installs), 1);
  return (
    <ul className="mt-2 space-y-1.5">
      {rows.map((r, i) => (
        <li key={i} className="flex items-center gap-2 min-w-0">
          <span className={`w-24 shrink-0 truncate text-xs ${night ? "text-fg-muted" : "text-gray-600"}`} title={r.label}>
            {r.label}
          </span>
          <span className={`h-2 flex-1 min-w-0 rounded-full ${night ? "bg-raised" : "bg-gray-100"}`}>
            <span
              className={`block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                night ? "" : "bg-brand"
              }`}
              style={{ width: `${Math.max(4, (r.installs / max) * 100)}%`, ...(night ? { background: "var(--accent)" } : {}) }}
            />
          </span>
          <span className={`w-20 shrink-0 text-right text-xs tabular-nums ${night ? "text-fg-muted" : "text-gray-500"}`}>
            {r.installs} {r.installs === 1 ? "device" : "devices"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ReportsCard({
  night,
  reports,
  totalReports,
  newReports,
  filter,
  onFilter,
  onStatus,
}: {
  night: boolean;
  reports: Report[];
  totalReports: number;
  newReports: number;
  filter: ReportFilter;
  onFilter: (f: ReportFilter) => void;
  onStatus: (id: number, status: ReportStatus) => void;
}) {
  const pills: { id: ReportFilter; label: string }[] = [
    { id: "all", label: `All (${totalReports})` },
    { id: "new", label: `New (${newReports})` },
    { id: "triaged", label: "Triaged" },
    { id: "resolved", label: "Resolved" },
  ];
  return (
    <Card as="article">
      <div id="recognition-reports" className="scroll-mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitle(night)}>
            Recognition reports{" "}
            <span className={`text-sm font-normal ${night ? "text-fg-muted" : "text-gray-400"}`}>
              ({totalReports})
            </span>
          </h2>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter reports by status">
          {pills.map((p) =>
            night ? (
              <button
                key={p.id}
                type="button"
                className={`al-queue-chip min-h-[44px]${filter === p.id ? " al-queue-chip--active" : ""}`}
                aria-pressed={filter === p.id}
                onClick={() => onFilter(p.id)}
              >
                {p.label}
              </button>
            ) : (
              <button
                key={p.id}
                type="button"
                className={`min-h-[44px] rounded-full px-3 text-sm font-medium transition-colors ${
                  filter === p.id
                    ? "bg-brand text-white"
                    : "bg-white text-gray-600 shadow-sm border border-gray-200 hover:bg-gray-50"
                }`}
                aria-pressed={filter === p.id}
                onClick={() => onFilter(p.id)}
              >
                {p.label}
              </button>
            ),
          )}
        </div>
        <div className="mt-3 space-y-3">
          {reports.length === 0 && (
            <p className={`text-sm ${night ? "text-fg-muted" : "text-gray-500"}`}>
              {filter === "new"
                ? "No new recognition reports — all caught up."
                : `No ${filter === "all" ? "" : filter + " "}reports in this range.`}
            </p>
          )}
          {reports.map((r) => (
            <ReportCard key={r.id} report={r} onStatus={onStatus} night={night} />
          ))}
        </div>
      </div>
    </Card>
  );
}

function sectionTitle(night: boolean): string {
  return night ? "al-card__title" : "text-lg font-semibold text-gray-900";
}

// ---------------------------------------------------------------------------
// Report card (all fields + status buttons preserved)
// ---------------------------------------------------------------------------

const statusChip: Record<ReportStatus, string> = {
  new: "bg-amber-100 text-amber-800",
  triaged: "bg-blue-100 text-blue-800",
  resolved: "bg-green-100 text-green-800",
};

function ReportCard({
  report: r,
  onStatus,
  night,
}: {
  report: Report;
  onStatus: (id: number, status: ReportStatus) => void;
  night: boolean;
}) {
  if (night) {
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
          <Badge tone="neutral">{r.kind}</Badge>
          {r.engine && <span>{r.engine}</span>}
          {r.confidence != null && <span>· conf {r.confidence.toFixed(2)}</span>}
          <span className="flex-1" />
          <span>{new Date(r.received_at).toLocaleString()}</span>
          <Badge tone={r.status === "new" ? "warn" : r.status === "triaged" ? "info" : "ok"}>{r.status}</Badge>
        </div>
        <div className="mt-2 text-sm">
          <div className="text-fg-muted">
            Recognised: <span className="text-fg">{r.recognized_text || "—"}</span>
          </div>
          {r.expected_text && (
            <div className="text-fg-muted">
              Should be: <span className="text-fg">{r.expected_text}</span>
            </div>
          )}
          {r.note && <div className="mt-1 text-fg-muted italic">“{r.note}”</div>}
        </div>
        <div className="mt-2 flex gap-2 text-sm">
          {(["new", "triaged", "resolved"] as ReportStatus[]).map((s) => (
            <Button
              key={s}
              variant="secondary"
              className="min-h-[44px] sm:min-h-[36px]"
              onClick={() => onStatus(r.id, s)}
              disabled={r.status === s}
            >
              {s}
            </Button>
          ))}
        </div>
        <div className="mt-1 text-sm text-fg-faint">
          {r.app_version} · {r.device_class}
        </div>
      </Card>
    );
  }
  return (
    <div className="rounded-lg border border-gray-100 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
        <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-600 uppercase">{r.kind}</span>
        {r.engine && <span>{r.engine}</span>}
        {r.confidence != null && <span>· conf {r.confidence.toFixed(2)}</span>}
        <span className="flex-1" />
        <span>{new Date(r.received_at).toLocaleString()}</span>
        <span className={`rounded-full px-2 py-0.5 font-medium ${statusChip[r.status]}`}>{r.status}</span>
      </div>
      <div className="mt-2 text-sm">
        <div className="text-gray-500">
          Recognised: <span className="text-gray-900">{r.recognized_text || "—"}</span>
        </div>
        {r.expected_text && (
          <div className="text-gray-500">
            Should be: <span className="text-gray-900">{r.expected_text}</span>
          </div>
        )}
        {r.note && <div className="mt-1 text-gray-600 italic">“{r.note}”</div>}
      </div>
      <div className="mt-2 flex gap-2 text-xs">
        {(["new", "triaged", "resolved"] as ReportStatus[]).map((s) => (
          <button
            key={s}
            onClick={() => onStatus(r.id, s)}
            disabled={r.status === s}
            className="min-h-[44px] sm:min-h-[36px] rounded border border-gray-200 px-3 py-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40"
          >
            {s}
          </button>
        ))}
      </div>
      <div className="mt-1 text-[10px] text-gray-300">
        {r.app_version} · {r.device_class}
      </div>
    </div>
  );
}
