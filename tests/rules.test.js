// Firestore security-rules tests. Run: npm run test:rules (starts the Firestore emulator).
const fs = require('fs');
const {initializeTestEnvironment, assertSucceeds, assertFails} = require('@firebase/rules-unit-testing');
const {doc, setDoc, getDoc, deleteDoc, serverTimestamp, Timestamp} = require('firebase/firestore');

let env;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'to-do-reactnative-project',
    firestore: {rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8089},
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const anon = () => env.unauthenticatedContext().firestore();
const note = (over = {}) => ({title: 'Hi', content: 'x', version: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over});

test('smoke write used by the app (settings doc) is allowed for owner', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/settings/smoke'), {hello: 'world', createdAt: serverTimestamp()}));
});
test('owner can create and read a note', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/notes/n1'), note()));
  await assertSucceeds(getDoc(doc(alice(), 'users/alice/notes/n1')));
});
test('other user cannot read, write or delete', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/notes/n1'), note()));
  await assertFails(getDoc(doc(bob(), 'users/alice/notes/n1')));
  await assertFails(setDoc(doc(bob(), 'users/alice/notes/n2'), note()));
  await assertFails(deleteDoc(doc(bob(), 'users/alice/notes/n1')));
  await assertFails(setDoc(doc(bob(), 'users/alice/tasks/t1'), {title: 'x', status: 'pending', version: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp()}));
});
test('unauthenticated access is denied', async () => {
  await assertFails(getDoc(doc(anon(), 'users/alice/notes/n1')));
  await assertFails(setDoc(doc(anon(), 'users/alice/notes/n1'), note()));
});
test('unknown fields, bad types and bad enums are rejected', async () => {
  await assertFails(setDoc(doc(alice(), 'users/alice/notes/n1'), note({evil: 1})));
  await assertFails(setDoc(doc(alice(), 'users/alice/notes/n1'), note({title: 5})));
  await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), {title: 'x', status: 'bogus', version: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp()}));
});
test('createdAt is immutable on update', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/notes/n1'), note({createdAt: Timestamp.fromMillis(1000)})));
  await assertFails(setDoc(doc(alice(), 'users/alice/notes/n1'), note({createdAt: Timestamp.fromMillis(2000)})));
});
test('paths outside users/{uid} are closed', async () => {
  await assertFails(setDoc(doc(alice(), 'public/x'), {a: 1}));
});
