// Custom TenTap bridge: paragraph / heading text alignment. Used by BOTH the React Native side and the web editor bundle
// (editor-web/), where Vite aliases '@10play/tentap-editor' to its '/web' build.
import TextAlign from '@tiptap/extension-text-align';
import {BridgeExtension} from '@10play/tentap-editor';

export type Align = 'left' | 'center' | 'right' | 'justify';
const ALIGNS: Align[] = ['left', 'center', 'right', 'justify'];

export type TextAlignState = {activeAlign: Align | undefined};
export type TextAlignInstance = {setTextAlign: (align: Align) => void};
type Msg = {type: 'set-text-align'; payload: Align};

export const TextAlignBridge = new BridgeExtension<TextAlignState, TextAlignInstance, Msg>({
  tiptapExtension: TextAlign.configure({types: ['heading', 'paragraph']}),
  onBridgeMessage: (editor, message) => {
    if (message.type === 'set-text-align') {
      editor.chain().focus().setTextAlign(message.payload).run();
    }
    return false;
  },
  extendEditorInstance: sendBridgeMessage => ({
    setTextAlign: align => sendBridgeMessage({type: 'set-text-align', payload: align}),
  }),
  extendEditorState: editor => ({
    activeAlign: ALIGNS.find(a => editor.isActive({textAlign: a})),
  }),
});
