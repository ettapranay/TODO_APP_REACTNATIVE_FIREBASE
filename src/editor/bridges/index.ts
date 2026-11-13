import {TenTapStartKit} from '@10play/tentap-editor';
import {FontSizeBridge} from './fontSize';
import {SelectAllBridge} from './selectAll';
import {TextAlignBridge} from './textAlign';

// Must match the bridge list in editor-web/src/main.tsx (the web bundle).
export const noteEditorBridges = [...TenTapStartKit, TextAlignBridge, FontSizeBridge, SelectAllBridge];
