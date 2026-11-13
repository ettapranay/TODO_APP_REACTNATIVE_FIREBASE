// Custom TenTap bridge: font size, stored as a `fontSize` attribute on the existing `textStyle` mark (the same mark the
// stock Color bridge uses), so size and colour combine on the same text run.
import {Extension} from '@tiptap/core';
import {BridgeExtension} from '@10play/tentap-editor';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
  }
}

export const FontSize = Extension.create({
  name: 'fontSize',
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el: {style?: {fontSize?: string}}) => el.style?.fontSize || null,
            renderHTML: (attrs: Record<string, unknown>) => (attrs.fontSize ? {style: `font-size: ${attrs.fontSize}`} : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (size: string) =>
        ({chain}) =>
          chain().setMark('textStyle', {fontSize: size}).run(),
      unsetFontSize:
        () =>
        ({chain}) => {
          // removeEmptyTextStyle drops the textStyle mark once no attribute (size, colour) is left; optional on older builds.
          type Chain = {removeEmptyTextStyle?: () => Chain; run: () => boolean};
          const c = chain().setMark('textStyle', {fontSize: null}) as unknown as Chain;
          return (c.removeEmptyTextStyle ? c.removeEmptyTextStyle() : c).run();
        },
    };
  },
});

export type FontSizeState = {activeFontSize: string | undefined};
export type FontSizeInstance = {setFontSize: (size: string) => void; unsetFontSize: () => void};
type Msg = {type: 'set-font-size'; payload: string} | {type: 'unset-font-size'; payload: undefined};

export const FontSizeBridge = new BridgeExtension<FontSizeState, FontSizeInstance, Msg>({
  tiptapExtension: FontSize,
  onBridgeMessage: (editor, message) => {
    if (message.type === 'set-font-size') editor.chain().focus().setFontSize(message.payload).run();
    else if (message.type === 'unset-font-size') editor.chain().focus().unsetFontSize().run();
    return false;
  },
  extendEditorInstance: sendBridgeMessage => ({
    setFontSize: size => sendBridgeMessage({type: 'set-font-size', payload: size}),
    unsetFontSize: () => sendBridgeMessage({type: 'unset-font-size', payload: undefined}),
  }),
  extendEditorState: editor => ({
    activeFontSize: editor.getAttributes('textStyle').fontSize ?? undefined,
  }),
});
