// Pure checklist logic (no React Native / Firebase imports): easy to unit-test.
import type {ChecklistItem} from '../models/organization';
import type {Subtask} from '../models/task';

export const MAX_ITEMS = 500;
export const MAX_CHECKLIST_TO_TASK_ITEMS = 100; // a task holds at most 100 subtasks

export interface Progress {
  done: number;
  total: number;
  percent: number; // 0..100, rounded
}

export function progress(items: ChecklistItem[]): Progress {
  const total = items.length;
  const done = items.filter(i => i.done).length;
  return {done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100)};
}

/** Re-number `order` as 0..n-1 following the current array order. */
export function renumber(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((it, i) => (it.order === i ? it : {...it, order: i}));
}

/** Items in stored order (by `order`, ties keep insertion order). */
export function inOrder(items: ChecklistItem[]): ChecklistItem[] {
  return items
    .map((it, idx) => ({it, idx}))
    .sort((a, b) => a.it.order - b.it.order || a.idx - b.idx)
    .map(x => x.it);
}

/** What the user sees: with `moveCompleted` the completed items sink to the bottom (each group keeps its own order). */
export function displayItems(items: ChecklistItem[], moveCompleted: boolean): ChecklistItem[] {
  const ordered = inOrder(items);
  if (!moveCompleted) return ordered;
  return [...ordered.filter(i => !i.done), ...ordered.filter(i => i.done)];
}

export function addItem(items: ChecklistItem[], text: string, id: string): ChecklistItem[] {
  const t = text.trim();
  if (!t) return items;
  if (items.length >= MAX_ITEMS) throw new Error(`A checklist can have at most ${MAX_ITEMS} items.`);
  return renumber([...inOrder(items), {id, text: t, done: false, order: items.length}]);
}

export const editItem = (items: ChecklistItem[], id: string, text: string): ChecklistItem[] =>
  items.map(i => (i.id === id ? {...i, text} : i));

export const toggleItem = (items: ChecklistItem[], id: string): ChecklistItem[] =>
  items.map(i => (i.id === id ? {...i, done: !i.done} : i));

export const removeItem = (items: ChecklistItem[], id: string): ChecklistItem[] => renumber(inOrder(items).filter(i => i.id !== id));

/** Moves the item with `id` one step up (-1) or down (+1) within the stored order. No-op at the ends. */
export function moveItem(items: ChecklistItem[], id: string, direction: -1 | 1): ChecklistItem[] {
  const list = inOrder(items);
  const from = list.findIndex(i => i.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return items;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return renumber(next);
}

/** Drops blank items (a blank row left behind while editing is not worth saving). */
export const withoutBlankItems = (items: ChecklistItem[]): ChecklistItem[] => renumber(inOrder(items).filter(i => i.text.trim() !== ''));

export const setAllDone = (items: ChecklistItem[], done: boolean): ChecklistItem[] => items.map(i => (i.done === done ? i : {...i, done}));

/** Task subtasks built from checklist items (completed state is kept). Throws when it would not fit in one task. */
export function toSubtasks(items: ChecklistItem[]): Subtask[] {
  const list = inOrder(items).filter(i => i.text.trim() !== '');
  if (list.length > MAX_CHECKLIST_TO_TASK_ITEMS) {
    throw new Error(`Only checklists with up to ${MAX_CHECKLIST_TO_TASK_ITEMS} items can be converted to a task.`);
  }
  return list.map(i => ({id: i.id, title: i.text.trim().slice(0, 300), done: i.done}));
}
