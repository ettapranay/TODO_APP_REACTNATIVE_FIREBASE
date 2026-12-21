import {BACKUP_VERSION, parseBackup, serializeBackup, toInput} from '../src/utils/backup';
import {taskCreate} from '../src/repositories/payloads';

describe('serializeBackup / parseBackup', () => {
  it('round-trips records, including Date fields', () => {
    const due = new Date('2026-01-05T10:00:00.000Z');
    const json = serializeBackup({task: [{id: 't1', title: 'Pay rent', dueDate: due}], note: [{id: 'n1', title: 'Hi'}]});
    const file = parseBackup(json);
    expect(file.version).toBe(BACKUP_VERSION);
    expect(typeof file.exportedAt).toBe('string');
    expect(file.kinds.task).toHaveLength(1);
    expect((file.kinds.task![0] as {dueDate: Date}).dueDate).toEqual(due);
    expect(file.kinds.note).toHaveLength(1);
  });

  it('rejects non-JSON input', () => {
    expect(() => parseBackup('not json')).toThrow();
  });

  it('rejects JSON missing the version or kinds envelope', () => {
    expect(() => parseBackup(JSON.stringify({kinds: {}}))).toThrow();
    expect(() => parseBackup(JSON.stringify({version: 1}))).toThrow();
    expect(() => parseBackup(JSON.stringify({version: 1, kinds: []}))).toThrow();
  });

  it('accepts an empty backup', () => {
    const file = parseBackup(serializeBackup({}));
    expect(file.kinds).toEqual({});
  });
});

describe('toInput', () => {
  const env = {serverTime: () => new Date(), toTimestamp: (d: Date) => d};

  it('strips sync-tracking fields', () => {
    const record = {id: 'n1', version: 3, createdAt: new Date(), updatedAt: new Date(), isDeleted: false, deletedAt: null, title: 'Hi'};
    expect(toInput('note', record)).toEqual({title: 'Hi'});
  });

  it('strips a task computed fields so re-importing an exported task does not throw "unknown field"', () => {
    // Shape a real exported task would have: listEverything() returns exactly what taskCreate() stored,
    // including isCompleted/completedAt, which taskCreate() computes itself and does not accept as input.
    const exported = {
      id: 't1', version: 2, createdAt: new Date(), updatedAt: new Date(), isDeleted: false, deletedAt: null,
      title: 'Pay rent', description: '', priority: 'medium', status: 'completed',
      startDate: null, dueDate: null, reminderAt: null, recurrence: null,
      folderId: null, categoryId: null, projectId: null, subtasks: [], dependsOn: [], boardColumn: 'todo',
      isCompleted: true, completedAt: new Date(),
    };
    const input = toInput('task', exported);
    expect(() => taskCreate(input as never, env)).not.toThrow();
    expect(taskCreate(input as never, env).isCompleted).toBe(true);
  });
});
