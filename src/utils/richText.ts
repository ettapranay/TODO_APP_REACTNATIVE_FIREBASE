// Rich-text note content = a TipTap/ProseMirror JSON document serialised as a string (contentFormat 'richtext').
// Pure helpers only (no React Native imports) so they are unit-testable.

export type JSONContent = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: JSONContent[];
  marks?: {type: string; attrs?: Record<string, unknown>}[];
  text?: string;
};

export const EMPTY_DOC: JSONContent = {type: 'doc', content: [{type: 'paragraph'}]};

export function parseDoc(content: string): JSONContent {
  if (!content) return EMPTY_DOC;
  try {
    const v = JSON.parse(content);
    return v && v.type === 'doc' ? v : plainToDoc(content);
  } catch {
    return plainToDoc(content); // legacy / corrupted content is never lost: treat as text
  }
}

export function plainToDoc(text: string): JSONContent {
  const lines = text.split(/\r?\n/);
  return {
    type: 'doc',
    content: lines.map(line => (line ? {type: 'paragraph', content: [{type: 'text', text: line}]} : {type: 'paragraph'})),
  };
}

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock']);

/** Plain-text rendering of a doc: used for list snippets, sharing, search and plain-text conversion. */
export function docToPlainText(doc: JSONContent): string {
  const lines: string[] = [];
  const walk = (node: JSONContent, prefix = ''): void => {
    if (node.type === 'text') {
      lines[lines.length - 1] += node.text ?? '';
      return;
    }
    if (node.type === 'hardBreak') {
      lines.push('');
      return;
    }
    if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      (node.content ?? []).forEach((item, i) => {
        const marker =
          node.type === 'bulletList' ? '• ' : node.type === 'orderedList' ? `${i + 1}. ` : item.attrs?.checked ? '[x] ' : '[ ] ';
        walk(item, marker);
      });
      return;
    }
    if (node.type === 'listItem' || node.type === 'taskItem') {
      // The marker belongs to the item's first block only (nested lists / extra paragraphs get none).
      (node.content ?? []).forEach((c, idx) => walk(c, idx === 0 ? prefix : ''));
      return;
    }
    if (BLOCKS.has(node.type ?? '')) {
      lines.push(prefix);
      (node.content ?? []).forEach((c, idx) => walk(c, idx === 0 ? '' : prefix));
      return;
    }
    (node.content ?? []).forEach(c => walk(c, prefix));
  };
  if (!lines.length) lines.push('');
  (doc.content ?? []).forEach(n => walk(n));
  return lines.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
}

export const richContentToPlain = (content: string) => docToPlainText(parseDoc(content));

const MARK_WRAP: Record<string, string> = {bold: '**', italic: '_', strike: '~~', code: '`'};
function textWithMarks(node: JSONContent): string {
  let text = node.text ?? '';
  for (const m of node.marks ?? []) {
    const wrap = MARK_WRAP[m.type];
    if (wrap) text = `${wrap}${text}${wrap}`;
  }
  return text;
}

/** Markdown rendering of a doc: bold/italic/strike/code marks, headings, lists and code blocks. Underline, color,
 * highlight and text-alignment have no plain-Markdown equivalent and are dropped (a documented v1 export limitation). */
export function docToMarkdown(doc: JSONContent): string {
  const lines: string[] = [];
  const walk = (node: JSONContent, prefix = ''): void => {
    if (node.type === 'text') {
      lines[lines.length - 1] += textWithMarks(node);
      return;
    }
    if (node.type === 'hardBreak') {
      lines.push('');
      return;
    }
    if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
      (node.content ?? []).forEach((item, i) => {
        const marker =
          node.type === 'bulletList' ? '- ' : node.type === 'orderedList' ? `${i + 1}. ` : item.attrs?.checked ? '- [x] ' : '- [ ] ';
        walk(item, marker);
      });
      return;
    }
    if (node.type === 'listItem' || node.type === 'taskItem') {
      (node.content ?? []).forEach((c, idx) => walk(c, idx === 0 ? prefix : ''));
      return;
    }
    if (node.type === 'heading') {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      lines.push('#'.repeat(level) + ' ');
      (node.content ?? []).forEach(c => walk(c));
      return;
    }
    if (node.type === 'codeBlock') {
      lines.push('```');
      (node.content ?? []).forEach(c => walk(c));
      lines.push('```');
      return;
    }
    if (node.type === 'horizontalRule') {
      lines.push('---');
      return;
    }
    if (BLOCKS.has(node.type ?? '')) {
      lines.push(prefix);
      (node.content ?? []).forEach((c, idx) => walk(c, idx === 0 ? '' : prefix));
      return;
    }
    (node.content ?? []).forEach(c => walk(c, prefix));
  };
  if (!lines.length) lines.push('');
  (doc.content ?? []).forEach(n => walk(n));
  return lines.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
}

export const richContentToMarkdown = (content: string) => docToMarkdown(parseDoc(content));

export function isDocEmpty(doc: JSONContent): boolean {
  return docToPlainText(doc).trim() === '' && !hasNonTextContent(doc);
}
function hasNonTextContent(node: JSONContent): boolean {
  if (node.type === 'image' || node.type === 'horizontalRule') return true;
  return (node.content ?? []).some(hasNonTextContent);
}

/** One-line snippet for list cards. */
export function snippet(content: string, format: 'plain' | 'richtext' | 'checklist', max = 160): string {
  const text = format === 'richtext' ? richContentToPlain(content) : content;
  const flat = text.replace(/\s*\n\s*/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
}
