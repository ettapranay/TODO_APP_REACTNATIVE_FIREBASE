// Note colour palette. A note stores either a palette key or a '#RRGGBB' value in `color`.
// The same colour is used for the card and the editor background ("note background").
export type NoteColorKey = 'default' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'grey';

export const NOTE_COLORS: {key: NoteColorKey; label: string; light: string | null; dark: string | null}[] = [
  {key: 'default', label: 'Default', light: null, dark: null},
  {key: 'red', label: 'Red', light: '#FAD4D0', dark: '#5C2B29'},
  {key: 'orange', label: 'Orange', light: '#FCE0C4', dark: '#614A19'},
  {key: 'yellow', label: 'Yellow', light: '#FFF3B0', dark: '#635D19'},
  {key: 'green', label: 'Green', light: '#D3EFC9', dark: '#345920'},
  {key: 'teal', label: 'Teal', light: '#C6EDE8', dark: '#16504B'},
  {key: 'blue', label: 'Blue', light: '#CFE3FA', dark: '#2D555E'},
  {key: 'purple', label: 'Purple', light: '#E1D5F5', dark: '#42275E'},
  {key: 'pink', label: 'Pink', light: '#F8D5E6', dark: '#5B2245'},
  {key: 'grey', label: 'Grey', light: '#E3E3E3', dark: '#3C3F43'},
];

/** Resolved background for a note colour, or `fallback` for the default colour. */
export function noteBackground(color: string, dark: boolean, fallback: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  const c = NOTE_COLORS.find(x => x.key === color);
  return (dark ? c?.dark : c?.light) ?? fallback;
}

// Saturated colours for folders and categories (stored as '#RRGGBB'; 'default' = neutral grey).
export const ORG_COLORS = ['#9E9E9E', '#E53935', '#FB8C00', '#FDD835', '#43A047', '#00897B', '#1E88E5', '#8E24AA', '#D81B60', '#6D4C41'];
export const orgColor = (c: string | undefined | null) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : ORG_COLORS[0]);

// Text / highlight colours offered by the editor toolbar.
export const TEXT_COLORS = ['#000000', '#D32F2F', '#EF6C00', '#F9A825', '#2E7D32', '#00796B', '#1565C0', '#6A1B9A', '#AD1457', '#757575'];
export const HIGHLIGHT_COLORS = ['#FFF176', '#FFCC80', '#EF9A9A', '#A5D6A7', '#80DEEA', '#90CAF9', '#CE93D8', '#F48FB1', '#E0E0E0'];
export const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32];
