import {docToPlainText, EMPTY_DOC, isDocEmpty, parseDoc, plainToDoc, richContentToPlain, snippet} from '../src/utils/richText';

const rich = {
  type: 'doc',
  content: [
    {type: 'heading', attrs: {level: 1, textAlign: 'center'}, content: [{type: 'text', text: 'Title', marks: [{type: 'bold'}]}]},
    {type: 'paragraph', attrs: {textAlign: 'right'}, content: [{type: 'text', text: 'Hello '}, {type: 'text', text: 'world', marks: [{type: 'textStyle', attrs: {color: '#f00', fontSize: '24px'}}]}]},
    {type: 'bulletList', content: [{type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: 'one'}]}]}, {type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: 'two'}]}]}]},
    {type: 'orderedList', content: [{type: 'listItem', content: [{type: 'paragraph', content: [{type: 'text', text: 'first'}]}]}]},
  ],
};

describe('richText', () => {
  test('keeps full formatting through JSON string round trip', () => {
    const stored = JSON.stringify(rich);
    expect(parseDoc(stored)).toEqual(rich); // bold, colour, size, alignment all preserved
  });

  test('extracts readable plain text with list markers', () => {
    expect(docToPlainText(rich)).toBe('Title\nHello world\n• one\n• two\n1. first');
  });

  test('plain text -> doc -> plain text is lossless, including blank lines', () => {
    const text = 'line one\n\nline three';
    expect(docToPlainText(plainToDoc(text))).toBe(text);
  });

  test('legacy or corrupt content never throws and is kept as text', () => {
    expect(richContentToPlain('not json {')).toBe('not json {');
    expect(richContentToPlain('')).toBe('');
    expect(parseDoc('')).toEqual(EMPTY_DOC);
  });

  test('empty detection', () => {
    expect(isDocEmpty(EMPTY_DOC)).toBe(true);
    expect(isDocEmpty(plainToDoc('  \n '))).toBe(true);
    expect(isDocEmpty(rich)).toBe(false);
    expect(isDocEmpty({type: 'doc', content: [{type: 'image', attrs: {src: 'x'}}]})).toBe(false);
  });

  test('snippet flattens and truncates', () => {
    expect(snippet(JSON.stringify(rich), 'richtext')).toBe('Title Hello world • one • two 1. first');
    expect(snippet('a'.repeat(300), 'plain', 50)).toBe(`${'a'.repeat(50)}…`);
  });
});
