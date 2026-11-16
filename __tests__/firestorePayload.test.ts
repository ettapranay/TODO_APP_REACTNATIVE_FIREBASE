// toDocument builds what the security rules accept. These tests pin down the two rules that caused real rejections.
jest.mock('@react-native-firebase/firestore', () => ({
  Timestamp: {fromDate: (d: Date) => ({ts: d.getTime()}), fromMillis: (ms: number) => ({ts: ms})},
  serverTimestamp: () => ({serverTimestamp: true}),
  collection: jest.fn(),
  deleteDoc: jest.fn(),
  doc: jest.fn(),
  getDocFromServer: jest.fn(),
  getDocsFromServer: jest.fn(),
  limit: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  startAfter: jest.fn(),
  where: jest.fn(),
  writeBatch: jest.fn(),
}));
jest.mock('../src/repositories/firestore/base', () => ({currentUid: () => 'u1', fromFirestore: jest.fn()}));
jest.mock('../src/services/firebase', () => ({firestoreDb: jest.fn()}));

import {toDocument} from '../src/sync/firestoreRemote';
import type {Entity} from '../src/sync/kinds';

const note = (over: Partial<Entity> = {}): Entity =>
  ({id: 'n1', title: 't', content: '', contentFormat: 'plain', color: 'default', isPinned: false, isArchived: false, folderId: null, categoryId: null, tags: [],
    version: 1, createdAt: new Date(Date.now() - 3_600_000), updatedAt: new Date(), isDeleted: false, deletedAt: null, ...over}) as Entity;

describe('toDocument', () => {
  it('never sends createdAt on an update (the server value has microseconds, ours is rounded, rules require it unchanged)', () => {
    const doc = toDocument({kind: 'note', id: 'n1', entity: note(), expectedVersion: 1});
    expect('createdAt' in doc).toBe(false);
    expect(doc.version).toBe(2);
    expect(doc.updatedAt).toEqual({serverTimestamp: true});
  });

  it('keeps the original createdAt of a record created offline long ago', () => {
    const created = new Date(Date.now() - 3_600_000);
    const doc = toDocument({kind: 'note', id: 'n1', entity: note({createdAt: created}), expectedVersion: 0});
    expect(doc.createdAt).toEqual({ts: created.getTime()});
    expect(doc.version).toBe(1);
  });

  it('uses the server time when the phone clock is too recent to trust (rules need createdAt <= server time)', () => {
    const doc = toDocument({kind: 'note', id: 'n1', entity: note({createdAt: new Date()}), expectedVersion: 0});
    expect(doc.createdAt).toEqual({serverTimestamp: true});
  });

  it('contains only the fields of the kind', () => {
    const doc = toDocument({kind: 'note', id: 'n1', entity: {...note(), localOnly: 1} as Entity, expectedVersion: 0});
    expect('id' in doc).toBe(false);
    expect('localOnly' in doc).toBe(false);
  });
});
