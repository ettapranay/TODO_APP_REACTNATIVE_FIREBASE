import {Share} from 'react-native';
import {CachesDirectoryPath, writeFile} from '@dr.pogodin/react-native-fs';
import RNShare from 'react-native-share';
import {notesRepository} from '../../repositories';
import type {Note, NoteInput} from '../../models/note';
import type {PageRequest, SortField} from '../../models/common';
import {EMPTY_DOC, richContentToPlain} from '../../utils/richText';
import {noteToMarkdown, noteToPdfBytes} from '../../utils/noteExport';

// Thin application layer between screens and the repository. M10 swaps the repository for a local-first (SQLite) one without
// changing the screens.
export const notesService = {
  listActive: (sort: SortField, page?: PageRequest) => notesRepository.listActive(sort, page),
  listPinned: (page?: PageRequest) => notesRepository.listPinned(page ?? {pageSize: 20}),
  listArchived: (page?: PageRequest) => notesRepository.listArchived(page),
  listTrash: (page?: PageRequest) => notesRepository.listTrash(page),
  get: (id: string) => notesRepository.get(id),

  create: (input: NoteInput) => notesRepository.create(input),
  update: (id: string, patch: NoteInput, expectedVersion: number) => notesRepository.update(id, patch, expectedVersion),

  setPinned: (n: Note, isPinned: boolean) => notesRepository.update(n.id, {isPinned}, n.version),
  archive: (n: Note) => notesRepository.update(n.id, {isArchived: true, isPinned: false}, n.version),
  unarchive: (n: Note) => notesRepository.update(n.id, {isArchived: false}, n.version),
  moveToTrash: (n: Note) => notesRepository.softDelete(n.id, n.version),
  restore: (n: Note) => notesRepository.restore(n.id, n.version),
  deleteForever: (n: Note) => notesRepository.hardDelete(n.id),

  /** Copies a note (new id, version 1). The copy is never pinned. */
  duplicate(n: Note) {
    return notesRepository.create({
      title: n.title ? `${n.title} (copy)` : '',
      content: n.content,
      contentFormat: n.contentFormat,
      color: n.color,
      isPinned: false,
      isArchived: false,
      folderId: n.folderId,
      categoryId: n.categoryId,
      tags: n.tags,
    });
  },

  /** Plain-text version of a note for the Android share sheet. */
  shareText(n: Pick<Note, 'title' | 'content' | 'contentFormat'>): string {
    const body = n.contentFormat === 'richtext' ? richContentToPlain(n.content) : n.content;
    return [n.title.trim(), body.trim()].filter(Boolean).join('\n\n');
  },
  async share(n: Pick<Note, 'title' | 'content' | 'contentFormat'>) {
    const message = notesService.shareText(n);
    if (!message) return;
    await Share.share({title: n.title || 'Note', message});
  },

  emptyRichContent: () => JSON.stringify(EMPTY_DOC),

  /** Writes a Markdown/PDF rendering of the note to a cache file and hands it to Android's share sheet. */
  async exportMarkdown(n: Pick<Note, 'title' | 'content' | 'contentFormat'>) {
    const name = safeFilename(n.title);
    const path = `${CachesDirectoryPath}/${name}.md`;
    await writeFile(path, noteToMarkdown(n), 'utf8');
    await RNShare.open({url: `file://${path}`, type: 'text/markdown', filename: name, failOnCancel: false});
  },
  async exportPdf(n: Pick<Note, 'title' | 'content' | 'contentFormat'>) {
    const name = safeFilename(n.title);
    const path = `${CachesDirectoryPath}/${name}.pdf`;
    const bytes = await noteToPdfBytes(n);
    await writeFile(path, bytes.buffer as ArrayBuffer, 'ArrayBuffer');
    await RNShare.open({url: `file://${path}`, type: 'application/pdf', filename: name, failOnCancel: false});
  },
};

function safeFilename(title: string): string {
  const base = title.trim().replace(/[^a-z0-9 _-]/gi, '').trim() || 'Untitled';
  return base.slice(0, 60);
}
