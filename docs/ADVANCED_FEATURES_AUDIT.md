# Advanced features — audit, gap analysis & roadmap

This document is Phase 1–3 of the requested expansion: a repository audit, a feature gap matrix, and a milestone roadmap for turning the app from an offline notes/tasks/checklists app into a Keep + Calendar + Notion + Todoist-style product. **No source files were changed to produce this document.** See [FEATURES.md](FEATURES.md) for what already exists and [FEATURE_COMPARISON.md](FEATURE_COMPARISON.md) for the prior, deliberate scope decisions this expansion revisits.

## Phase 1 — repository audit (summary)

- **Client**: React Native 0.88 / React 19 / TypeScript, React Native Paper (M3), React Navigation, Zustand, react-hook-form + zod.
- **Local DB**: `@op-engineering/op-sqlite`, schema in `src/sync/schema.ts` — one generic `entities(kind, id, json, ...)` table + `outbox` + `meta` + `conflicts`. **This is the key architectural fact for the gap analysis below**: new record kinds (events, habits, goals, projects…) that fit "JSON document with a version counter" can reuse this table and the existing sync engine almost for free, by adding a new `kind`. Kinds that need binary data (attachments, audio, drawings) or relational joins (task dependencies, collaboration ACLs) cannot — they need new tables/columns and real migrations.
- **Sync**: `src/sync/engine.ts`, `merge.ts`, `retry.ts` — push/pull engine, 3-way field merge, exponential backoff, optimistic concurrency via a version counter. Generic across kinds already.
- **Backend**: Firebase **Spark (free) plan** — Auth + Firestore only. No Cloud Storage, no Cloud Functions. `FEATURE_COMPARISON.md` records that attachments/voice/drawing/widgets/app-lock were previously scoped **out** specifically because Storage requires the paid Blaze plan.
- **Security**: `firestore.rules`, validated field-by-field, per-user ownership (`users/{uid}/...`), 30 rules-emulator tests.
- **Reminders**: Notifee exact alarms, task-only.
- **Editor**: TipTap in a WebView, HTML-based (not a block model).
- **Tests**: 139 Jest unit tests + 30 rules tests, no Detox/e2e, no CI config found in-repo.
- **No backend server, no AI integration, no OAuth integrations, no native widget module, no biometrics library** currently in `package.json` or `android/`.

## Phase 2 — gap analysis

Status legend: ✅ done · 🟡 partial/reusable · ⛔ missing, needs new infra.

### Module 1 — Advanced notes

| Feature | Status | Missing work | Notes |
|---|---|---|---|
| Image/PDF/document attachments | ⛔ | `Attachment` model, blob storage, upload/download sync | **Needs Firebase Storage → Blaze plan**, or a non-Firebase object store |
| Multiple attachments/note | ⛔ | Attachment↔note relation | depends on above |
| Image preview/full-screen viewer | ⛔ | UI only | depends on above |
| Voice recording + playback | ⛔ | recorder/player lib, `VoiceNote` model, blob storage | mic permission; Storage dependency |
| Speech-to-text | ⛔ | STT API call | cloud STT (Google/other) → backend call, ongoing cost per minute |
| Drawing/handwriting | ⛔ | canvas lib (e.g. Skia), new stored format | new native dependency |
| Block-based editor | ⛔ | `NoteBlock` model + editor rewrite | current editor is HTML/TipTap, not blocks — this is a rewrite, not an add-on |
| Tables & code blocks | ⛔ | TipTap extensions (`@tiptap/extension-table`, code-block w/ lowlight) | moderate, compatible with current editor |
| Note templates | ⛔ | simple content presets | low effort |
| Note version history | ⛔ | `NoteVersion` model, snapshot-on-save, sync | storage growth to manage |
| Internal note links | ⛔ | `NoteLink` model, editor mention UI | moderate |
| Advanced filtering | 🟡 | extend existing `utils/search.ts` filters | low effort |

### Module 2 — Advanced calendar

Requires a dedicated **`Event`** model — current `CalendarScreen` only visualizes tasks by due date; it must not be overloaded to mean "event."

| Feature | Status | Missing work |
|---|---|---|
| Day / 3-day / week / agenda / year views | ⛔ | new screens; month view exists for tasks only |
| Event CRUD, all-day, locations, colors | ⛔ | `Event` model + repo/service/screens, reuse `noteColors.ts` pattern |
| Recurring events | 🟡 | reuse `utils/recurrence.ts` engine against `Event` |
| Multiple reminders/event | 🟡 | extend `reminders/plan.ts` to accept arrays and an `event` kind |
| Multiple calendars | ⛔ | `Calendar`/`CalendarConnection` model |
| Drag-and-drop scheduling | ⛔ | gesture library, non-trivial RN gesture work |
| Task time-blocking | ⛔ | `Event` referencing `taskId`, or vice versa |
| Conflict detection | ⛔ | overlap check on Event write |
| Google Calendar integration | ⛔ | OAuth2 client, Calendar API, token storage, **explicit two-way sync-loop prevention (req. #19)** — this is its own subproject |

### Module 3 — Advanced task management

| Feature | Status | Missing work |
|---|---|---|
| Kanban board + columns | ⛔ | current `status` enum (pending/in_progress/completed/cancelled) doesn't match Backlog/To Do/In Progress/Review/Completed — needs a new `boardColumn` field or enum migration |
| Drag-and-drop | ⛔ | gesture/reorder library |
| Natural-language task creation | ⛔ | date/time parsing (e.g. `chrono-node`) for simple cases; full NLU needs the AI backend (Module 5) |
| Task dependencies | ⛔ | `TaskDependency` model, cycle detection, completion gating |
| Task templates | ⛔ | low effort |
| Projects | ⛔ | `Project` model, `projectId` on tasks |
| Task grouping/filters | 🟡 | folders exist; extend `utils/taskViews.ts` |
| Workload management | ⛔ | low value single-user (no assignees exist); mostly an aggregation view |

### Module 4 — Habits & goals

All ⛔, but **this is the cheapest module to build** — `Habit`, `HabitEntry`, `Goal`, `GoalTask` are plain JSON documents that slot into the existing `entities`/`outbox`/sync machinery with no schema migration. Work is mostly: streak-calculation logic, a calendar-heatmap UI, goal-progress aggregation, and a report screen over already-synced data.

### Module 5 — AI personal assistant

All ⛔, and **architecturally the largest module**. Hard requirement from your own spec ("never expose API keys in the mobile app, use a secure backend") means this needs server-side code:

- A callable backend (Firebase **Cloud Functions → Blaze plan**, or an external small service) holding the LLM API key.
- `AIConversation` / `AIMessage` models, synced like any other entity for history.
- Each capability (summarize, rewrite, grammar, titles, note→checklist, text→tasks, Q&A over notes, schedule generation, action-item extraction) is a prompt + the user's own data fetched server-side after verifying the caller's Firebase Auth token.
- "Overdue tasks" / "suggest priorities" need no AI at all — plain queries; worth building without AI first.
- Meeting transcription reuses Module 1's STT.

### Module 6 — Smart search

Local full-text search already exists (`utils/search.ts`) and should stay AI-independent. Semantic search needs embeddings — generated server-side (same backend as Module 5) and compared client-side with cosine similarity over a small per-user dataset (no vector DB needed at this scale). Attachment/transcript search depends on Modules 1 and 5.

### Module 7 — Additional features

| Feature | Status | Missing work |
|---|---|---|
| Home-screen widgets | ⛔ | native Android App Widget (Kotlin) + bridge, or `react-native-android-widget` |
| Quick capture / share-into-app | ⛔ | Android intent-filter + share-target handling |
| Web clipper | ⛔ | realistically a separate browser-extension project |
| PDF export | ⛔ | `react-native-html-to-pdf` or similar |
| Markdown import/export | ⛔ | TipTap JSON ↔ Markdown converter |
| JSON backup/restore | ⛔ | moderate — existing `payloads.ts` schemas make validation straightforward |
| Biometric lock / PIN | ⛔ | `react-native-biometrics` + secure local PIN hash; local-only, no Storage/Blaze dependency |
| Productivity dashboard | ⛔ | aggregation UI over Module 3/4 data |
| Shared notes / collaboration | ⛔ | **major**: `Collaboration` model, membership + role permissions, and a rewritten Firestore rules model (per-document ACL instead of per-user subcollection) — req. #20 forbids weakening the existing rules while adding this |
| Desktop/web companion | ⛔ | `editor-web/` today only builds the note-editor HTML bundle, not an app — a real companion is its own frontend project |

## The one blocker behind most of this

**Firebase Storage and Cloud Functions both require upgrading from the Spark (free) to the Blaze (pay-as-you-go) plan.** That single decision gates:

- Module 1: attachments, voice notes
- Module 5: the AI backend (can't ship without it — API keys can't live in the app)
- Module 6: semantic search (needs the same backend)
- Module 7's AI-adjacent pieces

Everything else (habits/goals, Kanban, biometric/PIN lock, templates, backup/export, calendar UI without Google sync) can be built on the current free plan.

## Phase 3 — roadmap, sequenced by dependency and risk

| # | Milestone | Needs Blaze? | Relative size |
|---|---|---|---|
| M1 | Habits & goals (Module 4) | No | Small — reuses existing sync engine as-is |
| M2 | Advanced task management: Kanban, projects, dependencies, templates (Module 3, minus NL creation) | No | Medium |
| M3 | Calendar rewrite: `Event` model, day/week/agenda/year views, conflict detection, time-blocking (Module 2, minus Google sync) | No | Medium–large |
| M4 | Local-only hardening: biometric/PIN lock, JSON backup/restore, PDF/Markdown export (parts of Module 7) | No | Small–medium |
| M5 | **Decision + infra**: upgrade to Blaze, stand up the backend (Cloud Functions), pick an AI provider and get an API key | Yes | Infra, not features |
| M6 | Attachments: images/PDF/documents, viewer (Module 1 part A) | Yes | Medium |
| M7 | Voice notes, speech-to-text, drawing/handwriting, block editor + tables/code blocks (Module 1 part B) | Yes | Large |
| M8 | AI assistant: chat, summarize/rewrite/grammar/titles, note→checklist, text→tasks, Q&A, schedules (Module 5) | Yes | Large |
| M9 | Semantic search + natural-language task creation (Module 6, remainder of Module 3) | Yes | Medium |
| M10 | Google Calendar integration (remainder of Module 2) | Yes (OAuth infra) | Large, external API risk |
| M11 | Widgets, quick capture, web clipper (Module 7 remainder) | No (widgets/capture) / separate project (clipper) | Medium–large, native work |
| M12 | Shared notes & collaboration + rules redesign (Module 7 remainder) | No extra cost, but highest **security** risk | Large, needs careful rules work |

This is realistically many weeks-to-months of senior-level work across 12 milestones, not a single implementation pass — each milestone above should go through its own design → implement → test → acceptance cycle, same as your M1–M14 so far.
