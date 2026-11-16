# UI / UX design

An original Material 3 design (React Native Paper) in a teal palette. It is inspired by the *idea* of a simple notes-and-tasks app;
no OnePlus artwork, icons, fonts or text are used.

## Principles
* **One tap to the thing you want:** the home screen is a dashboard of tiles plus a search bar and a "+" button for note / task / checklist.
* **Never lose text:** notes autosave; conflicts keep both versions; destructive actions go to the Trash first.
* **State is never carried by colour alone:** selected chips show a check mark and a filled background, overdue tasks say "Overdue", the sync icon changes shape.
* **Works offline, says so:** the cloud icon in the Home app bar shows up to date / syncing / offline / error; details are one tap away.
* **Adapts to the phone:** light and dark themes, system font size, portrait and landscape.

## Theme
| | Light | Dark |
|---|---|---|
| Primary | `#00696B` | `#4DDADC` |
| Primary container | `#9CF1F3` | `#004F51` |
| Background / surface | `#F4FAFA` | `#0E1415` |
| Error | `#BA1A1A` | `#FFB4AB` |

The choice (Light / Dark / System) is in Profile. Note colours (10 pastels per theme) are defined in `src/theme/noteColors.ts`; priority colours in `src/theme/priority.ts`.

## Navigation
Auth stack (Onboarding, Login, Register, Forgot password) and a main stack: Home, Notes, Note editor, Checklists, Checklist editor, Tasks, Task detail,
Task editor, Calendar, Search, Folders / Categories, Collection detail, Trash, Profile. Opening a reminder notification goes straight to the task.

## Layout rules (M12)
Implemented in `src/utils/layout.ts` (unit-tested) so they are the same everywhere:

| Width (dp) | Home tiles | Notes: list | Notes: grid |
|---|---|---|---|
| < 600 (phone portrait) | 2 columns | 1 column | 2 columns |
| 600 - 899 | 3 | 1 | 3 |
| >= 900 (phone landscape, tablet) | 4 | 2 | 4 |

* The notes list can be switched between **list** and **grid** with the button in its app bar; the choice is remembered.
* Forms (Profile, task form, login...) stay at most 640 dp wide and centred on wide screens.
* Rows of cards are equal width; the last row is padded so a single card is not stretched.
* **Large fonts:** choice controls that could truncate ("Medium", "Modified", "30 days") are wrapping chips (`FilterChip`) rather than segmented buttons; list items allow several lines.
* **Landscape editing:** Android's full-screen keyboard mode is disabled on every text field (`disableFullscreenUI`); in the note editor the app bar steps aside while the keyboard is open in landscape so the text and the formatting toolbar remain visible.

## Components
* `FilterChip` - filter / choice chip: outlined when off, filled + check mark when on, `accessibilityState.selected`.
* `NoteCard` (list or grid cell), `TaskCard`, `ChecklistCard` - rounded 16 dp cards, note colour as background, pending-upload icon while a change is not yet synced.
* `SyncIndicator` / `SyncStatusDialog` - sync state, last sync, waiting / refused changes, retry, full resync, conflict notice.
* `ReminderSettings` - notification permission state, enable, test notification.
* `ScreenContainer` - keyboard-aware scrolling form page (Android 15 edge-to-edge: keyboard height is measured, not assumed).

## Accessibility
* Icon-only buttons have an `accessibilityLabel` (pin / unpin, colour, tags, share, more actions, sort, profile, sync status, calendar, restore / delete in the trash...).
* Touch targets are the Paper defaults (48 dp); note-colour swatches are 44 dp with a 4 dp margin and announce "<colour> note colour" as a radio.
* Text uses the system font scale; tested at 1.5x.
* Contrast: all text uses theme `onSurface` / `onPrimaryContainer` pairs; note pastel backgrounds are light/dark variants with dark/light text.

## Not done / known gaps
* No tablet-specific two-pane layout (lists simply use more columns).
* No drag-and-drop reordering of notes; checklists have a reorder mode.
* TalkBack was not run; labels were added from a code review and checked on screen with the accessibility tree dump only.
* Images, drawing and voice notes are not part of this app.
