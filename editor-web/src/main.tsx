// Web editor bundle loaded inside the React Native WebView (see scripts/build-editor.mjs).
// Bridges listed here must match `bridgeExtensions` used on the native side (src/editor/useNoteEditor.ts).
import React from 'react';
import {createRoot} from 'react-dom/client';
import {EditorContent, TenTapStartKit, useTenTap} from '@10play/tentap-editor/web';
import {TextAlignBridge} from '../../src/editor/bridges/textAlign';
import {FontSizeBridge} from '../../src/editor/bridges/fontSize';
import {SelectAllBridge} from '../../src/editor/bridges/selectAll';

function App() {
  const editor = useTenTap({bridges: [...TenTapStartKit, TextAlignBridge, FontSizeBridge, SelectAllBridge]});
  return <EditorContent editor={editor} />;
}

createRoot(document.getElementById('root')!).render(<App />);
