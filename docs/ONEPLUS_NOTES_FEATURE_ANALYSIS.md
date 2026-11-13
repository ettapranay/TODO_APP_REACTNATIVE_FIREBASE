# OnePlus Notes – Feature Analysis

**Method:** black-box functional/UX reference only. No proprietary code, assets or branding are used.

**Evidence status:** NO Android device was connected (`adb devices -l` returned an empty list) so OnePlus Notes
could NOT be inspected. Everything below is based on generally documented behaviour of OnePlus/OxygenOS Notes and
common notes-app conventions. Every row is therefore **Needs verification** until tested on a real device.
No screen-by-screen observations (loading/empty states, transitions) have been recorded; none are claimed.

| # | Feature | Screen | Interaction | Expected behaviour | Navigation | Data required | Priority | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Note list (grid/list) | Home | Scroll, tap card | Cards show title, snippet, date, color | Tap -> editor | Notes | P0 | Needs verification |
| 2 | Create note | Home FAB | Tap + | Opens empty editor, autosaves on exit | Editor | Notes | P0 | Needs verification |
| 3 | Rich text (bold/italic/underline/strike, headings, lists, align) | Editor toolbar | Select text, tap format | Formatting persists on reopen | - | Structured content JSON | P0 | Needs verification |
| 4 | Checklist / to-do items | Editor | Toggle checklist, tick items | Item strike-through, progress | - | ChecklistItems | P0 | Needs verification |
| 5 | Reminders | Editor / Task | Pick date-time | Local notification at time | Notification -> item | TaskReminders | P0 | Needs verification |
| 6 | Folders / categories | Drawer/Home | Create, rename, move | Notes grouped; safe delete | Folder details | NoteFolders | P0 | Needs verification |
| 7 | Search | Home | Type query | Match title/content/items | Result -> editor | FTS/LIKE index | P0 | Needs verification |
| 8 | Pin | Note menu | Long-press / menu | Pinned section on top | - | IsPinned | P1 | Needs verification |
| 9 | Archive / Trash | Menu | Move, restore, delete forever | Soft delete, retention | Trash screen | IsArchived/IsDeleted | P1 | Needs verification |
| 10 | Sort / filter | Home menu | Choose order | Created / modified / A-Z | - | prefs | P1 | Needs verification |
| 11 | Colors / backgrounds | Editor menu | Pick | Persist per note | - | Color, Background | P1 | Needs verification |
| 12 | Share | Editor menu | Share | Android share sheet (text) | OS sheet | - | P1 | Needs verification |
| 13 | Image attachments / camera | Editor | Attach | Inline/thumbnail, delete | Preview | Attachments | P1 | Needs verification |
| 14 | Handwriting / drawing | Editor | Draw | Stroke canvas | - | Attachment (PNG/JSON) | P2 | Needs verification (device dependent) |
| 15 | Lock / encrypted notes | Menu | Set PIN/biometric | Hidden notes | - | - | P3 | Unconfirmed; out of scope unless verified |
| 16 | Cloud sync (vendor) | Settings | - | Vendor account sync | - | - | n/a | Replaced by our own SQL Server sync |

## To complete this document
Connect a device with OnePlus Notes (USB debugging on), then walk every screen and update Status to
Confirmed / Unavailable, adding transitions, dialogs, bottom sheets, empty/loading states and screenshots.
