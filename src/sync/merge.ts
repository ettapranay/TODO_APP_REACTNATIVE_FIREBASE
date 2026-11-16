// Three-way merge used when a record was changed on this device AND on another device since the last sync.
// Pure (no React Native / Firebase imports).
//   base   = the server version this device last saw (null if the record was created here and never synced)
//   local  = what this device has now
//   remote = what the server has now
import {REMOTE_FIELDS, TEXT_FIELDS, sameValue, type Entity, type EntityKind} from './kinds';

export interface MergeResult {
  /** Result to keep for this record (createdAt/updatedAt/version are left for the caller to set). */
  merged: Entity;
  /** True when the local text could not be merged: the caller must save the LOCAL text as a conflict copy. */
  textConflict: boolean;
  conflictFields: string[];
}

const STRUCTURAL = new Set(['createdAt', 'updatedAt', 'version', 'id']);
// Groups of fields that must stay consistent with each other and are therefore decided together.
const DELETE_GROUP = ['isDeleted', 'deletedAt'];
const TASK_DONE_GROUP = ['status', 'isCompleted', 'completedAt'];

const get = (o: Record<string, unknown> | null, f: string) => (o ? o[f] : undefined);

/** Which side's value wins for field `f`: 'local' | 'remote' | 'text-conflict'. */
function decide(f: string, base: Entity | null, local: Entity, remote: Entity, kind: EntityKind): 'local' | 'remote' | 'text-conflict' {
  const l = get(local, f);
  const r = get(remote, f);
  if (sameValue(l, r)) return 'local';
  if (base && sameValue(l, get(base, f))) return 'remote'; // only the server changed it
  if (base && sameValue(r, get(base, f))) return 'local'; // only this device changed it
  // both changed it, differently (or there is no base)
  if (TEXT_FIELDS[kind].includes(f)) return 'text-conflict';
  // other fields: the most recent edit wins (ties go to the server, which is the shared truth)
  return local.updatedAt.getTime() > remote.updatedAt.getTime() ? 'local' : 'remote';
}

export function mergeThreeWay(kind: EntityKind, base: Entity | null, local: Entity, remote: Entity): MergeResult {
  const merged: Record<string, unknown> = {...remote}; // start from the server state
  const conflictFields: string[] = [];
  const chosen = new Map<string, 'local' | 'remote'>();

  for (const f of REMOTE_FIELDS[kind]) {
    if (STRUCTURAL.has(f) || DELETE_GROUP.includes(f) || TASK_DONE_GROUP.includes(f)) continue;
    if (f === 'tags') {
      merged.tags = mergeTags(get(base, 'tags') as string[] | undefined, local.tags as string[], remote.tags as string[]);
      continue;
    }
    const d = decide(f, base, local, remote, kind);
    if (d === 'text-conflict') {
      conflictFields.push(f);
      merged[f] = get(remote, f); // server text stays; the local text goes to a conflict copy
    } else {
      merged[f] = get(d === 'local' ? local : remote, f);
      chosen.set(f, d);
    }
  }

  // trash state: decided as one unit so isDeleted and deletedAt never disagree
  const del = decide('isDeleted', base, local, remote, kind);
  const delSide = del === 'text-conflict' ? 'remote' : del;
  const src = delSide === 'local' ? local : remote;
  merged.isDeleted = src.isDeleted;
  merged.deletedAt = src.isDeleted ? src.deletedAt ?? remote.deletedAt ?? local.deletedAt : null;

  if (kind === 'task') {
    const st = decide('status', base, local, remote, kind);
    const side = st === 'text-conflict' ? 'remote' : st;
    const s = side === 'local' ? local : remote;
    merged.status = s.status;
    merged.isCompleted = s.status === 'completed';
    merged.completedAt = s.status === 'completed' ? s.completedAt ?? remote.completedAt ?? local.completedAt : null;
  }

  merged.id = remote.id;
  merged.createdAt = remote.createdAt;
  merged.updatedAt = local.updatedAt.getTime() > remote.updatedAt.getTime() ? local.updatedAt : remote.updatedAt;
  merged.version = remote.version;
  return {merged: merged as Entity, textConflict: conflictFields.length > 0, conflictFields};
}

/** Tags are a set: keep every tag either side added, drop tags either side removed. */
export function mergeTags(base: string[] | undefined, local: string[], remote: string[]): string[] {
  const b = new Set(base ?? []);
  const l = new Set(local);
  const r = new Set(remote);
  const out = new Set<string>();
  for (const t of l) if (r.has(t) || !b.has(t)) out.add(t); // kept by both, or added locally
  for (const t of r) if (l.has(t) || !b.has(t)) out.add(t); // kept by both, or added remotely
  return [...out];
}
