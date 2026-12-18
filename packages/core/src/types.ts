import { z } from 'zod';

export * from './note-tags.js';

export const SYSTEM_OTHER_PROJECT_ID = '00000000-0000-4000-8000-000000000001';
export const DEFAULT_SETTINGS_ID = 'default';
export const DEFAULT_GLOBAL_CAPTURE_SHORTCUT = 'CommandOrControl+Shift+P';
export const DEFAULT_WORKDAY_START = '09:00';
export const DEFAULT_WORKDAY_END = '18:00';

/** Local wall-clock time `HH:mm` (24h), e.g. "09:00". */
export const localTimeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a local time as HH:mm (00:00–23:59)');

/**
 * Rebindable hotkeys. `quickCapture` is stored in `globalCaptureShortcut`, every other
 * override lives in `settings.hotkeys` (id -> Electron-style accelerator, e.g. "Alt+K").
 * Ids missing from that map use their default.
 */
export const HOTKEY_DEFINITIONS = [
  { id: 'quickCapture', scope: 'global', defaults: ['CommandOrControl+Shift+P'] },
  { id: 'quickFocus', scope: 'global', defaults: ['CommandOrControl+Shift+O', 'Control+O'] },
  { id: 'globalCommandPalette', scope: 'global', defaults: ['Alt+K'] },
  { id: 'commandPalette', scope: 'app', defaults: ['CommandOrControl+K'] },
  { id: 'newBlock', scope: 'app', defaults: ['CommandOrControl+N'] },
  { id: 'saveDrawer', scope: 'app', defaults: ['CommandOrControl+S'] },
  { id: 'openSettings', scope: 'app', defaults: ['CommandOrControl+,'] },
  { id: 'cycleProject', scope: 'capture', defaults: ['Control+P'] },
  { id: 'toggleOps', scope: 'capture', defaults: ['Alt+O'] },
  { id: 'pauseFocus', scope: 'focus', defaults: ['P'] },
  { id: 'completeBlock', scope: 'focus', defaults: ['C'] },
  { id: 'toggleNotes', scope: 'focus', defaults: ['N'] },
] as const;
export type HotkeyId = (typeof HOTKEY_DEFINITIONS)[number]['id'];
export type HotkeyScope = (typeof HOTKEY_DEFINITIONS)[number]['scope'];
export const GLOBAL_HOTKEY_IDS = ['quickFocus', 'globalCommandPalette'] as const;
export type GlobalHotkeyId = (typeof GLOBAL_HOTKEY_IDS)[number];
export const hotkeyOverridesSchema = z.record(z.string().min(1).max(64), z.string().min(1).max(64));
export type HotkeyOverrides = z.infer<typeof hotkeyOverridesSchema>;

/** Accelerators currently active for one hotkey, honoring a user override. */
export function resolveHotkey(
  id: HotkeyId,
  overrides: HotkeyOverrides | undefined,
  globalCaptureShortcut?: string,
): string[] {
  if (id === 'quickCapture') {
    return [globalCaptureShortcut?.trim() || DEFAULT_GLOBAL_CAPTURE_SHORTCUT];
  }
  const override = overrides?.[id]?.trim();
  if (override) return [override];
  return [...(HOTKEY_DEFINITIONS.find((d) => d.id === id)?.defaults ?? [])];
}
export const DEFAULT_PROJECT_COLOR = '#6E7280';
export const DEFAULT_GOAL_COLOR = '#3B4BD8';

export const WEEKDAY_TOKENS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const weekdayTokenSchema = z.enum(WEEKDAY_TOKENS);
export type WeekdayToken = z.infer<typeof weekdayTokenSchema>;

export const PROJECT_ICON_KEYS = [
  'Rocket',
  'Layers',
  'Cpu',
  'Briefcase',
  'Globe',
  'Shield',
  'Code',
  'Sparkles',
] as const;
export const projectIconKeySchema = z.enum(PROJECT_ICON_KEYS);
export type ProjectIconKey = z.infer<typeof projectIconKeySchema>;

export const PROJECT_ACCENT_COLORS = [
  '#3B4BD8', // Indigo
  '#2E9E6F', // Emerald
  '#D9772B', // Amber
  '#C94A6A', // Rose
  '#2A8FBD', // Cyan
  '#8B5CF6', // Violet
  '#C49B2A', // Gold
  '#6E7280', // Neutral Slate
] as const;

export const COLOR_PICKER_PRESETS: readonly { name: string; hex: string }[] = [
  { name: 'Indigo', hex: '#5E6AD2' },
  { name: 'Sky', hex: '#4DA3FF' },
  { name: 'Cyan', hex: '#22D3EE' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Mint', hex: '#34D399' },
  { name: 'Lime', hex: '#84CC16' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Coral', hex: '#FB7185' },
  { name: 'Rose', hex: '#F43F5E' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Violet', hex: '#9D7FF7' },
] as const;

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateOnly(value: string): boolean {
  if (!DATE_ONLY_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const dateOnlySchema = z
  .string()
  .refine(isValidDateOnly, { message: 'Expected a valid YYYY-MM-DD calendar date' });
export type DateOnly = z.infer<typeof dateOnlySchema>;

export const isoTimestampSchema = z.string().datetime({ offset: true });
export type IsoTimestamp = z.infer<typeof isoTimestampSchema>;

const DAYS_RECURRENCE_REGEX = /^days:\[([a-z,]+)\]$/;
const VALID_WEEKDAY_SET = new Set<string>(WEEKDAY_TOKENS);

export function isValidRecurrenceRule(value: string): boolean {
  if (value === 'weekdays' || value === 'weekly') {
    return true;
  }
  const match = DAYS_RECURRENCE_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const tokens = match[1].split(',');
  if (tokens.length === 0) {
    return false;
  }
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!VALID_WEEKDAY_SET.has(token) || seen.has(token)) {
      return false;
    }
    seen.add(token);
  }
  return true;
}

export const recurrenceRuleSchema = z.string().refine(isValidRecurrenceRule, {
  message: "Expected 'weekdays', 'weekly', or 'days:[mon,wed,fri]' with valid 3-letter weekday tokens",
});
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;

export const revisitPresetSchema = z.enum(['next-week', '2w', 'next-month', 'next-quarter']);
export type RevisitPreset = z.infer<typeof revisitPresetSchema>;

export const revisitHorizonSchema = z.union([revisitPresetSchema, dateOnlySchema]);
export type RevisitHorizon = z.infer<typeof revisitHorizonSchema>;

export const goalStatusSchema = z.enum(['active', 'achieved', 'archived']);
export type GoalStatus = z.infer<typeof goalStatusSchema>;

export const goalKindSchema = z.enum(['personal', 'company']);
export type GoalKind = z.infer<typeof goalKindSchema>;

export const projectStatusSchema = z.enum(['active', 'paused', 'archived']);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const blockBucketSchema = z.enum(['inbox', 'scheduled', 'later']);
export type BlockBucket = z.infer<typeof blockBucketSchema>;

export const blockStatusSchema = z.enum(['todo', 'done', 'dropped']);
export type BlockStatus = z.infer<typeof blockStatusSchema>;

export const BLOCK_PRIORITIES = ['high', 'normal', 'low'] as const;
export const blockPrioritySchema = z.enum(BLOCK_PRIORITIES);
export type BlockPriority = z.infer<typeof blockPrioritySchema>;

export const energySignalSchema = z.enum(['up', 'neutral', 'down']);
export type EnergySignal = z.infer<typeof energySignalSchema>;

/** Preset sizes offered as quick picks; any value accepted by `blockSizeMinutesSchema` is valid. */
export const BLOCK_SIZE_OPTIONS = [30, 60, 120] as const;
export const BLOCK_SIZE_MIN_MINUTES = 5;
export const BLOCK_SIZE_MAX_MINUTES = 600;
export const BLOCK_SIZE_STEP_MINUTES = 5;
export const blockSizeMinutesSchema = z
  .number()
  .int()
  .min(BLOCK_SIZE_MIN_MINUTES)
  .max(BLOCK_SIZE_MAX_MINUTES)
  .multipleOf(BLOCK_SIZE_STEP_MINUTES);
/** Block size in minutes: integer, 5–600, multiple of 5. */
export type BlockSizeMinutes = z.infer<typeof blockSizeMinutesSchema>;

/**
 * Parses a human duration into raw minutes (not rounded or range-checked).
 * Accepts `45`, `45m`, `90 min`, `1h`, `1.5h`, `1,5h`, `1h30m`, `1h 30m`, `1h30`, `1:30`.
 * Returns null when the text is not a duration.
 */
export function parseDurationMinutes(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/,/g, '.');
  if (!cleaned) return null;

  const clock = /^(\d+):([0-5]\d)$/.exec(cleaned);
  if (clock) {
    return Number(clock[1]) * 60 + Number(clock[2]);
  }

  const match =
    /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*(?:m|mins?|minutes?)?)?$/.exec(
      cleaned,
    );
  if (!match || (match[1] === undefined && match[2] === undefined)) {
    return null;
  }
  const hours = match[1] !== undefined ? Number(match[1]) : 0;
  const minutes = match[2] !== undefined ? Number(match[2]) : 0;
  const total = hours * 60 + minutes;
  return Number.isFinite(total) ? total : null;
}

/** Rounds to the nearest 5 minutes and clamps into the allowed block size range. */
export function normalizeBlockSizeMinutes(minutes: number): BlockSizeMinutes {
  const stepped = Math.round(minutes / BLOCK_SIZE_STEP_MINUTES) * BLOCK_SIZE_STEP_MINUTES;
  return Math.min(BLOCK_SIZE_MAX_MINUTES, Math.max(BLOCK_SIZE_MIN_MINUTES, stepped));
}

/**
 * Parses free-text block size input (see `parseDurationMinutes`), rounded to the
 * nearest 5 minutes and clamped to 5–600. Returns null for unparseable or zero input.
 */
export function parseBlockSizeInput(raw: string): BlockSizeMinutes | null {
  const minutes = parseDurationMinutes(raw);
  if (minutes === null || minutes <= 0) return null;
  return normalizeBlockSizeMinutes(minutes);
}

export const senseSignalSchema = z.enum(['moved', 'partly', 'motion']);
export type SenseSignal = z.infer<typeof senseSignalSchema>;

export const dropReasonSchema = z.enum(['not_important', 'someone_else', 'no_room']);
export type DropReason = z.infer<typeof dropReasonSchema>;

export const projectVarianceStatusSchema = z.enum([
  'over',
  'under',
  'untouched',
  'on_track',
  'time_without_plan',
  'unplanned',
]);
export type ProjectVarianceStatus = z.infer<typeof projectVarianceStatusSchema>;

export const calendarEventSourceSchema = z.enum(['outlook_cli', 'ics', 'manual']);
export type CalendarEventSource = z.infer<typeof calendarEventSourceSchema>;

export const calendarResponseStatusSchema = z.enum([
  'organizer',
  'accepted',
  'tentatively_accepted',
  'declined',
  'not_responded',
  'none',
]);
export type CalendarResponseStatus = z.infer<typeof calendarResponseStatusSchema>;

export const calendarSyncModeSchema = z.enum(['outlook_cli', 'ics', 'manual']);
export type CalendarSyncMode = z.infer<typeof calendarSyncModeSchema>;

export const ruleKeptSchema = z.enum(['yes', 'partly', 'no']);
export type RuleKept = z.infer<typeof ruleKeptSchema>;

export const webhookEventNameSchema = z.enum([
  'focus.started',
  'focus.ended',
  'block.completed',
  'review.completed',
]);
export type WebhookEventName = z.infer<typeof webhookEventNameSchema>;

export const activityActorSchema = z.enum(['user', 'cli', 'agent', 'hook']);
export type ActivityActor = z.infer<typeof activityActorSchema>;

export const themeModeSchema = z.enum(['dark']);
export type ThemeMode = z.infer<typeof themeModeSchema>;

export const externalLinkSchema = z.object({
  url: z.string().url(),
  title: z.string().min(1),
  source: z.string().min(1).default('url'),
});
export type ExternalLink = z.infer<typeof externalLinkSchema>;

/**
 * Other projects worked on during a focus block (e.g. T3 Code threads in another
 * project), computed deterministically by the post-block auto-summary run.
 * Display only: time stays on the focused block and is not attributed to these projects.
 */
export const blockSideWorkThreadSchema = z.object({
  title: z.string(),
  messageCount: z.number().int().min(0),
});
export const blockSideWorkEntrySchema = z.object({
  projectId: z.string().uuid().nullable(),
  projectName: z.string().min(1),
  messageCount: z.number().int().min(0),
  threads: z.array(blockSideWorkThreadSchema).max(50),
});
export const blockSideWorkSchema = z.array(blockSideWorkEntrySchema).max(50);
export type BlockSideWorkEntry = z.infer<typeof blockSideWorkEntrySchema>;

// ---------------------------------------------------------------------------
// Core Entities (verbatim spec shapes)
// ---------------------------------------------------------------------------

export const goalSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  kind: goalKindSchema,
  description: z.string(),
  doneWhen: z.string(),
  checkInDate: dateOnlySchema.nullable(),
  measure: z.string().nullable(),
  ifItStalls: z.string(),
  closingNote: z.string().nullable(),
  closedAt: z.string().nullable(),
  color: z.string().min(1),
  status: goalStatusSchema,
  orderKey: z.string().min(1),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type Goal = z.infer<typeof goalSchema>;

export const goalMeasureUpdateSchema = z.object({
  id: z.string().uuid(),
  goalId: z.string().uuid(),
  previousValue: z.string().nullable(),
  value: z.string(),
  weekStartDate: dateOnlySchema,
  recordedAt: z.string(),
});
export type GoalMeasureUpdate = z.infer<typeof goalMeasureUpdateSchema>;

export const projectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  description: z.string(),
  color: z.string().min(1),
  icon: z.string().nullable(),
  defaultGoalId: z.string().uuid().nullable(),
  isPinned: z.boolean(),
  isSystem: z.boolean(),
  status: projectStatusSchema,
  notionUrl: z.string().url().nullable(),
  matchKeywords: z.array(z.string()),
  weeklyTimeMinutes: z.number().int().min(15).max(4800).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type Project = z.infer<typeof projectSchema>;

export const blockSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  goalId: z.string().uuid().nullable(),
  title: z.string().min(1),
  isOps: z.boolean(),
  /** Optional in the type so older fixtures stay valid; DB and API always return `'high' | 'normal' | 'low'` (default `'normal'`). */
  priority: blockPrioritySchema.optional(),
  bucket: blockBucketSchema,
  scheduledDate: dateOnlySchema.nullable(),
  plannedStartAt: z.string().nullable(),
  plannedEndAt: z.string().nullable(),
  dueDate: dateOnlySchema.nullable(),
  revisitAt: dateOnlySchema.nullable(),
  orderKey: z.string().min(1),
  status: blockStatusSchema,
  carryoverCount: z.number().int().min(0),
  sizeMinutes: blockSizeMinutesSchema.nullable(),
  energySignal: energySignalSchema.nullable(),
  senseSignal: senseSignalSchema.nullable(),
  dropReason: dropReasonSchema.nullable(),
  outcomeNote: z.string().nullable(),
  resumeNote: z.string().nullable(),
  autoSummary: z.string().nullable(),
  /** Optional in the type so older fixtures stay valid; the API always returns it (null when unset). */
  sideWork: blockSideWorkSchema.nullable().optional(),
  recurrenceRule: recurrenceRuleSchema.nullable(),
  seriesId: z.string().nullable(),
  notes: z.string(),
  externalLinks: z.array(externalLinkSchema),
  /** Non-null when this block was synced from a calendar source (e.g. `outlook_cli`, `ics`, `manual`). */
  calendarSource: calendarEventSourceSchema.nullable().optional(),
  externalEventId: z.string().nullable().optional(),
  meetingUrl: z.string().nullable().optional(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type Block = z.infer<typeof blockSchema>;

export const focusSessionSchema = z.object({
  id: z.string().uuid(),
  blockId: z.string().uuid(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  note: z.string().nullable(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type FocusSession = z.infer<typeof focusSessionSchema>;

export const calendarEventSchema = z.object({
  id: z.string().uuid(),
  externalId: z.string().min(1),
  title: z.string().min(1),
  startAt: z.string(),
  endAt: z.string(),
  meetingUrl: z.string().nullable(),
  source: calendarEventSourceSchema,
  projectId: z.string().uuid().nullable(),
  goalId: z.string().uuid().nullable(),
  isOps: z.boolean(),
  notes: z.string(),
  externalLinks: z.array(externalLinkSchema),
  status: blockStatusSchema.optional(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const dailyNoteSchema = z.object({
  id: z.string().uuid(),
  date: dateOnlySchema,
  content: z.string().min(1),
  projectId: z.string().uuid().nullable(),
  goalId: z.string().uuid().nullable(),
  isOps: z.boolean(),
  /** Normalized tags: `#tags` parsed from `content` plus explicitly added ones. */
  tags: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type DailyNote = z.infer<typeof dailyNoteSchema>;

export const weeklyReviewSchema = z.object({
  id: z.string().uuid(),
  weekStartDate: dateOnlySchema,
  ruleForNextWeek: z.string(),
  previousRuleKept: ruleKeptSchema.nullable(),
  notes: z.string(),
  completedAt: z.string().nullable(),
  snapshotJson: z.string().nullable(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type WeeklyReview = z.infer<typeof weeklyReviewSchema>;

export const notionTokenSourceSchema = z.enum(['settings', 'env']);
export type NotionTokenSource = z.infer<typeof notionTokenSourceSchema>;

export const settingsSchema = z.object({
  id: z.literal(DEFAULT_SETTINGS_ID),
  theme: themeModeSchema,
  timezone: z.string().min(1),
  onboardingCompleted: z.boolean(),
  serverUrl: z.string().nullable(),
  calendarSyncMode: calendarSyncModeSchema,
  outlookCliCommand: z.string().nullable(),
  icsFeedUrl: z.string().nullable(),
  calendarSyncIntervalMin: z.number().int().min(1).max(1440),
  skipDeclinedAndAllDay: z.boolean(),
  meetingAutoFocusEnabled: z.boolean(),
  lastCalendarSyncAt: z.string().nullable(),
  webhookUrl: z.string().nullable(),
  webhookEvents: z.array(webhookEventNameSchema),
  notionToken: z.string().nullable(),
  notionOauthClientId: z.string().nullable(),
  notionOauthClientSecret: z.string().nullable(),
  notionOauthRedirectUri: z.string().nullable(),
  notionWorkspaceName: z.string().nullable(),
  macosFocusEnabled: z.boolean(),
  macosFocusStartShortcut: z.string().nullable(),
  macosFocusEndShortcut: z.string().nullable(),
  globalCaptureShortcut: z.string().min(1),
  runInMenuBar: z.boolean(),
  hotkeys: hotkeyOverridesSchema,
  workdayStart: localTimeOfDaySchema,
  workdayEnd: localTimeOfDaySchema,
  workdayEndOverrideDate: dateOnlySchema.nullable().optional(),
  workdayEndOverrideTime: localTimeOfDaySchema.nullable().optional(),
  updatedAt: z.string(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const publicSettingsSchema = settingsSchema
  .omit({ notionToken: true, notionOauthClientSecret: true })
  .extend({
    notionConfigured: z.boolean(),
    notionTokenSource: notionTokenSourceSchema.nullable(),
    notionOauthConfigured: z.boolean(),
  });
export type PublicSettings = z.infer<typeof publicSettingsSchema>;

export const notionObjectTypeSchema = z.enum(['page', 'database']);
export type NotionObjectType = z.infer<typeof notionObjectTypeSchema>;

export const notionSearchResultSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url(),
  objectType: notionObjectTypeSchema,
  lastEditedTime: z.string(),
});
export type NotionSearchResult = z.infer<typeof notionSearchResultSchema>;

export interface NotionSearchResponse {
  configured: boolean;
  results: NotionSearchResult[];
}

export interface NotionTestConnectionResult {
  ok: boolean;
  statusCode: number | null;
  workspaceName: string | null;
  botName: string | null;
  error: string | null;
}

export interface NotionOAuthStartResponse {
  authorizeUrl: string;
  redirectUri: string;
}

export const macOsFocusPhaseSchema = z.enum(['start', 'end']);
export type MacOsFocusPhase = z.infer<typeof macOsFocusPhaseSchema>;

export interface MacOsFocusRunResult {
  ok: boolean;
  phase: MacOsFocusPhase;
  shortcutName: string | null;
  skipped: boolean;
  reason?: string;
  error?: string;
}

export interface MacOsFocusShortcutsResponse {
  supported: boolean;
  shortcuts: string[];
}

export const activityLogSchema = z.object({
  id: z.string().uuid(),
  actor: activityActorSchema,
  action: z.string().min(1),
  summary: z.string(),
  createdAt: z.string(),
});
export type ActivityLog = z.infer<typeof activityLogSchema>;

// ---------------------------------------------------------------------------
// Input / Mutation Schemas
// ---------------------------------------------------------------------------

export const createGoalInputSchema = z.object({
  name: z.string().trim().min(1),
  kind: goalKindSchema.optional().default('personal'),
  description: z.string().optional().default(''),
  doneWhen: z.string().optional().default(''),
  checkInDate: dateOnlySchema.nullable().optional().default(null),
  measure: z.string().nullable().optional().default(null),
  ifItStalls: z.string().optional().default(''),
  closingNote: z.string().nullable().optional().default(null),
  color: z.string().min(1).optional().default(DEFAULT_GOAL_COLOR),
  status: goalStatusSchema.optional().default('active'),
  orderKey: z.string().min(1).optional(),
});
export type CreateGoalInput = z.input<typeof createGoalInputSchema>;

export const updateGoalInputSchema = z.object({
  name: z.string().trim().min(1).optional(),
  kind: goalKindSchema.optional(),
  description: z.string().optional(),
  doneWhen: z.string().optional(),
  checkInDate: dateOnlySchema.nullable().optional(),
  measure: z.string().nullable().optional(),
  ifItStalls: z.string().optional(),
  closingNote: z.string().nullable().optional(),
  measureWeekStartDate: dateOnlySchema.optional(),
  color: z.string().min(1).optional(),
  status: goalStatusSchema.optional(),
  orderKey: z.string().min(1).optional(),
});
export type UpdateGoalInput = z.infer<typeof updateGoalInputSchema>;

export const closeGoalInputSchema = z.object({
  status: z.enum(['achieved', 'archived']),
  closingNote: z.string().nullable().optional(),
});
export type CloseGoalInput = z.infer<typeof closeGoalInputSchema>;

export const reorderGoalInputSchema = z.object({
  direction: z.enum(['up', 'down']),
});
export type ReorderGoalInput = z.infer<typeof reorderGoalInputSchema>;

const matchKeywordsInputSchema = z
  .array(z.string())
  .transform((list) => normalizeMatchKeywords(list));

/** Trims, drops empties, and de-duplicates (case-insensitive) calendar match keywords. */
export function normalizeMatchKeywords(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const kw = raw.trim().replace(/\s+/g, ' ');
    if (!kw) continue;
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(kw);
  }
  return out;
}

export const createProjectInputSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional().default(''),
  color: z.string().min(1).optional().default(DEFAULT_GOAL_COLOR),
  icon: z.string().min(1).nullable().optional().default(null),
  defaultGoalId: z.string().uuid().nullable().optional().default(null),
  isPinned: z.boolean().optional().default(false),
  status: projectStatusSchema.optional().default('active'),
  notionUrl: z.string().url().nullable().optional().default(null),
  matchKeywords: matchKeywordsInputSchema.optional().default([]),
  weeklyTimeMinutes: z.number().int().min(15).max(4800).nullable().optional().default(null),
});
export type CreateProjectInput = z.input<typeof createProjectInputSchema>;

export const updateProjectInputSchema = z.object({
  name: z.string().trim().min(1).optional(),
  description: z.string().optional(),
  color: z.string().min(1).optional(),
  icon: z.string().min(1).nullable().optional(),
  defaultGoalId: z.string().uuid().nullable().optional(),
  isPinned: z.boolean().optional(),
  status: projectStatusSchema.optional(),
  notionUrl: z.string().url().nullable().optional(),
  matchKeywords: matchKeywordsInputSchema.optional(),
  weeklyTimeMinutes: z.number().int().min(15).max(4800).nullable().optional(),
});
export type UpdateProjectInput = z.infer<typeof updateProjectInputSchema>;

export const createBlockInputSchema = z.object({
  title: z.string().trim().min(1),
  projectId: z.string().uuid().optional(),
  goalId: z.string().uuid().nullable().optional(),
  isOps: z.boolean().optional().default(false),
  priority: blockPrioritySchema.optional().default('normal'),
  bucket: blockBucketSchema.optional(),
  scheduledDate: dateOnlySchema.nullable().optional(),
  plannedStartAt: isoTimestampSchema.nullable().optional(),
  plannedEndAt: isoTimestampSchema.nullable().optional(),
  dueDate: dateOnlySchema.nullable().optional(),
  revisitAt: revisitHorizonSchema.nullable().optional(),
  orderKey: z.string().min(1).optional(),
  sizeMinutes: blockSizeMinutesSchema.nullable().optional(),
  senseSignal: senseSignalSchema.nullable().optional(),
  dropReason: dropReasonSchema.nullable().optional(),
  recurrenceRule: recurrenceRuleSchema.nullable().optional(),
  notes: z.string().optional().default(''),
  externalLinks: z.array(externalLinkSchema).optional().default([]),
});
export type CreateBlockInput = z.input<typeof createBlockInputSchema>;

export const updateBlockInputSchema = z.object({
  title: z.string().trim().min(1).optional(),
  projectId: z.string().uuid().optional(),
  goalId: z.string().uuid().nullable().optional(),
  isOps: z.boolean().optional(),
  priority: blockPrioritySchema.optional(),
  bucket: blockBucketSchema.optional(),
  scheduledDate: dateOnlySchema.nullable().optional(),
  plannedStartAt: isoTimestampSchema.nullable().optional(),
  plannedEndAt: isoTimestampSchema.nullable().optional(),
  dueDate: dateOnlySchema.nullable().optional(),
  revisitAt: revisitHorizonSchema.nullable().optional(),
  orderKey: z.string().min(1).optional(),
  status: blockStatusSchema.optional(),
  sizeMinutes: blockSizeMinutesSchema.nullable().optional(),
  energySignal: energySignalSchema.nullable().optional(),
  senseSignal: senseSignalSchema.nullable().optional(),
  dropReason: dropReasonSchema.nullable().optional(),
  outcomeNote: z.string().nullable().optional(),
  resumeNote: z.string().nullable().optional(),
  autoSummary: z.string().nullable().optional(),
  sideWork: blockSideWorkSchema.nullable().optional(),
  recurrenceRule: recurrenceRuleSchema.nullable().optional(),
  notes: z.string().optional(),
  externalLinks: z.array(externalLinkSchema).optional(),
});
export type UpdateBlockInput = z.infer<typeof updateBlockInputSchema>;

export const moveBlockInputSchema = z.object({
  bucket: blockBucketSchema.optional(),
  scheduledDate: dateOnlySchema.nullable().optional(),
  plannedStartAt: isoTimestampSchema.nullable().optional(),
  plannedEndAt: isoTimestampSchema.nullable().optional(),
  revisitAt: revisitHorizonSchema.nullable().optional(),
  orderKey: z.string().min(1).optional(),
});
export type MoveBlockInput = z.infer<typeof moveBlockInputSchema>;

export const parkBlockInputSchema = z.object({
  revisitAt: revisitHorizonSchema.optional(),
});
export type ParkBlockInput = z.infer<typeof parkBlockInputSchema>;

export const reorderBlockInputSchema = z.object({
  beforeOrderKey: z.string().min(1).nullable().optional(),
  afterOrderKey: z.string().min(1).nullable().optional(),
  beforeId: z.string().uuid().nullable().optional(),
  afterId: z.string().uuid().nullable().optional(),
});
export type ReorderBlockInput = z.infer<typeof reorderBlockInputSchema>;

export const completeBlockInputSchema = z.object({
  energySignal: energySignalSchema.nullable().optional(),
  senseSignal: senseSignalSchema.nullable().optional(),
  outcomeNote: z.string().nullable().optional(),
});
export type CompleteBlockInput = z.infer<typeof completeBlockInputSchema>;

export const logSessionInputSchema = z.object({
  blockId: z.string().uuid(),
  startedAt: isoTimestampSchema,
  endedAt: isoTimestampSchema,
  note: z.string().nullable().optional(),
});
export type LogSessionInput = z.infer<typeof logSessionInputSchema>;

export const trimSessionInputSchema = z.object({
  startedAt: isoTimestampSchema,
  endedAt: isoTimestampSchema,
  note: z.string().nullable().optional(),
  blockId: z.string().uuid().optional(),
});
export type TrimSessionInput = z.infer<typeof trimSessionInputSchema>;

export const splitSessionInputSchema = z.object({
  breakStartAt: isoTimestampSchema,
  breakMinutes: z.number().int().min(0),
  secondBlockId: z.string().uuid().optional(),
});
export type SplitSessionInput = z.infer<typeof splitSessionInputSchema>;

export const removeFocusGapInputSchema = z.object({
  gapStartAt: isoTimestampSchema,
  /** Defaults to "now" when omitted (the away time just ended). */
  gapEndAt: isoTimestampSchema.optional(),
});
export type RemoveFocusGapInput = z.infer<typeof removeFocusGapInputSchema>;

export const normalizedCalendarEventSchema = z.object({
  externalId: z.string().min(1),
  title: z.string().min(1),
  startAt: z.string().min(1),
  endAt: z.string().min(1),
  isAllDay: z.boolean().optional(),
  isDeclined: z.boolean().optional(),
  isCancelled: z.boolean().optional(),
  responseStatus: calendarResponseStatusSchema.nullable().optional(),
  meetingUrl: z.string().nullable().optional(),
});
export type NormalizedCalendarEvent = z.infer<typeof normalizedCalendarEventSchema>;

export const updateCalendarEventInputSchema = z.object({
  projectId: z.string().uuid().nullable().optional(),
  goalId: z.string().uuid().nullable().optional(),
  isOps: z.boolean().optional(),
  notes: z.string().optional(),
  externalLinks: z.array(externalLinkSchema).optional(),
});
export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventInputSchema>;

export const createDailyNoteInputSchema = z.object({
  content: z.string().trim().min(1),
  date: dateOnlySchema.optional(),
  projectId: z.string().uuid().nullable().optional().default(null),
  goalId: z.string().uuid().nullable().optional().default(null),
  isOps: z.boolean().optional().default(false),
  /** Extra tags, merged with `#tags` parsed from `content`. */
  tags: z.array(z.string()).optional(),
});
export type CreateDailyNoteInput = z.input<typeof createDailyNoteInputSchema>;

export const updateDailyNoteInputSchema = z.object({
  content: z.string().trim().min(1).optional(),
  date: dateOnlySchema.optional(),
  projectId: z.string().uuid().nullable().optional(),
  goalId: z.string().uuid().nullable().optional(),
  isOps: z.boolean().optional(),
  /** Replaces the explicit tags; `#tags` in `content` are always kept. */
  tags: z.array(z.string()).optional(),
});
export type UpdateDailyNoteInput = z.infer<typeof updateDailyNoteInputSchema>;

export const completeWeeklyReviewInputSchema = z.object({
  weekStartDate: dateOnlySchema.optional(),
  ruleForNextWeek: z.string(),
  previousRuleKept: ruleKeptSchema.nullable().optional(),
  notes: z.string().optional(),
  projectWeeklyTimes: z
    .record(z.string().uuid(), z.number().int().min(15).max(4800).nullable())
    .optional(),
});
export type CompleteWeeklyReviewInput = z.input<typeof completeWeeklyReviewInputSchema>;

export const updateSettingsInputSchema = z.object({
  theme: themeModeSchema.optional(),
  timezone: z.string().min(1).optional(),
  onboardingCompleted: z.boolean().optional(),
  serverUrl: z.string().nullable().optional(),
  calendarSyncMode: calendarSyncModeSchema.optional(),
  outlookCliCommand: z.string().nullable().optional(),
  icsFeedUrl: z.string().nullable().optional(),
  calendarSyncIntervalMin: z.number().int().min(1).max(1440).optional(),
  skipDeclinedAndAllDay: z.boolean().optional(),
  meetingAutoFocusEnabled: z.boolean().optional(),
  lastCalendarSyncAt: z.string().nullable().optional(),
  webhookUrl: z.string().nullable().optional(),
  webhookEvents: z.array(webhookEventNameSchema).optional(),
  notionToken: z.string().nullable().optional(),
  notionOauthClientId: z.string().nullable().optional(),
  notionOauthClientSecret: z.string().nullable().optional(),
  notionOauthRedirectUri: z.string().nullable().optional(),
  notionWorkspaceName: z.string().nullable().optional(),
  macosFocusEnabled: z.boolean().optional(),
  macosFocusStartShortcut: z.string().nullable().optional(),
  macosFocusEndShortcut: z.string().nullable().optional(),
  globalCaptureShortcut: z.string().min(1).optional(),
  runInMenuBar: z.boolean().optional(),
  hotkeys: hotkeyOverridesSchema.optional(),
  workdayStart: localTimeOfDaySchema.optional(),
  workdayEnd: localTimeOfDaySchema.optional(),
  workdayEndOverrideDate: dateOnlySchema.nullable().optional(),
  workdayEndOverrideTime: localTimeOfDaySchema.nullable().optional(),
});
export type UpdateSettingsInput = z.infer<typeof updateSettingsInputSchema>;

// ---------------------------------------------------------------------------
// Derived & Transport Read Models, Filters & Service Results
// ---------------------------------------------------------------------------

export interface ListGoalsFilter {
  status?: GoalStatus;
  includeArchived?: boolean;
  activeOnly?: boolean;
  kind?: GoalKind;
}

export interface ListProjectsFilter {
  status?: ProjectStatus;
  includeArchived?: boolean;
}

export interface ListBlocksFilter {
  bucket?: BlockBucket;
  scheduledDate?: string;
  projectId?: string;
  goalId?: string;
  status?: BlockStatus;
  priority?: BlockPriority;
  isOps?: boolean;
  dueBefore?: string;
  includeDropped?: boolean;
  includeDone?: boolean;
  /** When true, includes calendar-synced meeting blocks (`calendarSource !== null`). Defaults to false. */
  includeCalendar?: boolean;
}

export interface ListSessionsFilter {
  blockId?: string;
  startIso?: string;
  endIso?: string;
}

export interface ListDailyNotesFilter {
  date?: string;
  weekStartDate?: string;
  projectId?: string;
  goalId?: string;
  /** Notes carrying this tag, across all dates unless `date`/`weekStartDate` narrow it. */
  tag?: string;
}

export interface ListActivityFilter {
  limit?: number;
  actor?: ActivityActor;
  action?: string;
}

export interface StartFocusResult {
  closedSession: FocusSession | null;
  startedSession: FocusSession;
  block: Block;
}

export interface RemoveFocusGapResult {
  /** The part of the running session before the gap, now closed at the gap start. */
  closedSession: FocusSession;
  /** The new running session that starts when the gap ends. */
  startedSession: FocusSession;
  block: Block;
}

export interface CloseFocusResult {
  closedSession: FocusSession;
  block: Block;
}

export interface CompleteBlockResult {
  block: Block;
  closedSession: FocusSession | null;
  currentSessionMinutes: number;
  totalBlockMinutes: number;
}

export interface SplitSessionResult {
  firstSession: FocusSession;
  secondSession: FocusSession;
}

export interface UpsertCalendarEventsResult {
  upserted: CalendarEvent[];
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  deletedCount: number;
  /** Events this sync auto-assigned to a Project (learned title or Project keywords). */
  autoMatchedCount: number;
}

export interface AutoMatchCalendarEventsResult {
  matchedCount: number;
}

export interface ActiveWeeklyRuleResult {
  weekStartDate: DateOnly;
  activeRule: WeeklyReview | null;
  nextWeekRule: WeeklyReview | null;
  activeRuleText: string | null;
}

export interface GoalWithStats extends Goal {
  weeklyFocusMinutes: number;
  weeklyBlockCount: number;
  linkedProjectCount: number;
  rankInKind: number;
}

export type GoalHistoryItem =
  | {
      kind: 'outcome';
      id: string;
      blockId: string;
      blockTitle: string;
      outcomeNote: string;
      totalFocusMinutes: number;
      timestamp: string;
    }
  | {
      kind: 'measure';
      id: string;
      previousValue: string | null;
      value: string;
      weekStartDate: DateOnly;
      timestamp: string;
    };

export interface GoalDetail extends GoalWithStats {
  history: GoalHistoryItem[];
}

export interface ProjectWeekPoint {
  weekStartDate: DateOnly;
  focusMinutes: number;
}

export interface ProjectWithStats extends Project {
  isQuiet: boolean;
  weeklyFocusMinutes: number;
  weeklyVarianceStatus: ProjectVarianceStatus;
  weeklyHistory8w: ProjectWeekPoint[];
  averageWeeklyMinutes8w: number;
  learnedBlockSizeMinutes: BlockSizeMinutes | null;
  sizeDriftPct: number | null;
  openBlockCount: number;
  nextBlockTitle: string | null;
  lastTouchedAt: string;
}

/**
 * Room for a local day: `roomMinutes = min(focusBudgetLeftMinutes, freeTimeLeftMinutes)`.
 * For today (`countsFromNow`) the range starts at `max(now, workdayStart)` and focus already
 * done today is taken off the budget; for any other day the range is the whole workday and
 * `focusedTodayMinutes` is 0.
 */
export interface RoomTodaySummary {
  roomMinutes: number;
  /** Learned median of the last 4 same weekdays, or the 240m default. */
  baselineFocusMinutes: number;
  /** Focus already logged on this local day, including a running session up to now. */
  focusedTodayMinutes: number;
  /** `max(0, baselineFocusMinutes - focusedTodayMinutes)`. */
  focusBudgetLeftMinutes: number;
  /** Workday minutes left in the counted range minus `meetingMinutes`. */
  freeTimeLeftMinutes: number;
  /** Merged meeting minutes inside the counted range (overlaps count once). */
  meetingMinutes: number;
  /** True when the range starts at the current time (today), false for a whole workday. */
  countsFromNow: boolean;
  workdayStart: string;
  workdayEnd: string;
  /** True when today uses an explicit today-only workday end override instead of the default workdayEnd. */
  hasTodayWorkdayEndOverride?: boolean;
  hasLearnedBaseline: boolean;
  weekdayLabel: string;
}

export interface SuggestedOrderItem {
  blockId: string;
  effectiveSizeMinutes: BlockSizeMinutes;
  reason: string;
  isChronicCarryover: boolean;
  isMotionHotSpot: boolean;
  isBehindWeeklyTime: boolean;
}

export interface FitLineSummary {
  fitLineIndex: number;
  fittingMinutes: number;
  remainingMinutes: number;
  overflowBlockCount: number;
  overflowMinutes: number;
}

export interface DayLookBackSummary {
  date: DateOnly;
  isYesterday: boolean;
  focusedMinutes: number;
  roomMinutes: number;
  goalSharePct: number;
  movedGoalCount: number;
  completedCount: number;
  notFitBlocks: Array<{ id: string; title: string; destination: string }>;
}

export interface PlanProjectTimeItem {
  projectId: string;
  plannedMinutes: number;
  loggedMinutes: number;
  weeklyTimeMinutes: number | null;
}

export interface PlanDayCapacity {
  date: DateOnly;
  plannedMinutes: number;
  roomMinutes: number;
}

export interface BlockDetail extends Block {
  sessions: FocusSession[];
  totalFocusMinutes: number;
}

export interface FocusStatus {
  activeSession: FocusSession | null;
  activeBlock: Block | null;
  elapsedSeconds: number;
  focusedTodayMinutes: number;
  /** End timestamp of the most recent closed focus session today (for "since last session" backdating). */
  lastClosedSessionEndedAt?: string | null;
}

export interface AdjustFocusStartResult {
  session: FocusSession;
  block: Block;
}

export interface EnergyCounts {
  up: number;
  neutral: number;
  down: number;
}

export interface SenseCounts {
  moved: number;
  partly: number;
  motion: number;
}

export interface ReviewDayStripItem {
  date: DateOnly;
  weekday: string;
  focusMinutes: number;
  plannedMinutes: number;
  roomMinutes: number;
  meetingMinutes: number;
}

export interface GoalReviewItem {
  goalId: string;
  name: string;
  kind: GoalKind;
  color: string;
  status: GoalStatus;
  doneWhen: string;
  checkInDate: DateOnly | null;
  measure: string | null;
  ifItStalls: string;
  rankInKind: number;
  focusMinutes: number;
  blockCount: number;
  senseCounts: SenseCounts;
  topOutcomes: string[];
  isCheckInDue: boolean;
  isQuietTwoWeeks: boolean;
  isStalled: boolean;
}

export interface ProjectReviewBucketItem {
  projectId: string;
  weeklyTimeMinutes: number | null;
  realMinutes: number;
  differenceMinutes: number | null;
  blockCount: number;
  carryoverCount: number;
  trend4w: number[];
  varianceStatus: ProjectVarianceStatus;
}

export interface ProjectReviewBuckets {
  moreThanPlanned: ProjectReviewBucketItem[];
  lessThanPlanned: ProjectReviewBucketItem[];
  wantedUntouched: ProjectReviewBucketItem[];
  timeWithoutPlan: ProjectReviewBucketItem[];
  onTrack: ProjectReviewBucketItem[];
}

export type PlanningFindingKind =
  | 'overplanning'
  | 'size_drift'
  | 'dropped_without_consequence'
  | 'motion_hot_spot'
  | 'goal_neglect';

export interface PlanningFinding {
  kind: PlanningFindingKind;
  title: string;
  summary: string;
  suggestedRule: string;
}

export interface WeeklyReviewSnapshotGoal {
  goalId: string;
  name: string;
  kind: GoalKind;
  color: string;
  focusMinutes: number;
  blockCount: number;
  movedCount: number;
  measure: string | null;
  topOutcomes: string[];
}

export interface WeeklyReviewSnapshotProject {
  projectId: string;
  name: string;
  weeklyTimeMinutes: number | null;
  realMinutes: number;
}

export interface WeeklyReviewSnapshot {
  weekStartDate: DateOnly;
  weekEndDate: DateOnly;
  weekNumber: number;
  completedAt: string;
  totalFocusMinutes: number;
  roomMinutesTotal: number;
  plannedMinutesTotal: number;
  goalAlignmentPct: number;
  companyGoalPct: number;
  personalGoalPct: number;
  buildMinutes: number;
  opsMinutes: number;
  senseCounts: SenseCounts;
  energyCounts: EnergyCounts;
  previousRuleText: string | null;
  previousRuleKept: RuleKept | null;
  ruleForNextWeek: string;
  goalsMoved: WeeklyReviewSnapshotGoal[];
  projectWeeklyTimes: WeeklyReviewSnapshotProject[];
}

export interface ChapterOpeningSentences {
  week: string;
  progress: string;
  time: string;
  nextWeek: string;
}

export interface RolloverResult {
  today: DateOnly;
  timezone: string;
  rolledOverBlockIds: string[];
  softDeletedRecurringIds: string[];
  materializedBlockIds: string[];
}

export type ProgressFeedItem =
  | {
      kind: 'block';
      id: string;
      title: string;
      projectId: string;
      goalId: string | null;
      isOps: boolean;
      timestamp: string;
      outcomeNote: string | null;
      autoSummary: string | null;
      energySignal: EnergySignal | null;
      senseSignal?: SenseSignal | null;
      totalFocusMinutes: number;
    }
  | {
      kind: 'meeting';
      id: string;
      title: string;
      projectId: string | null;
      goalId: string;
      isOps: boolean;
      timestamp: string;
      startAt: string;
      endAt: string;
      notes: string;
    };

export interface OpsRadarItem {
  key: string;
  seriesId: string | null;
  blockIds: string[];
  title: string;
  projectId: string;
  goalId: string | null;
  isGoalLinked: boolean;
  occurrenceCount: number;
  totalMinutes: number;
  autoSummaries: string[];
}

export interface OpsRadarSummary {
  totalOpsMinutes: number;
  pureOpsMinutes: number;
  goalLinkedOpsMinutes: number;
  pureOpsItems: OpsRadarItem[];
  goalLinkedOpsItems: OpsRadarItem[];
  items: OpsRadarItem[];
}

export interface WeeklyReviewSummary {
  weekStartDate: DateOnly;
  weekEndDate: DateOnly;
  weekNumber: number;
  timezone: string;
  chapterOpeningSentences: ChapterOpeningSentences;
  previousRuleKept: RuleKept | null;
  totalFocusMinutes: number;
  roomMinutesTotal: number;
  plannedMinutesTotal: number;
  goalAlignmentPct: number;
  companyGoalMinutes: number;
  personalGoalMinutes: number;
  companyGoalPct: number;
  personalGoalPct: number;
  buildMinutes: number;
  opsMinutes: number;
  energyCounts: EnergyCounts;
  senseCounts: SenseCounts;
  dayStrip: ReviewDayStripItem[];
  goalReviews: GoalReviewItem[];
  worthSecondLook: Block[];
  projectBuckets: ProjectReviewBuckets;
  planningFindings: PlanningFinding[];
  ruleSuggestions: string[];
  progressFeed: ProgressFeedItem[];
  dailyNotes: DailyNote[];
  opsRadar: OpsRadarSummary;
  chronicCarryovers: Block[];
  pastRevisitLater: Block[];
  activeRule: WeeklyReview | null;
  weeklyReview: WeeklyReview | null;
  activeRuleText: string | null;
  ruleForNextWeek: string | null;
  completedAt: string | null;
  snapshot: WeeklyReviewSnapshot | null;
}

export interface CompleteWeeklyReviewResult {
  review: WeeklyReview;
  summary: WeeklyReviewSummary;
  snapshot: WeeklyReviewSnapshot;
}

export interface CalendarSyncStatus {
  state: 'connected' | 'error' | 'manual';
  lastSyncAt: string | null;
  lastCount: number;
  lastError: string | null;
}

export interface SseEventPayload {
  type: string;
  entity?: string;
  id?: string;
  timestamp: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}
