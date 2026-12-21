import type {Note} from '../src/models/note';
import type {Task} from '../src/models/task';
import type {Checklist, Folder} from '../src/models/organization';
import {buildDocs, normalize, pushRecent, search, suggest, tagCounts, tokenize} from '../src/utils/search';

const base = {version: 1, isDeleted: false, deletedAt: null, createdAt: new Date(2026, 0, 1), updatedAt: new Date(2026, 5, 1)};
const note = (o: Partial<Note>): Note => ({...base, id: 'n', title: '', content: '', contentFormat: 'plain', color: 'default', isPinned: false, isArchived: false, folderId: null, categoryId: null, tags: [], ...o});
const task = (o: Partial<Task>): Task => ({
  ...base, id: 't', title: '', description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null, dueDate: null, reminderAt: null,
  recurrence: null, folderId: null, categoryId: null, projectId: null, subtasks: [], dependsOn: [], boardColumn: 'todo', completedAt: null, ...o,
});
const list = (o: Partial<Checklist>): Checklist => ({...base, id: 'c', title: '', description: '', items: [], moveCompleted: false, noteId: null, folderId: null, ...o});
const folder = (id: string, name: string): Folder => ({...base, id, name, color: 'default'});
const rich = (text: string) => JSON.stringify({type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text}]}]});

const folders = [folder('f1', 'Work'), folder('f2', 'Personal')];
const docs = buildDocs(
  [
    note({id: 'n1', title: 'Project ideas', content: 'Build a Notes app with Firebase', tags: ['work', 'ideas'], folderId: 'f1'}),
    note({id: 'n2', title: 'Café menu', content: rich('Crème brûlée and espresso'), contentFormat: 'richtext', folderId: 'f2'}),
    note({id: 'n3', title: 'Old stuff', content: 'project archive', isArchived: true, tags: ['work']}),
    note({id: 'n4', title: 'Meeting notes', content: 'Discuss roadmap', updatedAt: new Date(2026, 8, 1)}),
  ],
  [
    task({id: 't1', title: 'Write project report', description: 'Quarterly numbers', folderId: 'f1', subtasks: [{id: 's', title: 'collect figures', done: false}]}),
    task({id: 't2', title: 'Buy milk', isCompleted: true, status: 'completed'}),
  ],
  [list({id: 'c1', title: 'Shopping List', items: [{id: 'i', text: 'Milk', done: false, order: 0}, {id: 'j', text: 'Bread', done: true, order: 1}]})],
  folders,
);
const ids = (q: string, f = {}) => search(docs, q, f).map(h => h.doc.id);

describe('search', () => {
  test('normalisation: case and accents are ignored', () => {
    expect(normalize('CAFÉ Crème')).toBe('cafe creme');
    expect(tokenize('  Hello   World ')).toEqual(['hello', 'world']);
    expect(ids('cafe')).toEqual(['n2']);
    expect(ids('CREME BRULEE')).toEqual(['n2']); // rich-text content is searched as plain text
  });

  test('searches note titles, content, tags, folder names, task titles/descriptions, subtasks and checklist items', () => {
    expect(ids('firebase')).toEqual(['n1']);
    expect(ids('ideas')).toEqual(['n1']); // tag
    expect(ids('quarterly')).toEqual(['t1']); // task description
    expect(ids('figures')).toEqual(['t1']); // subtask
    expect(ids('bread')).toEqual(['c1']); // checklist item
    expect(ids('personal')).toEqual(['n2']); // folder name of the note
    expect(ids('shopping')).toEqual(['c1']);
  });

  test('every word must match (AND), in any order and any field', () => {
    expect(ids('project work')).toEqual(expect.arrayContaining(['n1']));
    expect(ids('firebase quarterly')).toEqual([]);
    expect(ids('notes firebase')).toEqual(['n1']);
  });

  test('ranking: a title hit beats a tag hit beats a content hit; newer wins ties', () => {
    const rank = buildDocs(
      [
        note({id: 'content', title: 'Zebra', content: 'about apples today', updatedAt: new Date(2026, 1, 1)}),
        note({id: 'tag', title: 'Yak', tags: ['apples'], updatedAt: new Date(2026, 1, 1)}),
        note({id: 'title', title: 'Apples', updatedAt: new Date(2026, 1, 1)}),
        note({id: 'title-new', title: 'Apples again', updatedAt: new Date(2026, 6, 1)}),
      ],
      [],
      [],
      [],
    );
    expect(search(rank, 'apples').map(h => h.doc.id)).toEqual(['title-new', 'title', 'tag', 'content']);
    const scores = search(rank, 'apples').map(h => h.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  test('a word-start match scores higher than a match in the middle of a word', () => {
    const d = buildDocs([note({id: 'a', title: 'Pineapple'}), note({id: 'b', title: 'Apple pie'})], [], [], []);
    expect(search(d, 'apple').map(h => h.doc.id)).toEqual(['b', 'a']);
  });

  test('archived notes are hidden unless requested; completed tasks can be excluded', () => {
    expect(ids('archive')).toEqual([]);
    expect(ids('archive', {includeArchived: true})).toEqual(['n3']);
    expect(ids('milk')).toEqual(expect.arrayContaining(['t2', 'c1']));
    expect(ids('milk', {includeCompleted: false})).toEqual(['c1']);
  });

  test('filters: kind, folder, tag, "no folder"', () => {
    expect(ids('project', {kinds: ['task']})).toEqual(['t1']);
    expect(ids('project', {folderId: 'f1'}).sort()).toEqual(['n1', 't1']);
    expect(ids('notes', {folderId: null})).toEqual(['n4']); // only items without a folder
    expect(ids('project', {tag: 'IDEAS'})).toEqual(['n1']);
  });

  test('snippets show the text around the match', () => {
    const hit = search(docs, 'espresso')[0];
    expect(hit.snippet.toLowerCase()).toContain('espresso');
    expect(hit.matchedIn).toContain('content');
    expect(search(docs, 'bread')[0].matchedIn).toEqual(['items']);
  });

  test('empty, whitespace and non-matching queries return nothing', () => {
    expect(search(docs, '')).toEqual([]);
    expect(search(docs, '   ')).toEqual([]);
    expect(search(docs, 'zzzzqq')).toEqual([]);
  });

  test('suggestions come from tags, folder names and title words; recent searches first', () => {
    expect(suggest(docs, 'wo')).toEqual(expect.arrayContaining(['work']));
    expect(suggest(docs, 'per')).toEqual(['Personal']);
    expect(suggest(docs, 'zzz')).toEqual([]);
    expect(suggest(docs, '', ['alpha', 'beta'])).toEqual(['alpha', 'beta']);
    expect(suggest(docs, 'pro', ['project plan'])[0]).toBe('project plan');
  });

  test('recent searches: newest first, de-duplicated ignoring case, capped at 10', () => {
    expect(pushRecent(['b', 'a'], 'A')).toEqual(['A', 'b']);
    expect(pushRecent([], '  ')).toEqual([]);
    let r: string[] = [];
    for (let i = 0; i < 15; i++) r = pushRecent(r, `q${i}`);
    expect(r).toHaveLength(10);
    expect(r[0]).toBe('q14');
  });

  test('tag counts', () => {
    expect(tagCounts(docs)[0]).toEqual({tag: 'work', count: 2});
  });
});
