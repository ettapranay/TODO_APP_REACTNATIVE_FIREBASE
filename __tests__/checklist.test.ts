import type {ChecklistItem} from '../src/models/organization';
import {
  addItem,
  displayItems,
  editItem,
  inOrder,
  moveItem,
  progress,
  removeItem,
  setAllDone,
  toggleItem,
  toSubtasks,
  withoutBlankItems,
} from '../src/utils/checklist';

const shopping = (): ChecklistItem[] => [
  {id: 'a', text: 'Milk', done: false, order: 0},
  {id: 'b', text: 'Rice', done: false, order: 1},
  {id: 'c', text: 'Eggs', done: false, order: 2},
  {id: 'd', text: 'Bread', done: true, order: 3},
];
const ids = (l: ChecklistItem[]) => l.map(i => i.id).join('');

describe('checklist logic', () => {
  test('progress counts and rounds', () => {
    expect(progress(shopping())).toEqual({done: 1, total: 4, percent: 25});
    expect(progress([])).toEqual({done: 0, total: 0, percent: 0});
    expect(progress(setAllDone(shopping(), true)).percent).toBe(100);
    expect(progress([{id: 'x', text: 't', done: true, order: 0}, {id: 'y', text: 't', done: false, order: 1}, {id: 'z', text: 't', done: false, order: 2}]).percent).toBe(33);
  });

  test('add appends, trims, ignores blanks, keeps order numbers dense', () => {
    const next = addItem(shopping(), '  Butter  ', 'e');
    expect(next.at(-1)).toEqual({id: 'e', text: 'Butter', done: false, order: 4});
    expect(addItem(shopping(), '   ', 'z')).toHaveLength(4);
  });

  test('add enforces the 500 item limit', () => {
    const many = Array.from({length: 500}, (_, i) => ({id: `i${i}`, text: 't', done: false, order: i}));
    expect(() => addItem(many, 'one more', 'x')).toThrow(/at most 500/);
  });

  test('edit, toggle and remove', () => {
    expect(editItem(shopping(), 'a', 'Oat milk')[0].text).toBe('Oat milk');
    expect(toggleItem(shopping(), 'a')[0].done).toBe(true);
    expect(toggleItem(toggleItem(shopping(), 'd'), 'd')[3].done).toBe(true); // double toggle is a no-op
    const removed = removeItem(shopping(), 'b');
    expect(ids(removed)).toBe('acd');
    expect(removed.map(i => i.order)).toEqual([0, 1, 2]);
  });

  test('reorder moves one step and stops at the ends', () => {
    expect(ids(moveItem(shopping(), 'c', -1))).toBe('acbd');
    expect(ids(moveItem(shopping(), 'a', 1))).toBe('bacd');
    expect(moveItem(shopping(), 'a', -1)).toEqual(shopping());
    expect(moveItem(shopping(), 'd', 1)).toEqual(shopping());
    expect(moveItem(shopping(), 'nope', 1)).toEqual(shopping());
    expect(moveItem(shopping(), 'c', -1).map(i => i.order)).toEqual([0, 1, 2, 3]);
  });

  test('display order: completed items sink only when the preference is on', () => {
    const items = toggleItem(shopping(), 'a'); // Milk and Bread done
    expect(ids(displayItems(items, false))).toBe('abcd');
    expect(ids(displayItems(items, true))).toBe('bcad');
  });

  test('stored order is respected even if the array is shuffled', () => {
    const shuffled = [shopping()[2], shopping()[0], shopping()[3], shopping()[1]];
    expect(ids(inOrder(shuffled))).toBe('abcd');
  });

  test('blank items are dropped before saving', () => {
    const list = editItem(shopping(), 'b', '   ');
    expect(ids(withoutBlankItems(list))).toBe('acd');
  });

  test('conversion to task subtasks keeps text, order and done state', () => {
    expect(toSubtasks(shopping())).toEqual([
      {id: 'a', title: 'Milk', done: false},
      {id: 'b', title: 'Rice', done: false},
      {id: 'c', title: 'Eggs', done: false},
      {id: 'd', title: 'Bread', done: true},
    ]);
    const big = Array.from({length: 101}, (_, i) => ({id: `i${i}`, text: 't', done: false, order: i}));
    expect(() => toSubtasks(big)).toThrow(/up to 100/);
  });
});
