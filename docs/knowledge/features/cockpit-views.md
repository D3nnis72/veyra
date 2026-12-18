---
id: features.cockpit-views
type: summary
scope: features
authority: canonical
sourceVersion: f62c1c9
extends: features
dependsOn:
  - architecture.domain-invariants
  - architecture.design-system-tokens
  - interfaces.http-sse-api
groundedIn:
  - packages/web/src/app/App.tsx
  - packages/web/src/app/Sidebar.tsx
  - packages/web/src/app/hotkeys.ts
  - packages/web/src/app/CommandPalette.tsx
  - packages/web/src/app/CreateBlockModal.tsx
  - packages/web/src/app/OnboardingFlow.tsx
  - packages/web/src/app/QuickCaptureOverlay.tsx
  - packages/web/src/app/FocusLauncher.tsx
  - packages/web/src/app/projectPrefix.ts
  - packages/web/src/components/AutoSummarySection.tsx
  - packages/web/src/components/BlockDetailDrawer.tsx
  - packages/web/src/components/ColorPicker.tsx
  - packages/web/src/components/DailyNotesDrawer.tsx
  - packages/web/src/components/GoalChip.tsx
  - packages/web/src/components/LinkPickerPopover.tsx
  - packages/web/src/components/PriorityPicker.tsx
  - packages/web/src/components/TellSomeonePopover.tsx
  - packages/web/src/components/ContextMenu.tsx
  - packages/web/src/components/entityMenus.tsx
  - packages/web/src/views/TodayView.tsx
  - packages/web/src/views/FocusView.tsx
  - packages/web/src/views/PlanView.tsx
  - packages/web/src/views/CalendarView.tsx
  - packages/web/src/views/calendar-drag.ts
  - packages/web/src/views/CalendarSlotModal.tsx
  - packages/web/src/views/SessionDetailDrawer.tsx
  - packages/web/src/views/ProjectsView.tsx
  - packages/web/src/views/ProjectDetailView.tsx
  - packages/web/src/views/ProjectModal.tsx
  - packages/web/src/views/GoalsView.tsx
  - packages/web/src/views/GoalDetailDrawer.tsx
  - packages/web/src/views/GoalFormDrawer.tsx
  - packages/web/src/views/CloseGoalSheet.tsx
  - packages/web/src/views/ReviewView.tsx
  - packages/web/src/views/SettingsView.tsx
updateWhen:
  - any view, docked drawer, composer modal, or global shortcut changes
  - onboarding or settings tabs change
---
# Cockpit Views And Interaction Flows

`@veyra/web` renders seven core cockpit views (`Today`, `Focus`, `Plan`, `Calendar`, `Projects`, `Goals`, `Review`), `Onboarding`, 3-tab Full-Page `Settings`, docked drawers, and global overlays against `@veyra/server` using TanStack Query plus live SSE invalidation (`packages/web/src/api/use-live-sync.ts`).

## App Shell, Shortcuts, And Context Menus

- **Sidebar (`240px` fixed):** Holds `Search… ⌘K` (`38px`), six primary routes (`Today`, `Plan`, `Calendar`, `Projects`, `Goals`, `Review`), unlimited `PINNED` projects (`22px` icon/monogram badges + right-click menu), an active `GOALS` section below `PINNED` (with `+` quick create, grouped into `Personal` and `Company` with `GoalKindIconBadge`, right-click menu, and zero weekly time bars), a live focus pill when running outside `Focus`, and a quiet footer with `Daily Notes ⌘⇧P` and `Settings ⌘,`.
- **Shortcuts (`app/hotkeys.ts`):** `⌘1`–`⌘6` (`Today`, `Plan`, `Calendar`, `Projects`, `Goals`, `Review`), `Tab`, `⌘↵`, and `Esc` stay fixed; all other shortcuts are rebindable in `Settings → Server & CLI → Keyboard Shortcuts`. Defaults: `⌘K` (in-app) and `⌥K` (system-wide) open `CommandPalette`; `⌘⇧P` opens `QuickCaptureOverlay` on `Note` (`Tab` cycles `Note → Inbox → Focus Now`); `⌘⇧O` / `⌃O` opens `FocusLauncher` (standalone `/focus-launcher` window in Desktop or in-app overlay) when idle so you can search/start existing `Up Next`, meeting, or open blocks or create and focus a new block (matching existing blocks rank above `+ Create & focus` while typing; `⌃P` picks Project and `⌥O` toggles `Ops` for new blocks), and jumps straight to the running `Focus` view when a session is already active; `⌘N` opens `CreateBlockModal`; `⌘S` saves the active drawer; `⌘,` opens `Settings` (`Integrations`); in `Focus`, `P` pauses, `C` or `⌘↵` completes, and `N` toggles notes.
- **Project prefix on new blocks (`app/projectPrefix.ts`):** In `FocusLauncher` and the `Inbox` / `Focus Now` tabs of `QuickCaptureOverlay`, a title typed as `Project - Title` assigns that Project (plus its `defaultGoalId`) and saves only `Title`. The prefix matches the Project name or any of its `matchKeywords` case-insensitively, so `SLB - Weekly sync` lands in `Accenture`; the longest match wins. A separator (`-`, `–`, `—`, `:`, `|`, `/`) followed by a space is required, so `Accenture call prep` stays unchanged, and system or archived Projects never match. The footer project chip and the `Create & focus` row preview the detected Project and stripped title; a detected prefix overrides the manually picked Project. `Note` captures keep their text as typed.
- **CommandPalette (`CommandPalette.tsx`):** Jumps to views, projects, blocks, or goals—selecting a goal opens `GoalDetailDrawer` / `Goals` directly rather than `Settings`.
- **Context menus (`components/ContextMenu.tsx`, `components/entityMenus.tsx`):** One shared floating dark menu (viewport-clamped, `Esc` / outside click / scroll dismiss, `↑↓` navigation):
  - **Blocks:** `Start Focus` / `Reopen Block`, `Open Details`, `Mark Complete`, `Move to Today` / `Move to Tomorrow`, `Park in Later (2w)`, `Move to Inbox`, one-click priority items (`High Priority`, `Normal Priority`, `Low Priority`), `Toggle Ops`, `Duplicate Block` (preserves `priority`), `Drop Block`, `Delete Block`.
  - **Meetings:** `Start Focus` / `Reopen Block`, `Open Block Details`, `Mark Complete`, `Log session for meeting time` (when in the past with no overlapping session), `Open in Teams / Join`, `Create Follow-up Block`, `Toggle Ops`.
  - **Focus sessions (`Calendar`):** `Open Session Details & Trim/Split`, `Split into another block…` (pre-filled with cursor clock time), `Move to another block…`, `Open Block`, `Delete Session`.
  - **Projects (`ProjectsView` & Sidebar):** `New Block`, `Edit Project`, `Pin / Unpin from Sidebar`, `Archive Project`, `Delete Project` (archive/delete hidden for system `Other`).
  - **Goals (`GoalsView` & Sidebar `useGoalContextMenu`):** `Open Details`, `Edit Goal`, `New Block for this Goal`, `Show in Review`, `Move Up`, `Move Down`, `Mark Achieved`, `Let Go`, `Reactivate Goal` (on closed goals), `Delete Goal`.
- **Onboarding (`OnboardingFlow.tsx`):** Three-step first-run flow (initial Personal/Company Goals with shared `ColorPicker`, initial Projects with `ColorPicker`, local vs. remote server + `veyra` CLI setup) shown until `Settings.onboardingCompleted` is true. In local mode, data and `onboardingCompleted: true` persist before confirming client config so the renderer never reloads mid-save.

## Seven Core Views

- **`Today` (`TodayView.tsx`):** `52px` topbar (`Today · <date>`, `+ Note ⌘⇧P`, `+ New Block`) above a single-column workspace showing `focused today`, `Room today` under the date with a clickable `until HH:MM` popover for setting today's working end time (presets `+1h`, `+2h`, `+3h`, custom `HH:MM`, or reset) and default workday hours (See → `architecture.domain-invariants`), active Weekly Rule, active `Focusing Now` banner, next upcoming real call with direct `Start Focus` / `Join` buttons (only while ahead), `UP NEXT` (excluding any currently active focusing block) with one-line placement reasons and one-click `Use suggested order` (never auto-reorders), a `Fit Line` (`fits today`) separating fitting blocks from quieter `Probably not today` rows with inline `Tomorrow`, `Later`, `Drop` (optional inline `Drop reason` + `Undo`), and `Tell someone` (`TellSomeonePopover` local draft for due/follow-up blocks), a dismissible `Day look back` card when today's queue clears or on next-morning first open, and `COMPLETED TODAY` rows. `UP NEXT` and `Probably not today` cards are drag-and-drop sortable as one list (`@dnd-kit/sortable`, 6px activation so clicks still open the drawer); a drop writes the new order through `applySuggestedOrder`, so dragging across the `Fit Line` moves a block in or out of `fits today`. No card is preselected: `↑`/`↓` highlight a card by id, any pointer interaction clears that highlight, and `Enter` starts the highlighted card or, without one, the first.
- **`Focus` (`FocusView.tsx`):** Hides sidebar and queue completely (`App.tsx` omits `<Sidebar />` on `focus`). Displays an editable `Project` (searchable) / `Goal` / `Ops` strip directly above the block title, centered count-up stopwatch, clickable `Started HH:MM` live start-time adjuster right below the stopwatch (`10m ago`, `15m ago`, `30m ago`, `1h ago`, `After last session`, or custom `HH:MM` via `PATCH /api/focus/start-time`), a quiet `Took a pause?` chip next to it that cuts a forgotten pause out of the running session (length chips `10m`, `15m`, `20m`, `30m`, `1h` or custom `from` / `to` times via `POST /api/focus/gap`; the timer continues from the pause end), a quiet `Switch block` chip (also accessible from `TrayPopover`, highlighting `+Xm over` when an active meeting exceeds `endAt + 2m`) that opens `FocusLauncher` in retroactive switch mode (`Now`, `15m ago`, `30m ago`, automatic `At meeting end (HH:MM)`, or custom `HH:MM` via `startFocus(blockId, startedAt)`), quiet linked-goal `why` / `doneWhen` context, upcoming-call chip within 45 minutes, inline `Pause` (optional resume note, `Esc` skips), inline `Complete Block` (3-option energy picker, 3-option `senseSignal` "Did this block make sense for its goal?" picker, and one-line outcome with session + multi-day totals), and `Notes & Notion links` toggling the docked `BlockDetailDrawer`. In the desktop app, `AwayReturnPrompt` (mounted in `App.tsx`, not tied to the Focus route) opens when the shell reports that the user was away while a session ran: `Remove N min and keep going` (same gap endpoint), `It was work` (no change), or `End at HH:MM` (pause with `endedAt` at the moment they left).
- **`Plan` (`PlanView.tsx`):** `Week Time Strip` above the board comparing planned block time per project against `weeklyTimeMinutes`, toggleable borderless `Inbox` (inline quick-add + collapsible `Later` with revisit badges), and borderless `Mon`–`Fri` columns with `@dnd-kit` drag-and-drop. Day column headers show planned time against weekday room plus real meetings as quiet prep context; cards and editors support rough block sizes (`Auto` = learned default, presets `30m` / `1h` / `2h`, or a `Custom` size in 5-minute steps from `5m` to `10h`).
- **`Calendar` (`CalendarView.tsx`, `calendar-drag.ts`, `CalendarSlotModal.tsx`):** Weekly 24-hour time grid (`00:00`–`24:00`, auto-scrolling to `07:00` on mount, rendering cross-midnight intervals cleanly across adjacent days) with live `Now` line distinguishing solid `Done (logged)` sessions (`✓`), dark dashed optional `Planned` slots, and neutral `Meeting` blocks (synced rows in `blocks`; auto-matched or assigned meetings gain a `3px` project left stripe and a completion check when done; See → `interfaces.calendar-sync-webhooks`). Supports direct pointer manipulation snapped to 5-minute increments (5px drag threshold, live preview, overlap revert + inline conflict banner): closed sessions resize top/bottom edges and move across times/days via `trimSession`; running sessions resize top edge (`PATCH /api/focus/start-time`) and drag bottom edge into the past to pause (`POST /api/focus/pause` with `endedAt`); dashed `Planned` blocks resize and move via `moveBlock`; synced `Meeting` blocks remain read-only in timing; dragging (`>= 15m`) or clicking (60m) empty grid space opens `CalendarSlotModal` (auto-defaulting to `Log session` in the past with overlapping meetings ranked first or inline new done block, and `Plan slot` in the future). Clicking opens `SessionDetailDrawer` (trim, searchable `Move session to block` reassignment, split mode toggle between `Split out break` and `Split into another block` with `0m` seamless handoff or inline new block, delete, `AutoSummarySection`) or the unified `BlockDetailDrawer`.
- **`Projects` (`ProjectsView.tsx`, `ProjectDetailView.tsx`, `ProjectModal.tsx`):** Portfolio filterable by status (`All`, `Active`, `Quiet`, `Paused`, `Archived`) and weekly-time variance (`Over`, `Under`, `Untouched`), showing weekly focus progress bars against `weeklyTimeMinutes`, open counts, last-touched status, `GoalChip`, and non-deletable system `Other`. `ProjectDetailView` adds an 8-week bar chart against the weekly time line, 8-week average, and learned size drift. `ProjectModal` (`520px` `DockedDrawer`) edits badge icon/monogram, shared `ColorPicker`, `Weekly time`, default `GoalChip` (+ inline `+ New Goal`), Notion URL, `Calendar sync keywords` (`matchKeywords`), sidebar pin, and status.
- **`Goals` (`GoalsView.tsx`, `GoalDetailDrawer.tsx`, `GoalFormDrawer.tsx`, `CloseGoalSheet.tsx`):** Top-level route grouping active goals under `Personal` and `Company` headlines (neutral cards, `GoalKindIconBadge`, measured weekly focus, zero weekly time targets/bars) with collapsible closed goals (`Achieved` / `Let Go`). Clicking opens `GoalDetailDrawer` (`520px` drawer with weekly focus, block/project counts, inline `ColorPicker`, and quarterly history of outcomes + measure updates). `GoalFormDrawer` creates/edits `kind`, `COLOR` beneath `KIND`, `Why it matters`, `Done when`, `Check in date`, `Measure`, and `If it stalls`; `CloseGoalSheet` records `Mark Achieved` or `Let Go` with "What did this goal bring?".
- **`Review` (`ReviewView.tsx`):** Four-chapter scrolling review with top `Chapter Bar`, `By Goal` / `By Project` toggle, inline measure and next-week project time inputs, canvas-level rule editor, and `Completed & Auto-Synced` snapshot state. See → `features.review-and-rollover`

## Shared Docked Drawers And Three-Tab Settings

- **Overlay vs. docked:** On every route except `Focus`, docked right drawers (`520px`) overlay the page without shrinking columns; `Focus` reserves `lg:pr-[520px]` so the stopwatch stays centered.
- **`BlockDetailDrawer`:** Shared across `Today`, `Plan`, `Projects`, and `Focus`. Edits title, property chips (`Project`, `GoalChip` picker, `Schedule`, rough `Size` (`Auto` / `30m` / `1h` / `2h` / `Custom` inline input such as `45m` or `1h 30m`; Enter saves, Esc cancels), `PriorityPicker` (`↑ High` warm amber, silent `Normal` default, muted `↓ Low`, also available on `CreateBlockModal`, `FocusView`, `QuickCaptureOverlay`, and `PlanView` inline quick-add, with `High`/`Low` badges surfaced on block cards, `CommandPalette`, `FocusLauncher`, and a `High only` filter toggle in `ProjectDetailView`), quiet `Due`, `Ops`, `Repeat`), `LinkChip`s via `LinkPickerPopover` (zero-config URL paste + optional live Notion search), `Start`/`Resume Focus` and `Finish` buttons, hairline `AutoSummarySection`, borderless `NOTES & AI CONTEXT` markdown canvas, multi-day `SESSIONS` with `+ Log time`, and footer exits (`Move to Tomorrow`, `Park in Later (2w)`, `Drop block`).
- **Full-Page `Settings` (`SettingsView.tsx`):** Three tabs defaulting to `Integrations` on `⌘,`: `Integrations` (calendar sync modes/diagnostics, outgoing webhooks including `review.completed` + `Test Hook` + live `Recent Deliveries` + `veyra hook listen` command, optional Notion token/OAuth + test, macOS Focus Mode shortcuts; See → `interfaces.calendar-sync-webhooks`), `Server & CLI` (titled `Server, CLI & Shortcuts`: Electron local vs. remote server switcher, `veyra` CLI config, macOS tray toggle, and rebindable `Keyboard Shortcuts`; See → `features.desktop-shell-capture`), and `Appearance` (Dark mode active).
