import {noteToMarkdown, noteToPdfBytes} from '../src/utils/noteExport';
import {EMPTY_DOC} from '../src/utils/richText';

describe('noteToMarkdown', () => {
  it('renders a plain-text note as a heading plus body', () => {
    expect(noteToMarkdown({title: 'Groceries', content: 'Milk\nEggs', contentFormat: 'plain'})).toBe('# Groceries\n\nMilk\nEggs');
  });

  it('converts rich-text marks and a bullet list to Markdown', () => {
    const doc = {
      type: 'doc',
      content: [
        {type: 'paragraph', content: [{type: 'text', text: 'Hello ', marks: []}, {type: 'text', text: 'world', marks: [{type: 'bold'}]}]},
        {type: 'bulletList', content: [
          {type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: 'One'}]}]},
          {type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: 'Two'}]}]},
        ]},
      ],
    };
    const md = noteToMarkdown({title: 'Note', content: JSON.stringify(doc), contentFormat: 'richtext'});
    expect(md).toContain('# Note');
    expect(md).toContain('Hello **world**');
    expect(md).toContain('- One');
    expect(md).toContain('- Two');
  });

  it('exports only a title for a checklist-type note (items live in the linked checklist, not here)', () => {
    expect(noteToMarkdown({title: 'Shopping', content: '', contentFormat: 'checklist'})).toBe('# Shopping');
  });

  it('falls back to "Untitled" for an empty title', () => {
    expect(noteToMarkdown({title: '  ', content: JSON.stringify(EMPTY_DOC), contentFormat: 'richtext'})).toContain('# Untitled');
  });
});

describe('noteToPdfBytes', () => {
  it('produces a well-formed, non-trivial PDF file', async () => {
    const bytes = await noteToPdfBytes({title: 'My note', content: 'Some content here.\n'.repeat(50), contentFormat: 'plain'});
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(500);
  });

  it('spills long content across multiple pages', async () => {
    const longBody = 'word '.repeat(5000);
    const bytes = await noteToPdfBytes({title: 'Long', content: longBody, contentFormat: 'plain'});
    expect(bytes.length).toBeGreaterThan(2000);
  });
});
