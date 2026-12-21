import {CachesDirectoryPath, readFile, writeFile} from '@dr.pogodin/react-native-fs';
import Share from 'react-native-share';
import {errorCodes, isErrorWithCode, pick, types} from '@react-native-documents/picker';
import {parseBackup, serializeBackup, toInput} from '../../utils/backup';
import type {EntityKind} from '../../sync/kinds';
import {KINDS} from '../../sync/kinds';
import {categoriesRepository, checklistsRepository, eventsRepository, foldersRepository, goalsRepository, habitsRepository, notesRepository, projectsRepository, tasksRepository} from '../../repositories';

interface AnyRepo {
  listEverything(): Promise<unknown[]>;
  create(input: unknown): Promise<string>;
}
const REPOS: Record<EntityKind, AnyRepo> = {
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

export const backupService = {
  /** Every live (non-deleted) record of every kind, as one JSON string. Trash is intentionally excluded. */
  async exportBackup(): Promise<string> {
    const entries = await Promise.all(KINDS.map(async k => [k, await REPOS[k].listEverything()] as const));
    const dataByKind = Object.fromEntries(entries) as Partial<Record<EntityKind, unknown[]>>;
    return serializeBackup(dataByKind);
  },

  /** Additive restore: every record becomes a brand-new item (no overwrite/merge). Malformed records are skipped and counted. */
  async importBackup(json: string): Promise<{created: number; failed: number; firstError?: string}> {
    const file = parseBackup(json);
    let created = 0;
    let failed = 0;
    let firstError: string | undefined;
    for (const kind of KINDS) {
      for (const record of file.kinds[kind] ?? []) {
        try {
          await REPOS[kind].create(toInput(kind, record));
          created += 1;
        } catch (e) {
          failed += 1;
          if (!firstError) firstError = e instanceof Error ? e.message : String(e);
        }
      }
    }
    return {created, failed, firstError};
  },

  /** Writes the backup to a cache file and hands it to Android's share sheet (save to Drive, send by email, etc.). */
  async exportToFile(): Promise<void> {
    const json = await backupService.exportBackup();
    const path = `${CachesDirectoryPath}/backup-${Date.now()}.json`;
    await writeFile(path, json, 'utf8');
    await Share.open({url: `file://${path}`, type: 'application/json', filename: 'backup', failOnCancel: false});
  },

  /** Lets the user pick a .json backup file and imports it. Returns null if the user cancelled the picker. */
  async importFromFile(): Promise<{created: number; failed: number; firstError?: string} | null> {
    let uri: string;
    try {
      const [result] = await pick({type: [types.json, types.plainText, types.allFiles]});
      uri = result.uri;
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return null;
      throw e;
    }
    const json = await readFile(uri, 'utf8');
    return backupService.importBackup(json);
  },
};
