// Pure builders for Firestore write payloads. No React Native / Firebase imports: the SDK-specific bits are injected via
// `Env`, so the exact same code is exercised against the security rules in tests/ (web SDK) and in the app (RNFB).
import type {NoteInput} from '../models/note';
import type {Recurrence, TaskInput} from '../models/task';
import type {CategoryInput, ChecklistInput, FolderInput, ReminderInput, Preferences} from '../models/organization';
import type {HabitEntry, HabitInput} from '../models/habit';
import type {GoalInput} from '../models/goal';
import type {ProjectInput} from '../models/project';
import type {EventInput} from '../models/event';

export interface Env {
  /** Firestore server-timestamp sentinel (resolves to request.time on the server). */
  serverTime: () => unknown;
  /** Date -> Firestore Timestamp. */
  toTimestamp: (d: Date) => unknown;
}

export const LIMITS = {
  title: 300,
  content: 200_000,
  description: 20_000,
  name: 100,
  tags: 50,
  tagLength: 40,
  subtasks: 100,
  checklistItems: 500,
  itemText: 500,
  color: 20,
  habitEntries: 400,
  linkedTasks: 200,
  dependsOn: 20,
};

const fail = (m: string): never => {
  throw new Error(`Invalid data: ${m}`);
};

const str = (v: unknown, field: string, max: number): string => {
  if (typeof v !== 'string') return fail(`${field} must be text`);
  const t = v;
  if (t.length > max) return fail(`${field} is too long (max ${max})`);
  return t;
};
const ts = (d: Date | null | undefined, env: Env) => (d == null ? null : env.toTimestamp(d));
const idOrNull = (v: unknown, field: string) => (v == null ? null : str(v, field, 64));

export function normalizeTags(tags: string[]): string[] {
  const out = Array.from(new Set(tags.map(t => t.trim().toLowerCase()).filter(Boolean)));
  if (out.length > LIMITS.tags) fail(`too many tags (max ${LIMITS.tags})`);
  out.forEach(t => {
    if (t.length > LIMITS.tagLength) fail(`tag too long (max ${LIMITS.tagLength})`);
  });
  return out;
}

function recurrencePayload(r: Recurrence | null, env: Env) {
  if (!r) return null;
  if (!Number.isInteger(r.interval) || r.interval < 1 || r.interval > 365) fail('recurrence interval must be 1-365');
  if (r.freq === 'custom' && !r.unit) fail('custom recurrence needs a unit');
  const p: Record<string, unknown> = {freq: r.freq, interval: r.interval};
  if (r.unit) p.unit = r.unit;
  if (r.byWeekday?.length) p.byWeekday = r.byWeekday.map(Number);
  if (r.until) p.until = env.toTimestamp(r.until);
  return p;
}

// ---- field converters per entity (only keys present in the input are converted) ----
type Conv = (v: any, env: Env) => unknown;
const noteConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  content: v => str(v, 'content', LIMITS.content),
  contentFormat: v => (['plain', 'richtext', 'checklist'].includes(v) ? v : fail('contentFormat')),
  color: v => str(v, 'color', LIMITS.color),
  isPinned: v => !!v,
  isArchived: v => !!v,
  folderId: v => idOrNull(v, 'folderId'),
  categoryId: v => idOrNull(v, 'categoryId'),
  tags: v => normalizeTags(v),
};
const taskConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  priority: v => (['low', 'medium', 'high', 'urgent'].includes(v) ? v : fail('priority')),
  status: v => (['pending', 'in_progress', 'completed', 'cancelled'].includes(v) ? v : fail('status')),
  startDate: (v, e) => ts(v, e),
  dueDate: (v, e) => ts(v, e),
  reminderAt: (v, e) => ts(v, e),
  recurrence: (v, e) => recurrencePayload(v, e),
  folderId: v => idOrNull(v, 'folderId'),
  categoryId: v => idOrNull(v, 'categoryId'),
  projectId: v => idOrNull(v, 'projectId'),
  subtasks: (v: {id: string; title: string; done: boolean}[]) => {
    if (v.length > LIMITS.subtasks) fail('too many subtasks');
    return v.map(s => ({id: str(s.id, 'subtask id', 64), title: str(s.title, 'subtask title', LIMITS.title), done: !!s.done}));
  },
  dependsOn: (v: string[]) => {
    if (!Array.isArray(v) || v.length > LIMITS.dependsOn) fail('dependsOn');
    return v.map(id => str(id, 'dependsOn id', 64));
  },
  boardColumn: v => (['backlog', 'todo', 'in_progress', 'review'].includes(v) ? v : fail('boardColumn')),
};
const nameConv: Record<string, Conv> = {
  name: v => {
    const n = str(v, 'name', LIMITS.name).trim();
    return n || fail('name is required');
  },
  color: v => str(v, 'color', LIMITS.color),
};
const checklistConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  items: (v: {id: string; text: string; done: boolean; order: number}[]) => {
    if (v.length > LIMITS.checklistItems) fail('too many checklist items');
    return v.map(i => ({id: str(i.id, 'item id', 64), text: str(i.text, 'item text', LIMITS.itemText), done: !!i.done, order: Math.trunc(i.order)}));
  },
  moveCompleted: v => !!v,
  noteId: v => idOrNull(v, 'noteId'),
  folderId: v => idOrNull(v, 'folderId'),
};
const reminderConv: Record<string, Conv> = {
  targetType: v => (['task', 'note'].includes(v) ? v : fail('targetType')),
  targetId: v => str(v, 'targetId', 64),
  remindAt: (v: Date, e) => e.toTimestamp(v),
  snoozedUntil: (v, e) => ts(v, e),
  isActive: v => !!v,
  repeatFreq: v => (['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(v) ? v : fail('repeatFreq')),
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const habitConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  frequency: v => (['daily', 'weekly', 'monthly'].includes(v) ? v : fail('frequency')),
  byWeekday: (v: number[]) => {
    if (!Array.isArray(v) || v.length > 7) fail('byWeekday');
    return v.map(Number).map(n => (Number.isInteger(n) && n >= 0 && n <= 6 ? n : fail('byWeekday')));
  },
  byMonthday: (v: number[]) => {
    if (!Array.isArray(v) || v.length > 31) fail('byMonthday');
    return v.map(Number).map(n => (Number.isInteger(n) && n >= 1 && n <= 31 ? n : fail('byMonthday')));
  },
  color: v => str(v, 'color', LIMITS.color),
  folderId: v => idOrNull(v, 'folderId'),
  isArchived: v => !!v,
  entries: (v: HabitEntry[]) => {
    if (!Array.isArray(v)) fail('entries');
    const out = v.map(e => {
      if (!e || !DATE_KEY_RE.test(e.date)) fail('entry date');
      return {date: e.date, done: !!e.done};
    });
    return out.length > LIMITS.habitEntries ? out.slice(out.length - LIMITS.habitEntries) : out;
  },
};
const goalConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  targetDate: (v, e) => ts(v, e),
  status: v => (['active', 'completed', 'abandoned'].includes(v) ? v : fail('status')),
  progressMode: v => (['manual', 'fromTasks'].includes(v) ? v : fail('progressMode')),
  manualProgressPercent: v => (Number.isInteger(v) && v >= 0 && v <= 100 ? v : fail('manualProgressPercent')),
  linkedTaskIds: (v: string[]) => {
    if (!Array.isArray(v) || v.length > LIMITS.linkedTasks) fail('linkedTaskIds');
    return v.map(id => str(id, 'linked task id', 64));
  },
  folderId: v => idOrNull(v, 'folderId'),
};
const eventConv: Record<string, Conv> = {
  title: v => str(v, 'title', LIMITS.title),
  description: v => str(v, 'description', LIMITS.description),
  startAt: (v, e) => e.toTimestamp(v as Date),
  endAt: (v, e) => e.toTimestamp(v as Date),
  allDay: v => !!v,
  location: v => str(v, 'location', LIMITS.name),
  color: v => str(v, 'color', LIMITS.color),
  folderId: v => idOrNull(v, 'folderId'),
  reminderAt: (v, e) => ts(v, e),
  recurrence: (v, e) => recurrencePayload(v, e),
};

function convert(input: Record<string, unknown>, conv: Record<string, Conv>, env: Env) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    const c = conv[k];
    if (!c) fail(`unknown field "${k}"`);
    out[k] = c(v, env);
  }
  return out;
}

// ---- create ----
export interface CreateMeta {
  /** Preserve the original creation time when pushing an offline-created record (must not be in the future). */
  createdAt?: Date;
  deviceId?: string;
}

function createBase(env: Env, meta?: CreateMeta) {
  return {
    createdAt: meta?.createdAt ? env.toTimestamp(meta.createdAt) : env.serverTime(),
    updatedAt: env.serverTime(),
    version: 1,
    isDeleted: false,
    deletedAt: null,
    ...(meta?.deviceId ? {deviceId: meta.deviceId} : {}),
  };
}

export function noteCreate(input: NoteInput, env: Env, meta?: CreateMeta) {
  return {
    title: '',
    content: '',
    contentFormat: 'plain',
    color: 'default',
    isPinned: false,
    isArchived: false,
    folderId: null,
    categoryId: null,
    tags: [],
    ...convert(input, noteConv, env),
    ...createBase(env, meta),
  };
}

export function taskCreate(input: TaskInput, env: Env, meta?: CreateMeta) {
  const base = {
    title: '',
    description: '',
    priority: 'medium',
    status: 'pending',
    startDate: null,
    dueDate: null,
    reminderAt: null,
    recurrence: null,
    folderId: null,
    categoryId: null,
    projectId: null,
    subtasks: [],
    dependsOn: [],
    boardColumn: 'todo',
    ...convert(input, taskConv, env),
  } as Record<string, unknown>;
  const done = base.status === 'completed';
  return {
    ...base,
    isCompleted: done,
    completedAt: done ? env.serverTime() : null,
    ...createBase(env, meta),
  };
}

export const folderCreate = (input: FolderInput, env: Env, meta?: CreateMeta) => ({
  name: '',
  color: 'default',
  ...convert(input, nameConv, env),
  ...createBase(env, meta),
});
export const categoryCreate = folderCreate as (input: CategoryInput, env: Env, meta?: CreateMeta) => ReturnType<typeof folderCreate>;
export const projectCreate = folderCreate as (input: ProjectInput, env: Env, meta?: CreateMeta) => ReturnType<typeof folderCreate>;

export const checklistCreate = (input: ChecklistInput, env: Env, meta?: CreateMeta) => ({
  title: '',
  description: '',
  items: [],
  moveCompleted: false,
  noteId: null,
  folderId: null,
  ...convert(input, checklistConv, env),
  ...createBase(env, meta),
});

export const habitCreate = (input: HabitInput, env: Env, meta?: CreateMeta) => ({
  title: '',
  description: '',
  frequency: 'daily',
  byWeekday: [],
  byMonthday: [],
  color: '#9E9E9E',
  folderId: null,
  isArchived: false,
  entries: [],
  ...convert(input, habitConv, env),
  ...createBase(env, meta),
});

export const goalCreate = (input: GoalInput, env: Env, meta?: CreateMeta) => ({
  title: '',
  description: '',
  targetDate: null,
  status: 'active',
  progressMode: 'manual',
  manualProgressPercent: 0,
  linkedTaskIds: [],
  folderId: null,
  ...convert(input, goalConv, env),
  ...createBase(env, meta),
});

export function eventCreate(input: EventInput, env: Env, meta?: CreateMeta) {
  const now = new Date();
  const startAt = input.startAt ?? now;
  const endAtRaw = input.endAt ?? new Date(now.getTime() + 3_600_000);
  const endAt = endAtRaw.getTime() < startAt.getTime() ? startAt : endAtRaw;
  return {
    title: '',
    description: '',
    allDay: false,
    location: '',
    color: '#1976D2',
    folderId: null,
    reminderAt: null,
    recurrence: null,
    ...convert(input, eventConv, env),
    startAt: env.toTimestamp(startAt),
    endAt: env.toTimestamp(endAt),
    ...createBase(env, meta),
  };
}

export const reminderCreate = (input: ReminderInput, env: Env, meta?: CreateMeta) => ({
  snoozedUntil: null,
  isActive: true,
  repeatFreq: 'none',
  ...convert(input, reminderConv, env),
  ...createBase(env, meta),
});

// ---- update ----
// Every update bumps `version` by exactly one relative to the version the caller READ. The security rules require that,
// so a stale write is rejected by the server instead of silently overwriting a newer change (see ConflictError).
function updateMeta(expectedVersion: number, env: Env) {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) fail('expectedVersion');
  return {updatedAt: env.serverTime(), version: expectedVersion + 1};
}

export const noteUpdate = (patch: NoteInput, expectedVersion: number, env: Env) => ({
  ...convert(patch, noteConv, env),
  ...updateMeta(expectedVersion, env),
});

export function taskUpdate(patch: TaskInput, expectedVersion: number, env: Env) {
  const p = convert(patch, taskConv, env);
  const extra: Record<string, unknown> = {};
  if (patch.status !== undefined) {
    const done = patch.status === 'completed';
    extra.isCompleted = done;
    extra.completedAt = done ? env.serverTime() : null;
  }
  return {...p, ...extra, ...updateMeta(expectedVersion, env)};
}

export const folderUpdate = (patch: FolderInput, v: number, env: Env) => ({...convert(patch, nameConv, env), ...updateMeta(v, env)});
export const categoryUpdate = folderUpdate;
export const projectUpdate = folderUpdate as (patch: ProjectInput, v: number, env: Env) => ReturnType<typeof folderUpdate>;
export const checklistUpdate = (patch: ChecklistInput, v: number, env: Env) => ({...convert(patch, checklistConv, env), ...updateMeta(v, env)});
export const reminderUpdate = (patch: ReminderInput, v: number, env: Env) => ({...convert(patch, reminderConv, env), ...updateMeta(v, env)});
export const habitUpdate = (patch: HabitInput, v: number, env: Env) => ({...convert(patch, habitConv, env), ...updateMeta(v, env)});
export const goalUpdate = (patch: GoalInput, v: number, env: Env) => ({...convert(patch, goalConv, env), ...updateMeta(v, env)});

export function eventUpdate(patch: EventInput, expectedVersion: number, env: Env) {
  const p = convert(patch, eventConv, env);
  // Clamp only when the caller sends both in the same patch (the editor always does); a single-field patch is trusted as-is.
  if (patch.startAt && patch.endAt && patch.endAt.getTime() < patch.startAt.getTime()) p.endAt = p.startAt;
  return {...p, ...updateMeta(expectedVersion, env)};
}

export const softDeletePayload = (v: number, env: Env) => ({isDeleted: true, deletedAt: env.serverTime(), ...updateMeta(v, env)});
export const restorePayload = (v: number, env: Env) => ({isDeleted: false, deletedAt: null, ...updateMeta(v, env)});

// ---- preferences (single document users/{uid}/settings/preferences, no versioning) ----
export function preferencesPayload(p: Partial<Preferences>, env: Env) {
  const out: Record<string, unknown> = {};
  if (p.defaultNoteColor !== undefined) out.defaultNoteColor = str(p.defaultNoteColor, 'defaultNoteColor', LIMITS.color);
  if (p.defaultSort !== undefined) out.defaultSort = ['updatedAt', 'createdAt', 'title'].includes(p.defaultSort) ? p.defaultSort : fail('defaultSort');
  if (p.defaultTaskPriority !== undefined) out.defaultTaskPriority = ['low', 'medium', 'high', 'urgent'].includes(p.defaultTaskPriority) ? p.defaultTaskPriority : fail('defaultTaskPriority');
  if (p.trashRetentionDays !== undefined) out.trashRetentionDays = Number.isInteger(p.trashRetentionDays) && p.trashRetentionDays >= 1 && p.trashRetentionDays <= 365 ? p.trashRetentionDays : fail('trashRetentionDays');
  if (p.moveCompletedChecklistItems !== undefined) out.moveCompletedChecklistItems = !!p.moveCompletedChecklistItems;
  if (p.remindersEnabled !== undefined) out.remindersEnabled = !!p.remindersEnabled;
  if (p.defaultSnoozeMinutes !== undefined) out.defaultSnoozeMinutes = Number.isInteger(p.defaultSnoozeMinutes) && p.defaultSnoozeMinutes >= 1 && p.defaultSnoozeMinutes <= 1440 ? p.defaultSnoozeMinutes : fail('defaultSnoozeMinutes');
  out.updatedAt = env.serverTime();
  return out;
}
