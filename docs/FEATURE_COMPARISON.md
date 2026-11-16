# Feature comparison

Original idea: a notes-and-tasks app in the spirit of OnePlus Notes, with an original design (no OnePlus assets).
`ONEPLUS_NOTES_FEATURE_ANALYSIS.md` records what was analysed. "Tested" means tested on the Android 15 emulator unless stated;
details in `TEST_CASES.md` and `ANDROID_DEVICE_TEST_REPORT.md`.

| OnePlus Notes feature | This application | Implementation | Testing | Missing / limits |
|---|---|---|---|---|
| Note list | All notes (list or grid, pinned section, sort by modified / created / A-Z) | Done | Device + unit | none |
| Rich text | TipTap editor: bold, italic, underline, strike, H1-H3, bullet / numbered lists, alignment, text size, text colour, highlight; plain-text mode | Done | Device + unit | no tables, no inline images |
| Checklists | Checklists with progress, reorder, "move completed to bottom", convert to task | Done | Device + unit | checklist-in-a-note body is not used |
| Reminders | Task reminders: presets (at due time, 10 min, 1 h, 1 day, morning of due date, custom), notification with Mark done / Snooze 10 min, works with the app closed, survives reboot | Done (tasks only) | Device (Android 15) + unit | notes have no reminders; Android 12 or older and battery managers not tested |
| Tasks | Priorities, status, subtasks, start / due date and time, recurrence (daily / weekly / monthly / yearly / custom), calendar | Done | Device + unit | no task dependencies, no assignees |
| Folders | Folders and categories, safe delete (items are detached, never deleted) | Done | Device + unit + rules | one folder per item |
| Search | Local full search across notes, tasks, checklists, tags, folders; filters; recent searches | Done | Device + unit | no search inside attachments (there are none) |
| Pin / Archive / Trash | Pin, archive (notes), one Trash for all five types with retention 7-90 days and automatic cleanup | Done | Device + unit | cleanup runs on the phone (no server) |
| Offline and sync | SQLite on the phone is the source of truth; background sync with Firestore; field-level merge; conflict copies | Done | Device + unit (simulated two devices) | two real devices not tested |
| Account | Email + password sign-up, sign-in, reset link, per-user data and rules | Done | Device + rules | no social sign-in, no 2-step verification |
| Themes and layout | Light / dark / system, landscape, large fonts, responsive columns | Done | Device | tablets not tested |
| Note colours, tags, share | 10 note colours, tags, share as text | Done | Device | share is text only |
| Attachments (images, documents) | Not implemented | Not started | n/a | Out of scope: storing files needs Cloud Storage, which for new Firebase projects has required the paid Blaze plan (check the current Firebase pricing page); the project is kept on the free Spark plan |
| Drawing / handwriting | Not implemented | Not started | n/a | Out of scope |
| Voice notes | Not implemented | Not started | n/a | Out of scope |
| Home-screen widget, lock-screen notes | Not implemented | Not started | n/a | Out of scope |
| App lock / encrypted notes | Not implemented | Not started | n/a | The phone database is not encrypted (Android app sandbox only) |
