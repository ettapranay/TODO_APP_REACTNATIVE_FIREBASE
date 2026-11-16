import type {Page} from '../models/common';

/** Reads every page of `fetch` (capped) into one array. Works with any cursor type. */
export async function collectAll<T>(fetch: (cursor: unknown | null) => Promise<Page<T>>, cap = 2000): Promise<T[]> {
  const out: T[] = [];
  let cursor: unknown | null = null;
  do {
    const p: Page<T> = await fetch(cursor);
    out.push(...p.items);
    cursor = p.cursor;
  } while (cursor && out.length < cap);
  return out;
}

export const DEFAULT_PAGE_SIZE = 30;
export const MAX_PAGE_SIZE = 100;
