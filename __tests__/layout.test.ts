import {chunk, homeTileColumns, noteColumns} from '../src/utils/layout';

describe('noteColumns', () => {
  it('list: one column on phones, two on wide screens', () => {
    expect(noteColumns(393, 'list')).toBe(1);
    expect(noteColumns(851, 'list')).toBe(1);
    expect(noteColumns(915, 'list')).toBe(2);
  });
  it('grid: 2 / 3 / 4 columns by width', () => {
    expect(noteColumns(393, 'grid')).toBe(2);
    expect(noteColumns(599, 'grid')).toBe(2);
    expect(noteColumns(600, 'grid')).toBe(3);
    expect(noteColumns(899, 'grid')).toBe(3);
    expect(noteColumns(915, 'grid')).toBe(4);
  });
});

describe('homeTileColumns', () => {
  it('grows with the width', () => {
    expect(homeTileColumns(393)).toBe(2);
    expect(homeTileColumns(700)).toBe(3);
    expect(homeTileColumns(915)).toBe(4);
  });
});

describe('chunk', () => {
  it('splits into rows and keeps the order', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it('handles empty input and a row size below 1', () => {
    expect(chunk([], 3)).toEqual([]);
    expect(chunk([1, 2], 0)).toEqual([[1], [2]]);
  });
  it('one row when the size is larger than the list', () => {
    expect(chunk([1, 2], 5)).toEqual([[1, 2]]);
  });
});
