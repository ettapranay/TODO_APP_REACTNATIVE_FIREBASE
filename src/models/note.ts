import type {BaseEntity} from './common';

/**
 * plain     - `content` is plain text
 * richtext  - `content` is a JSON string, schema in docs/FIRESTORE_DATABASE_DESIGN.md (RichDoc v1)
 * checklist - `content` is empty; items live in the linked checklist document
 */
export type ContentFormat = 'plain' | 'richtext' | 'checklist';

export interface Note extends BaseEntity {
  title: string;
  content: string;
  contentFormat: ContentFormat;
  color: string; // palette key or #RRGGBB
  isPinned: boolean;
  isArchived: boolean;
  folderId: string | null;
  categoryId: string | null;
  tags: string[]; // lower-case, max 50
}

export type NoteInput = Partial<
  Pick<Note, 'title' | 'content' | 'contentFormat' | 'color' | 'isPinned' | 'isArchived' | 'folderId' | 'categoryId' | 'tags'>
>;
