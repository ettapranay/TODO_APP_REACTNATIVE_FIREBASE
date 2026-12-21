// Per-note "Export as Markdown/PDF". Notes only (v1 scope cut - tasks/checklists/events stay JSON-only via the full backup).
import {PDFDocument, StandardFonts} from 'pdf-lib';
import type {Note} from '../models/note';
import {richContentToMarkdown, richContentToPlain} from './richText';

type ExportableNote = Pick<Note, 'title' | 'content' | 'contentFormat'>;

/** `# title` heading followed by the note body converted to Markdown. A `checklist`-type note has no `content` of its
 * own (its items live in a linked Checklist document, not exported here), so only its title is produced. */
export function noteToMarkdown(n: ExportableNote): string {
  const title = n.title.trim() || 'Untitled';
  if (n.contentFormat === 'checklist') return `# ${title}`;
  const body = n.contentFormat === 'richtext' ? richContentToMarkdown(n.content) : n.content;
  return [`# ${title}`, body.trim()].filter(Boolean).join('\n\n');
}

const PAGE_SIZE: [number, number] = [595.28, 841.89]; // A4, points
const MARGIN = 50;
const TITLE_SIZE = 18;
const BODY_SIZE = 11;
const LINE_HEIGHT = 15;

function wrapLine(text: string, maxWidth: number, widthOf: (s: string) => number): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (widthOf(candidate) <= maxWidth || !line) {
      line = candidate;
    } else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

/** A plain-text rendering of the note laid out across one or more A4 pages - not a faithful rendition of rich
 * formatting (bold/lists/images are flattened to text), same documented v1 limitation as the Markdown export. */
export async function noteToPdfBytes(n: ExportableNote): Promise<Uint8Array> {
  const title = n.title.trim() || 'Untitled';
  const body = n.contentFormat === 'checklist' ? '' : n.contentFormat === 'richtext' ? richContentToPlain(n.content) : n.content;

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const maxWidth = PAGE_SIZE[0] - MARGIN * 2;

  let page = doc.addPage(PAGE_SIZE);
  let y = PAGE_SIZE[1] - MARGIN;
  const newPage = () => {
    page = doc.addPage(PAGE_SIZE);
    y = PAGE_SIZE[1] - MARGIN;
  };

  for (const titleLine of wrapLine(title, maxWidth, s => bold.widthOfTextAtSize(s, TITLE_SIZE))) {
    if (y < MARGIN) newPage();
    page.drawText(titleLine, {x: MARGIN, y, size: TITLE_SIZE, font: bold});
    y -= TITLE_SIZE + 6;
  }
  y -= 10;

  for (const paragraph of body.split('\n')) {
    for (const line of wrapLine(paragraph, maxWidth, s => font.widthOfTextAtSize(s, BODY_SIZE))) {
      if (y < MARGIN) newPage();
      page.drawText(line, {x: MARGIN, y, size: BODY_SIZE, font});
      y -= LINE_HEIGHT;
    }
  }

  return doc.save();
}
