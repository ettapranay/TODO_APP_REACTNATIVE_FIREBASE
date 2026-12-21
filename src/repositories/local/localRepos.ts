// Local-first repositories: same method names as the Firestore repositories (so screens and services do not change), but every read
// and write goes to SQLite. Writes also queue a push; the sync engine sends them when the network allows.
import {BlockedError, ConflictError, NotFoundError, type BaseEntity, type Page, type PageRequest, type SortDirection, type SortField} from '../../models/common';
import type {Note, NoteInput} from '../../models/note';
import type {Task, TaskInput, TaskStatus} from '../../models/task';
import type {Category, CategoryInput, Checklist, ChecklistInput, Folder, FolderInput} from '../../models/organization';
import type {Habit, HabitInput} from '../../models/habit';
import type {Goal, GoalInput, GoalStatus} from '../../models/goal';
import type {Project, ProjectInput} from '../../models/project';
import type {Event, EventInput} from '../../models/event';
import type {BoardColumn} from '../../models/task';
import type {Entity, EntityKind} from '../../sync/kinds';
import type {LocalStore} from '../../sync/localStore';
import {newId} from '../../utils/id';
import {planCompletion} from '../../utils/recurrence';
import {toggleEntry as toggleHabitEntry, todayKey} from '../../utils/habits';
import {DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, collectAll} from '../paging';
import {
  categoryCreate,
  categoryUpdate,
  checklistCreate,
  checklistUpdate,
  eventCreate,
  eventUpdate,
  folderCreate,
  folderUpdate,
  goalCreate,
  goalUpdate,
  habitCreate,
  habitUpdate,
  noteCreate,
  noteUpdate,
  projectCreate,
  projectUpdate,
  restorePayload,
  softDeletePayload,
  taskCreate,
  taskUpdate,
  type CreateMeta,
  type Env,
} from '../payloads';

type Builders<TInput> = {
  create: (input: TInput, e: Env, meta?: CreateMeta) => Record<string, unknown>;
  update: (patch: TInput, expectedVersion: number, e: Env) => Record<string, unknown>;
};

export class LocalRepo<T extends BaseEntity, TInput> {
  constructor(
    protected readonly store: LocalStore,
    protected readonly kind: EntityKind,
    private readonly build: Builders<TInput>,
    protected readonly label: string,
    protected readonly now: () => number = Date.now,
    /** Folders and categories may be deleted without visiting the trash first; everything else may not. */
    private readonly mustBeTrashedFirst = true,
  ) {}

  /** The payload builders write timestamps through an "environment": locally the time is simply the device clock. */
  protected env(): Env {
    const at = new Date(this.now());
    return {serverTime: () => at, toTimestamp: d => d};
  }

  async create(input: TInput, opts?: CreateMeta & {id?: string}): Promise<string> {
    const id = opts?.id ?? newId();
    const doc = this.build.create(input, this.env(), opts);
    await this.store.insertLocal(this.kind, {id, ...doc} as unknown as Entity);
    return id;
  }

  async get(id: string): Promise<T | null> {
    return (await this.store.get(this.kind, id)) as unknown as T | null;
  }

  update(id: string, patch: TInput, expectedVersion: number) {
    return this.mutate(id, expectedVersion, v => this.build.update(patch, v, this.env()));
  }
  softDelete(id: string, expectedVersion: number) {
    return this.mutate(id, expectedVersion, v => softDeletePayload(v, this.env()));
  }
  restore(id: string, expectedVersion: number) {
    return this.mutate(id, expectedVersion, v => restorePayload(v, this.env()));
  }

  /** Optimistic concurrency against the LOCAL copy: `expectedVersion` is the version the caller last read. */
  protected mutate(id: string, expectedVersion: number, patch: (v: number) => Record<string, unknown>): Promise<void> {
    return this.store.tx(async s => {
      const cur = await s.get(this.kind, id);
      if (!cur) throw new NotFoundError(this.label);
      if (cur.version !== expectedVersion) throw new ConflictError();
      await s.saveLocal(this.kind, {...cur, ...patch(expectedVersion)} as Entity);
    });
  }

  async hardDelete(id: string): Promise<void> {
    await this.hardDeleteMany([id]);
  }
  hardDeleteMany(ids: string[]): Promise<void> {
    return this.store.tx(async s => {
      for (const id of ids) {
        const cur = await s.get(this.kind, id);
        if (!cur) continue;
        if (this.mustBeTrashedFirst && !cur.isDeleted) throw new Error(`${this.label} was not deleted. Move it to the trash first.`);
        await s.removeLocal(this.kind, id);
      }
    });
  }

  /** One page of rows. The cursor is simply the offset of the next page. */
  protected async page(where: string, params: (string | number | null)[], orderBy: string, req?: PageRequest): Promise<Page<T>> {
    const size = Math.min(req?.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    const offset = typeof req?.cursor === 'number' ? req.cursor : 0;
    const items = (await this.store.query(this.kind, {where, params, orderBy, limit: size, offset})) as unknown as T[];
    return {items, cursor: items.length === size ? offset + size : null};
  }

  listTrashed(req?: PageRequest) {
    return this.page('isDeleted = 1', [], 'deletedAt DESC', req);
  }
  listExpired(cutoff: Date, size = 100) {
    return this.page('isDeleted = 1 AND deletedAt < ?', [cutoff.getTime()], 'deletedAt DESC', {pageSize: size});
  }
  /** Every live (non-deleted) record: the local search corpus. No cap - local reads are free. */
  async listEverything(): Promise<T[]> {
    return (await this.store.query(this.kind, {where: 'isDeleted = 0', orderBy: 'updatedAt DESC'})) as unknown as T[];
  }
}

// ------------------------------------------------------------------------------------------------ notes
export class LocalNotesRepository extends LocalRepo<Note, NoteInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'note', {create: noteCreate, update: noteUpdate}, 'Note', now);
  }
  listActive(sort: SortField = 'updatedAt', page?: PageRequest, direction?: SortDirection) {
    const dir = (direction ?? (sort === 'title' ? 'asc' : 'desc')).toUpperCase();
    const order = sort === 'title' ? `title COLLATE NOCASE ${dir}, updatedAt DESC` : `${sort} ${dir}`;
    return this.page('isDeleted = 0 AND isArchived = 0', [], order, page);
  }
  listPinned(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isArchived = 0 AND isPinned = 1', [], 'updatedAt DESC', page);
  }
  listArchived(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isArchived = 1', [], 'updatedAt DESC', page);
  }
  listTrash(page?: PageRequest) {
    return this.listTrashed(page);
  }
  listAllActive(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'updatedAt DESC', page);
  }
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND folderId = ?', [folderId], 'updatedAt DESC', page);
  }
  listInCategory(categoryId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND categoryId = ?', [categoryId], 'updatedAt DESC', page);
  }
  listByFolder(folderId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND isArchived = 0 AND folderId = ?', [folderId], 'updatedAt DESC', page);
  }
}

// ------------------------------------------------------------------------------------------------ tasks
export class LocalTasksRepository extends LocalRepo<Task, TaskInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'task', {create: taskCreate, update: taskUpdate}, 'Task', now);
  }
  // Tasks without a due date have a NULL dueDate, which SQLite sorts first in ascending order (like Firestore).
  listOpen(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isCompleted = 0', [], 'dueDate ASC, updatedAt DESC', page);
  }
  listDueBetween(start: Date, end: Date, page?: PageRequest) {
    return this.page('isDeleted = 0 AND isCompleted = 0 AND dueDate >= ? AND dueDate < ?', [start.getTime(), end.getTime()], 'dueDate ASC', page);
  }
  listDueFrom(start: Date, page?: PageRequest) {
    return this.page('isDeleted = 0 AND isCompleted = 0 AND dueDate >= ?', [start.getTime()], 'dueDate ASC', page);
  }
  listOverdue(now: Date, page?: PageRequest) {
    return this.page('isDeleted = 0 AND isCompleted = 0 AND dueDate < ?', [now.getTime()], 'dueDate ASC', page);
  }
  listImportant(page?: PageRequest) {
    return this.page("isDeleted = 0 AND isCompleted = 0 AND priority IN ('high', 'urgent')", [], 'dueDate ASC, updatedAt DESC', page);
  }
  listCompleted(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isCompleted = 1', [], 'completedAt DESC', page);
  }
  listByStatus(status: TaskStatus, page?: PageRequest) {
    return this.page('isDeleted = 0 AND status = ?', [status], 'dueDate ASC', page);
  }
  listTrash(page?: PageRequest) {
    return this.listTrashed(page);
  }
  listAllActive(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'updatedAt DESC', page);
  }
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND folderId = ?', [folderId], 'updatedAt DESC', page);
  }
  listInCategory(categoryId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND categoryId = ?', [categoryId], 'updatedAt DESC', page);
  }
  /** `projectId` is not an indexed column (a project is a lighter-weight grouping than a folder), so this filters in memory. */
  async listInProject(projectId: string): Promise<Task[]> {
    return (await this.listEverything()).filter(t => t.projectId === projectId);
  }

  /**
   * Completes a task. Refuses if any task it `dependsOn` is not completed yet (BlockedError) - unless `force` is passed, for a
   * caller that already confirmed with the user. For a recurring task the completion and the creation of the next occurrence
   * happen in ONE local transaction, and the next occurrence has a deterministic id: a repeated tap fails the version check
   * (ConflictError), and even if it did not, an occurrence with that id already exists and is not created twice.
   * Returns the next occurrence's id, if any.
   */
  complete(task: Task, at: Date = new Date(this.now()), opts: {force?: boolean} = {}): Promise<string | null> {
    return this.store.tx(async s => {
      const cur = await s.get('task', task.id);
      if (!cur) throw new NotFoundError('Task');
      if (cur.version !== task.version) throw new ConflictError();
      if (!opts.force && task.dependsOn.length) {
        const deps = (await Promise.all(task.dependsOn.map(id => s.get('task', id)))) as unknown as (Task | null)[];
        const blocking = deps.filter((d): d is Task => !!d && !d.isDeleted && !d.isCompleted).map(d => d.title || 'Untitled task');
        if (blocking.length) throw new BlockedError(blocking);
      }
      const plan = planCompletion(task, at);
      const env = this.env();
      await s.saveLocal('task', {...cur, ...taskUpdate({status: 'completed'}, task.version, env)} as Entity);
      if (plan.next && plan.nextId) {
        if (!(await s.get('task', plan.nextId))) {
          await s.insertLocal('task', {id: plan.nextId, ...taskCreate(plan.next, env)} as unknown as Entity);
        }
      }
      return plan.nextId;
    });
  }
  reopen(task: Task) {
    return this.update(task.id, {status: 'pending'}, task.version);
  }
  moveToColumn(task: Task, column: BoardColumn) {
    return this.update(task.id, {boardColumn: column}, task.version);
  }
}

// ------------------------------------------------------------------------------------------------ checklists
export class LocalChecklistsRepository extends LocalRepo<Checklist, ChecklistInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'checklist', {create: checklistCreate, update: checklistUpdate}, 'Checklist', now);
  }
  listActive(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'updatedAt DESC', page);
  }
  listInFolder(folderId: string, page?: PageRequest) {
    return this.page('isDeleted = 0 AND folderId = ?', [folderId], 'updatedAt DESC', page);
  }
}

// ------------------------------------------------------------------------------------------------ habits
export class LocalHabitsRepository extends LocalRepo<Habit, HabitInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'habit', {create: habitCreate, update: habitUpdate}, 'Habit', now);
  }
  listActive(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isArchived = 0', [], 'updatedAt DESC', page);
  }
  listArchived(page?: PageRequest) {
    return this.page('isDeleted = 0 AND isArchived = 1', [], 'updatedAt DESC', page);
  }
  /** Toggles one day's entry (default: today). Reads and writes atomically so two rapid taps cannot race. */
  toggleEntry(habit: Habit, key: string = todayKey(new Date(this.now()))): Promise<void> {
    return this.mutate(habit.id, habit.version, v => habitUpdate({entries: toggleHabitEntry(habit.entries, key)}, v, this.env()));
  }
}

// ------------------------------------------------------------------------------------------------ goals
export class LocalGoalsRepository extends LocalRepo<Goal, GoalInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'goal', {create: goalCreate, update: goalUpdate}, 'Goal', now);
  }
  listActive(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'updatedAt DESC', page);
  }
  listByStatus(status: GoalStatus, page?: PageRequest) {
    return this.page('isDeleted = 0 AND status = ?', [status], 'updatedAt DESC', page);
  }
  linkTask(goal: Goal, taskId: string): Promise<void> {
    if (goal.linkedTaskIds.includes(taskId)) return Promise.resolve();
    return this.update(goal.id, {linkedTaskIds: [...goal.linkedTaskIds, taskId]}, goal.version);
  }
  unlinkTask(goal: Goal, taskId: string): Promise<void> {
    return this.update(goal.id, {linkedTaskIds: goal.linkedTaskIds.filter(id => id !== taskId)}, goal.version);
  }
}

// ------------------------------------------------------------------------------------------------ folders and categories
/** Detaches every record from a folder/category and trashes it, atomically (a local transaction: all or nothing). */
async function detachAndTrash(store: LocalStore, kind: 'folder' | 'category', id: string, expectedVersion: number, now: () => number): Promise<number> {
  const field = kind === 'folder' ? 'folderId' : 'categoryId';
  const env: Env = (() => {
    const at = new Date(now());
    return {serverTime: () => at, toTimestamp: d => d};
  })();
  return store.tx(async s => {
    const folder = await s.get(kind, id);
    if (!folder) throw new NotFoundError(kind === 'folder' ? 'Folder' : 'Category');
    if (folder.version !== expectedVersion) throw new ConflictError();
    let moved = 0;
    const kinds: {k: EntityKind; update: (patch: Record<string, null>, v: number, e: Env) => Record<string, unknown>}[] = [
      {k: 'note', update: noteUpdate as never},
      {k: 'task', update: taskUpdate as never},
      ...(kind === 'folder' ? [{k: 'checklist' as EntityKind, update: checklistUpdate as never}] : []),
    ];
    for (const {k, update} of kinds) {
      for (const e of await s.query(k, {where: `isDeleted = 0 AND ${field} = ?`, params: [id]})) {
        await s.saveLocal(k, {...e, ...update({[field]: null}, e.version, env)} as Entity);
        moved += 1;
      }
    }
    await s.saveLocal(kind, {...folder, ...softDeletePayload(folder.version, env)} as Entity);
    return moved;
  });
}

export class LocalFoldersRepository extends LocalRepo<Folder, FolderInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'folder', {create: folderCreate, update: folderUpdate}, 'Folder', now, false);
  }
  listAll(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'title COLLATE NOCASE ASC', page ?? {pageSize: 100});
  }
  deleteSafely(folder: Folder): Promise<number> {
    return detachAndTrash(this.store, 'folder', folder.id, folder.version, this.now);
  }
}

export class LocalCategoriesRepository extends LocalRepo<Category, CategoryInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'category', {create: categoryCreate, update: categoryUpdate}, 'Category', now, false);
  }
  listAll(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'title COLLATE NOCASE ASC', page ?? {pageSize: 100});
  }
  deleteSafely(category: Category): Promise<number> {
    return detachAndTrash(this.store, 'category', category.id, category.version, this.now);
  }
}

// ------------------------------------------------------------------------------------------------ projects
/**
 * Detaches every task from a project and trashes it, atomically. Unlike `detachAndTrash` above, `projectId` is not an indexed
 * SQLite column (see `listInProject`), so this filters tasks in memory instead of pushing the filter into SQL, and only tasks
 * are touched - a project does not apply to notes or checklists.
 */
async function detachProjectAndTrash(store: LocalStore, id: string, expectedVersion: number, now: () => number): Promise<number> {
  const env: Env = (() => {
    const at = new Date(now());
    return {serverTime: () => at, toTimestamp: d => d};
  })();
  return store.tx(async s => {
    const project = await s.get('project', id);
    if (!project) throw new NotFoundError('Project');
    if (project.version !== expectedVersion) throw new ConflictError();
    let moved = 0;
    for (const e of await s.query('task', {where: 'isDeleted = 0'})) {
      if (e.projectId !== id) continue;
      await s.saveLocal('task', {...e, ...taskUpdate({projectId: null}, e.version, env)} as Entity);
      moved += 1;
    }
    await s.saveLocal('project', {...project, ...softDeletePayload(project.version, env)} as Entity);
    return moved;
  });
}

export class LocalProjectsRepository extends LocalRepo<Project, ProjectInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'project', {create: projectCreate, update: projectUpdate}, 'Project', now, false);
  }
  listAll(page?: PageRequest) {
    return this.page('isDeleted = 0', [], 'title COLLATE NOCASE ASC', page ?? {pageSize: 100});
  }
  deleteSafely(project: Project): Promise<number> {
    return detachProjectAndTrash(this.store, project.id, project.version, this.now);
  }
}

// ------------------------------------------------------------------------------------------------ events
export class LocalEventsRepository extends LocalRepo<Event, EventInput> {
  constructor(store: LocalStore, now?: () => number) {
    super(store, 'event', {create: eventCreate, update: eventUpdate}, 'Event', now);
  }
  // Small personal dataset: calendar views load every event once (via the inherited listEverything()) and expand
  // recurring occurrences in memory, the same approach habits use for "is this due today".
}

export {collectAll};
