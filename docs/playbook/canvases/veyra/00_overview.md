---
visual:
  status: Active — Steps 03, 07, and 08 Open
  created: 2026-11-22
  as-of: 2026-11-30
  lang: en
---
# Veyra: Focus and Progress Cockpit

> **Open work:** Step 03 ([03_ecosystem_loop.md](03_ecosystem_loop.md)) — remaining ecosystem items (`T3 Code Focus Mode Filter` and `Dedicated iOS App`). Step 07 ([07_session_feedback_and_side_work.md](07_session_feedback_and_side_work.md)) — Veyra feedback capture and side work in the post-block summary, Q1 open. Step 08 ([08_calendar_blocks.md](08_calendar_blocks.md)) — Granola post-meeting follow-up open.
>
> Living map of remaining work only. Shipped product truth lives in [docs/VISION.md](../../../VISION.md) and [docs/knowledge/README.md](../../../knowledge/README.md).

## Open Work {#open updated=2026-11-30}

- **Step 03 — [Ecosystem loop: T3 Code, auto-summary, and iOS](03_ecosystem_loop.md):** Remaining open scope is `T3 Code Focus Mode Filter` (`focus.started` thread/project filter) and `Dedicated iOS App`. (Menu bar active project icon & controls, event hooks listener + post-block auto-summary, inline Notion link picker, and macOS Focus Mode presence have shipped.)
- **Step 07 — [Veyra feedback and side work](07_session_feedback_and_side_work.md):** Tag Veyra feedback in one keystroke from anywhere (also mid-session), collect it in one list, and show other projects touched during the block beside the auto-summary. Shipped; Q1 open on hotkey session start.
- **Step 08 — [Accepted calendar events as blocks and meeting auto-focus](08_calendar_blocks.md):** Accepted-only Outlook sync, unified calendar blocks, and desktop meeting auto-start/end notifications shipped. Remaining open follow-up: post-meeting Granola note/summary attachment via the hook pipeline.
- **Deferred optimizations & follow-ups (tracked in [docs/agent/gaps.md](../../../agent/gaps.md)):** Live dark-mode Figma screenshot pass for target-design views, web bundle code-splitting, and Light mode UI polish.

## Phase Map {#phases updated=2026-11-30}

| Step | Scope | Status & Durable Owner |
| --- | --- | --- |
| 00 | Vision, seven core principles, and non-goals | Done — [docs/VISION.md](../../../VISION.md) |
| 01 | Native macOS pure neutral dark design system & Figma screens (synced with built app) | Done — [design-system-tokens.md](../../../knowledge/architecture/design-system-tokens.md) |
| 02 | Lean MVP + daily-driver polish: SQLite core, Hono server + live Outlook CLI/ICS sync + webhooks, global `veyra` CLI + T3 skill, Web/Electron cockpit (with global `⌘⇧P` & `⌥K` Liquid Glass floating windows, installable `Veyra.app`), Docker | Done — [docs/knowledge/README.md](../../../knowledge/README.md) |
| 03 | [Ecosystem loop: T3 Code, auto-summary, and iOS](03_ecosystem_loop.md) | Open |
| 04 | Richer Personal & Company goals, top-level `Goals` view & drawers, `GoalChip`, unified `ColorPicker`, closing lifecycle & measure history | Done — [domain-invariants.md](../../../knowledge/architecture/domain-invariants.md), [design-system-tokens.md](../../../knowledge/architecture/design-system-tokens.md), [cockpit-views.md](../../../knowledge/features/cockpit-views.md) |
| 05 | Capacity prioritization (`Room today`, `Fit Line`, suggested order, `Tell someone`, `Drop reason`, `Day look back`, `Focus` sense check, learning loop) | Done — [domain-invariants.md](../../../knowledge/architecture/domain-invariants.md), [cockpit-views.md](../../../knowledge/features/cockpit-views.md) |
| 06 | Four-chapter Weekly Review rework, project weekly time (`weeklyTimeMinutes`, 8-week chart, `Plan` Week Time Strip), and `review.completed` auto-sync | Done — [review-and-rollover.md](../../../knowledge/features/review-and-rollover.md), [cockpit-views.md](../../../knowledge/features/cockpit-views.md), [calendar-sync-webhooks.md](../../../knowledge/interfaces/calendar-sync-webhooks.md) |
| 07 | [Veyra feedback capture and side work in the post-block summary](07_session_feedback_and_side_work.md) | Shipped (Q1 open) |
| 08 | [Accepted calendar events as blocks and meeting auto-focus](08_calendar_blocks.md) | Shipped (Granola follow-up open) |
| 09 | Direct calendar drag/resize/create/split, retroactive focus switches, and meeting overrun guardrails | Done — [domain-invariants.md](../../../knowledge/architecture/domain-invariants.md), [http-sse-api.md](../../../knowledge/interfaces/http-sse-api.md), [cockpit-views.md](../../../knowledge/features/cockpit-views.md), [desktop-shell-capture.md](../../../knowledge/features/desktop-shell-capture.md) |
| 10 | Lightweight block priority (`High / Normal / Low`) across cards, editors, context menu, CLI, and `suggestedOrder` | Done — [domain-invariants.md](../../../knowledge/architecture/domain-invariants.md), [http-sse-api.md](../../../knowledge/interfaces/http-sse-api.md), [cli-and-agent-skill.md](../../../knowledge/interfaces/cli-and-agent-skill.md), [cockpit-views.md](../../../knowledge/features/cockpit-views.md) |
