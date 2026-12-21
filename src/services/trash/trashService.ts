import AsyncStorage from '@react-native-async-storage/async-storage';
import {categoriesRepository, checklistsRepository, eventsRepository, foldersRepository, goalsRepository, habitsRepository, notesRepository, projectsRepository, tasksRepository} from '../../repositories';
import {currentUid} from '../../repositories/firestore/base';
import {collectAll} from '../../repositories/paging';
import type {BaseEntity, Page, PageRequest} from '../../models/common';
import {retentionCutoff, sortTrash, type TrashEntry, type TrashKind} from '../../utils/trash';

// All five repositories share the same base class, so the trash logic is written once.
type Item = BaseEntity & {title?: string; name?: string};
interface AnyRepo {
  listTrashed(req?: PageRequest): Promise<Page<Item>>;
  listExpired(cutoff: Date, size?: number): Promise<Page<Item>>;
  restore(id: string, expectedVersion: number): Promise<unknown>;
  hardDelete(id: string): Promise<void>;
  hardDeleteMany(ids: string[]): Promise<void>;
}
const REPOS: Record<TrashKind, AnyRepo> = {
  note: notesRepository as unknown as AnyRepo,
  task: tasksRepository as unknown as AnyRepo,
  checklist: checklistsRepository as unknown as AnyRepo,
  folder: foldersRepository as unknown as AnyRepo,
  category: categoriesRepository as unknown as AnyRepo,
  habit: habitsRepository as unknown as AnyRepo,
  goal: goalsRepository as unknown as AnyRepo,
  project: projectsRepository as unknown as AnyRepo,
  event: eventsRepository as unknown as AnyRepo,
};
const KINDS = Object.keys(REPOS) as TrashKind[];
const PER_KIND_CAP = 300;

const NAME_KINDS: TrashKind[] = ['folder', 'category', 'project'];
const titleOf = (kind: TrashKind, e: {title?: string; name?: string}) => (NAME_KINDS.includes(kind) ? e.name : e.title)?.trim() || (kind === 'note' ? 'Untitled' : 'Untitled ' + kind);

export const trashService = {
  /** Everything in the trash (up to 300 per type), newest deletion first. */
  async list(): Promise<TrashEntry[]> {
    const lists = await Promise.all(
      KINDS.map(async kind => {
        const items = await collectAll(cursor => REPOS[kind].listTrashed({pageSize: 100, cursor}), PER_KIND_CAP);
        return items.map<TrashEntry>(e => ({kind, id: e.id, title: titleOf(kind, e), deletedAt: e.deletedAt ?? e.updatedAt, version: e.version}));
      }),
    );
    return sortTrash(lists.flat());
  },

  restore: (e: TrashEntry) => REPOS[e.kind].restore(e.id, e.version),
  deleteForever: (e: TrashEntry) => REPOS[e.kind].hardDelete(e.id),

  /** Restores every entry; returns how many could not be restored (e.g. changed on another device). */
  async restoreAll(entries: TrashEntry[]): Promise<{restored: number; failed: number}> {
    let restored = 0;
    let failed = 0;
    for (const e of entries) {
      try {
        await trashService.restore(e);
        restored += 1;
      } catch {
        failed += 1;
      }
    }
    return {restored, failed};
  },

  /** Permanently deletes the given entries (grouped per type into batches). */
  async deleteMany(entries: TrashEntry[]): Promise<void> {
    for (const kind of KINDS) {
      const ids = entries.filter(e => e.kind === kind).map(e => e.id);
      if (ids.length) await REPOS[kind].hardDeleteMany(ids);
    }
  },

  /**
   * Automatic cleanup: permanently deletes trashed items older than the retention period (at most `maxPerType` per type per call).
   * There is no server in the free plan, so this runs on the device; see purgeIfDue.
   */
  async purgeExpired(retentionDays: number, now: Date = new Date(), maxPerType = 200): Promise<number> {
    const cutoff = retentionCutoff(now, retentionDays);
    let total = 0;
    for (const kind of KINDS) {
      const page = await REPOS[kind].listExpired(cutoff, Math.min(maxPerType, 100));
      const ids = page.items.map(e => e.id);
      if (ids.length) {
        await REPOS[kind].hardDeleteMany(ids);
        total += ids.length;
      }
    }
    return total;
  },

  /** Runs purgeExpired at most once every 12 hours per user (called when the app starts). Never throws. */
  async purgeIfDue(retentionDays: number, now: Date = new Date()): Promise<number> {
    try {
      const key = `trash.lastPurge.${currentUid()}`;
      const last = Number(await AsyncStorage.getItem(key)) || 0;
      if (now.getTime() - last < 12 * 3_600_000) return 0;
      const n = await trashService.purgeExpired(retentionDays, now);
      await AsyncStorage.setItem(key, String(now.getTime()));
      return n;
    } catch {
      return 0; // offline or transient error: try again next start
    }
  },
};
