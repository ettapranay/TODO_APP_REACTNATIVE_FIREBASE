// Local full-text-ish search (pure, no React Native / Firebase imports).
// Firestore cannot search inside text, so search runs over an in-memory corpus loaded from Firestore (and, from M10, from the
// local SQLite copy). Matching is case- and accent-insensitive; every word of the query must match somewhere (AND).
import type {Note} from '../models/note';
import type {Task} from '../models/task';
import type {Checklist, Folder} from '../models/organization';
import {richContentToPlain} from './richText';

export type SearchKind = 'note' | 'task' | 'checklist';
export type MatchField = 'title' | 'content' | 'items' | 'tags' | 'folder';

export interface SearchDoc {
  kind: SearchKind;
  id: string;
  title: string;
  body: string; // note text / task description / checklist description
  items: string[]; // checklist items, task subtasks
  tags: string[];
  folderId: string | null;
  folderName: string;
  categoryId: string | null;
  archived: boolean;
  completed: boolean;
  updatedAt: Date;
}

export interface SearchFilters {
  kinds?: SearchKind[]; // default: all
  includeArchived?: boolean; // default false (archived notes hidden)
  includeCompleted?: boolean; // default true
  folderId?: string | null; // undefined = any
  categoryId?: string | null;
  tag?: string;
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  matchedIn: MatchField[];
  snippet: string;
}

export function normalize(s: string): string {
  let out = s;
  try {
    out = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch {
    // very old engines: fall back to plain lower-casing
  }
  return out.toLowerCase();
}

export const tokenize = (q: string): string[] => normalize(q).split(/\s+/).filter(Boolean);

export function buildDocs(notes: Note[], tasks: Task[], checklists: Checklist[], folders: Folder[]): SearchDoc[] {
  const folderName = new Map(folders.map(f => [f.id, f.name]));
  const fname = (id: string | null) => (id ? folderName.get(id) ?? '' : '');
  return [
    ...notes.map<SearchDoc>(n => ({
      kind: 'note',
      id: n.id,
      title: n.title,
      body: n.contentFormat === 'richtext' ? richContentToPlain(n.content) : n.content,
      items: [],
      tags: n.tags,
      folderId: n.folderId,
      folderName: fname(n.folderId),
      categoryId: n.categoryId,
      archived: n.isArchived,
      completed: false,
      updatedAt: n.updatedAt,
    })),
    ...tasks.map<SearchDoc>(t => ({
      kind: 'task',
      id: t.id,
      title: t.title,
      body: t.description,
      items: t.subtasks.map(s => s.title),
      tags: [],
      folderId: t.folderId,
      folderName: fname(t.folderId),
      categoryId: t.categoryId,
      archived: false,
      completed: t.isCompleted,
      updatedAt: t.updatedAt,
    })),
    ...checklists.map<SearchDoc>(c => ({
      kind: 'checklist',
      id: c.id,
      title: c.title,
      body: c.description,
      items: c.items.map(i => i.text),
      tags: [],
      folderId: c.folderId,
      folderName: fname(c.folderId),
      categoryId: null,
      archived: false,
      completed: false,
      updatedAt: c.updatedAt,
    })),
  ];
}

const WEIGHT = {title: 6, titleWord: 4, tags: 5, folder: 4, items: 3, content: 2};

/** Does `token` occur in `text` (already normalised)? Word-start matches score higher than mid-word matches. */
function where(text: string, token: string): 0 | 1 | 2 {
  const i = text.indexOf(token);
  if (i < 0) return 0;
  return i === 0 || /[^a-z0-9]/.test(text[i - 1]) ? 2 : 1;
}

function makeSnippet(source: string, norm: string, token: string, radius = 40): string {
  const i = norm.indexOf(token);
  if (i < 0) return source.slice(0, radius * 2).replace(/\s+/g, ' ').trim();
  const from = Math.max(0, i - radius);
  const to = Math.min(source.length, i + token.length + radius);
  return `${from > 0 ? '…' : ''}${source.slice(from, to).replace(/\s+/g, ' ').trim()}${to < source.length ? '…' : ''}`;
}

export function passesFilters(d: SearchDoc, f: SearchFilters): boolean {
  if (f.kinds && f.kinds.length && !f.kinds.includes(d.kind)) return false;
  if (d.archived && !f.includeArchived) return false;
  if (d.completed && f.includeCompleted === false) return false;
  if (f.folderId !== undefined && d.folderId !== f.folderId) return false;
  if (f.categoryId !== undefined && d.categoryId !== f.categoryId) return false;
  if (f.tag && !d.tags.some(t => normalize(t) === normalize(f.tag!))) return false;
  return true;
}

/** Ranked hits for `query` (empty query -> no hits). Newer items win ties. */
export function search(docs: SearchDoc[], query: string, filters: SearchFilters = {}): SearchHit[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const hits: SearchHit[] = [];
  for (const d of docs) {
    if (!passesFilters(d, filters)) continue;
    const title = normalize(d.title);
    const body = normalize(d.body);
    const items = d.items.map(normalize);
    const tags = d.tags.map(normalize);
    const folder = normalize(d.folderName);
    let score = 0;
    const matched = new Set<MatchField>();
    let snippet = '';
    let ok = true;
    for (const t of tokens) {
      let best = 0;
      const wt = where(title, t);
      if (wt) {
        best = Math.max(best, wt === 2 ? WEIGHT.title + WEIGHT.titleWord : WEIGHT.title);
        matched.add('title');
      }
      if (tags.some(x => x.includes(t))) {
        best = Math.max(best, WEIGHT.tags);
        matched.add('tags');
      }
      if (folder && folder.includes(t)) {
        best = Math.max(best, WEIGHT.folder);
        matched.add('folder');
      }
      const itemIdx = items.findIndex(x => x.includes(t));
      if (itemIdx >= 0) {
        best = Math.max(best, WEIGHT.items);
        matched.add('items');
        if (!snippet) snippet = makeSnippet(d.items[itemIdx], items[itemIdx], t);
      }
      if (body.includes(t)) {
        best = Math.max(best, WEIGHT.content);
        matched.add('content');
        if (!snippet) snippet = makeSnippet(d.body, body, t);
      }
      if (!best) {
        ok = false;
        break;
      }
      score += best;
    }
    if (!ok) continue;
    if (!snippet) snippet = d.body.replace(/\s+/g, ' ').trim().slice(0, 80);
    hits.push({doc: d, score, matchedIn: [...matched], snippet});
  }
  return hits.sort((a, b) => b.score - a.score || b.doc.updatedAt.getTime() - a.doc.updatedAt.getTime());
}

/** Type-ahead suggestions: tags, folder names and title words that start with the last typed word. */
export function suggest(docs: SearchDoc[], partial: string, recent: string[] = [], max = 8): string[] {
  const p = normalize(partial).trim();
  if (!p) return recent.slice(0, max);
  const last = p.split(/\s+/).pop()!;
  const out = new Map<string, string>(); // normalised -> display
  const add = (s: string) => {
    const n = normalize(s);
    if (n !== last && n.startsWith(last) && !out.has(n)) out.set(n, s);
  };
  recent.forEach(r => normalize(r).startsWith(p) && out.set(normalize(r), r));
  for (const d of docs) {
    d.tags.forEach(add);
    if (d.folderName) add(d.folderName);
    d.title.split(/\s+/).forEach(w => w.length > 2 && add(w.replace(/[^\p{L}\p{N}]/gu, '')));
  }
  return [...out.values()].slice(0, max);
}

/** Distinct tags (with counts) among docs, most used first. */
export function tagCounts(docs: SearchDoc[]): {tag: string; count: number}[] {
  const m = new Map<string, number>();
  docs.forEach(d => d.tags.forEach(t => m.set(t, (m.get(t) ?? 0) + 1)));
  return [...m.entries()].map(([tag, count]) => ({tag, count})).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export const MAX_RECENT_SEARCHES = 10;
/** Adds `q` to the front of the recent list (dedupe, case-insensitive, capped). */
export function pushRecent(recent: string[], q: string): string[] {
  const t = q.trim();
  if (!t) return recent;
  return [t, ...recent.filter(r => normalize(r) !== normalize(t))].slice(0, MAX_RECENT_SEARCHES);
}
