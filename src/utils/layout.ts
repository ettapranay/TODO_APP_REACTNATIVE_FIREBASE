// Responsive layout rules (pure, unit-tested). Widths are in dp (what useWindowDimensions returns).
export type NotesLayout = 'list' | 'grid';

export const BREAKPOINT_MEDIUM = 600; // large phone in landscape / small tablet
export const BREAKPOINT_EXPANDED = 900; // phone landscape on tall phones / tablet

/** How many note cards sit side by side. List = one column (two on a wide screen), grid = 2 / 3 / 4 by width. */
export function noteColumns(width: number, layout: NotesLayout): number {
  if (layout === 'list') return width >= BREAKPOINT_EXPANDED ? 2 : 1;
  if (width < BREAKPOINT_MEDIUM) return 2;
  return width < BREAKPOINT_EXPANDED ? 3 : 4;
}

/** Columns of the dashboard tiles on the home screen. */
export function homeTileColumns(width: number): number {
  if (width < BREAKPOINT_MEDIUM) return 2;
  return width < BREAKPOINT_EXPANDED ? 3 : 4;
}

/** Splits a list into rows of `size` (the last row may be shorter). */
export function chunk<T>(items: T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size));
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n));
  return rows;
}

/** Widest a form / reading column should get on a large screen, so lines stay readable. */
export const MAX_FORM_WIDTH = 640;
