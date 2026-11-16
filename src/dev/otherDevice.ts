// Development-only: pretends to be a SECOND device by editing a note directly on the server.
import {notesRepository as local, remoteNotesRepository as remote} from '../repositories';

/** Appends " [other device]" to the title of the most recently edited note ON THE SERVER. Returns what it did. */
export async function editNewestNoteAsOtherDevice(): Promise<string> {
  const page = await local.listActive('updatedAt', {pageSize: 1});
  const n = page.items[0];
  if (!n) throw new Error('no note to edit');
  const r = await remote.get(n.id);
  if (!r) throw new Error('note is not on the server yet (sync first)');
  await remote.update(n.id, {title: `${r.title} [other device]`, content: r.content}, r.version);
  return `server note "${r.title}" v${r.version} -> v${r.version + 1}`;
}
