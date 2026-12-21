// Pure JSON backup (de)serialisation (no React Native / repository imports) so it is unit-testable in isolation.
import type {EntityKind} from '../sync/kinds';
import {parse, stringify} from '../sync/kinds';

const BASE_FIELDS = ['id', 'version', 'createdAt', 'updatedAt', 'isDeleted', 'deletedAt'];
/** Fields a kind's create() payload builder computes itself (e.g. task's isCompleted/completedAt are derived from
 * status) and does not accept as input - passing them through makes the builder reject the record as having an
 * "unknown field". */
const COMPUTED_FIELDS: Partial<Record<EntityKind, string[]>> = {
  task: ['isCompleted', 'completedAt'],
};
/** Import always creates a fresh record (new id/version) - the base/sync-tracking and computed fields of the
 * exported copy are dropped so only the kind's real input fields remain. */
export function toInput(kind: EntityKind, record: unknown): unknown {
  if (!record || typeof record !== 'object') return record;
  const out: Record<string, unknown> = {...(record as Record<string, unknown>)};
  for (const f of BASE_FIELDS) delete out[f];
  for (const f of COMPUTED_FIELDS[kind] ?? []) delete out[f];
  return out;
}

export const BACKUP_VERSION = 1;

export type BackupFile = {
  version: number;
  exportedAt: string;
  kinds: Partial<Record<EntityKind, unknown[]>>;
};

/** `dataByKind` holds every live record of each kind, straight from `listEverything()`. */
export function serializeBackup(dataByKind: Partial<Record<EntityKind, unknown[]>>): string {
  const file: BackupFile = {version: BACKUP_VERSION, exportedAt: new Date().toISOString(), kinds: dataByKind};
  return stringify(file);
}

/** Validates only the envelope shape - individual records are validated per-record when they are replayed through
 * each kind's create payload builder during import, so one malformed record does not abort the whole restore. */
export function parseBackup(text: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = parse<BackupFile>(text);
  } catch {
    throw new Error('This file is not a valid backup (not JSON).');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('This file is not a valid backup.');
  const file = parsed as BackupFile;
  if (typeof file.version !== 'number') throw new Error('This file is not a valid backup (missing version).');
  if (!file.kinds || typeof file.kinds !== 'object' || Array.isArray(file.kinds)) throw new Error('This file is not a valid backup (missing data).');
  return file;
}
