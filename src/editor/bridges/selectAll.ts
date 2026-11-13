// Custom TenTap bridge: select all text (toolbar "Select all"). Copy / paste use the system selection menu of the WebView.
import {BridgeExtension} from '@10play/tentap-editor';

export type SelectAllInstance = {selectAll: () => void};
type Msg = {type: 'select-all'; payload?: undefined};

export const SelectAllBridge = new BridgeExtension<unknown, SelectAllInstance, Msg>({
  forceName: 'selectAllBridge',
  onBridgeMessage: (editor, message) => {
    if (message.type === 'select-all') editor.chain().focus().selectAll().run();
    return false;
  },
  extendEditorInstance: sendBridgeMessage => ({
    selectAll: () => sendBridgeMessage({type: 'select-all'}),
  }),
});
