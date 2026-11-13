import React, {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {EditorBridge} from '@10play/tentap-editor';
import type {TextAlignInstance, TextAlignState, Align} from '../editor/bridges/textAlign';
import type {FontSizeInstance, FontSizeState} from '../editor/bridges/fontSize';
import {FONT_SIZES, HIGHLIGHT_COLORS, TEXT_COLORS} from '../theme/noteColors';

export type RichEditor = EditorBridge & TextAlignInstance & FontSizeInstance & {selectAll: () => void};
// Subset of the bridge state the toolbar reads (all provided by the stock + custom bridges).
export type ToolbarState = Partial<TextAlignState & FontSizeState> & {
  isBoldActive?: boolean;
  isItalicActive?: boolean;
  isUnderlineActive?: boolean;
  isStrikeActive?: boolean;
  isBulletListActive?: boolean;
  isOrderedListActive?: boolean;
  headingLevel?: number;
  canUndo?: boolean;
  canRedo?: boolean;
  activeColor?: string;
  activeHighlight?: string;
};

type Panel = 'size' | 'align' | 'color' | 'highlight' | null;
const ALIGN_ICON: Record<Align, string> = {left: 'format-align-left', center: 'format-align-center', right: 'format-align-right', justify: 'format-align-justify'};

export function EditorToolbar({editor, state}: {editor: RichEditor; state: ToolbarState}) {
  const theme = useTheme();
  const [panel, setPanel] = useState<Panel>(null);
  const toggle = (p: Exclude<Panel, null>) => setPanel(cur => (cur === p ? null : p));

  const Btn = ({icon, onPress, active, disabled, label, id}: {icon: string; onPress: () => void; active?: boolean; disabled?: boolean; label: string; id: string}) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      testID={`tb-${id}`}
      style={[styles.btn, active && {backgroundColor: theme.colors.primaryContainer}, disabled && {opacity: 0.35}]}>
      <MaterialDesignIcons name={icon as never} size={22} color={active ? theme.colors.onPrimaryContainer : theme.colors.onSurface} />
    </Pressable>
  );
  const Sep = () => <View style={[styles.sep, {backgroundColor: theme.colors.outlineVariant}]} />;

  const size = state.activeFontSize ? parseInt(state.activeFontSize, 10) : undefined;

  return (
    <View style={{backgroundColor: theme.colors.surfaceVariant}}>
      {panel === 'size' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="always">
          <Pressable style={[styles.chip, !size && {backgroundColor: theme.colors.primaryContainer}]} onPress={() => { editor.unsetFontSize(); setPanel(null); }} testID="size-default">
            <Text>Default</Text>
          </Pressable>
          {FONT_SIZES.map(s => (
            <Pressable key={s} style={[styles.chip, size === s && {backgroundColor: theme.colors.primaryContainer}]} onPress={() => { editor.setFontSize(`${s}px`); setPanel(null); }} testID={`size-${s}`}>
              <Text>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {panel === 'align' && (
        <View style={styles.panel}>
          {(['left', 'center', 'right', 'justify'] as Align[]).map(a => (
            <Btn key={a} id={`align-${a}`} label={`Align ${a}`} icon={ALIGN_ICON[a]} active={(state.activeAlign ?? 'left') === a} onPress={() => { editor.setTextAlign(a); setPanel(null); }} />
          ))}
        </View>
      )}
      {(panel === 'color' || panel === 'highlight') && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="always">
          {(panel === 'color' ? TEXT_COLORS : HIGHLIGHT_COLORS).map(c => (
            <Pressable
              key={c}
              accessibilityLabel={c}
              testID={`${panel}-${c}`}
              onPress={() => {
                if (panel === 'color') editor.setColor(c);
                else editor.setHighlight(c);
                setPanel(null);
              }}
              style={[styles.swatch, {backgroundColor: c, borderColor: theme.colors.outline}]}
            />
          ))}
          <Pressable
            style={styles.chip}
            testID={`${panel}-clear`}
            onPress={() => {
              if (panel === 'color') editor.unsetColor();
              else editor.unsetHighlight();
              setPanel(null);
            }}>
            <Text>None</Text>
          </Pressable>
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.row}>
        <Btn id="undo" label="Undo" icon="undo" disabled={!state.canUndo} onPress={() => editor.undo()} />
        <Btn id="redo" label="Redo" icon="redo" disabled={!state.canRedo} onPress={() => editor.redo()} />
        <Sep />
        <Btn id="bold" label="Bold" icon="format-bold" active={state.isBoldActive} onPress={() => editor.toggleBold()} />
        <Btn id="italic" label="Italic" icon="format-italic" active={state.isItalicActive} onPress={() => editor.toggleItalic()} />
        <Btn id="underline" label="Underline" icon="format-underline" active={state.isUnderlineActive} onPress={() => editor.toggleUnderline()} />
        <Btn id="strike" label="Strikethrough" icon="format-strikethrough" active={state.isStrikeActive} onPress={() => editor.toggleStrike()} />
        <Sep />
        <Btn id="h1" label="Heading 1" icon="format-header-1" active={state.headingLevel === 1} onPress={() => editor.toggleHeading(1)} />
        <Btn id="h2" label="Heading 2" icon="format-header-2" active={state.headingLevel === 2} onPress={() => editor.toggleHeading(2)} />
        <Btn id="h3" label="Heading 3" icon="format-header-3" active={state.headingLevel === 3} onPress={() => editor.toggleHeading(3)} />
        <Sep />
        <Btn id="bullets" label="Bulleted list" icon="format-list-bulleted" active={state.isBulletListActive} onPress={() => editor.toggleBulletList()} />
        <Btn id="numbers" label="Numbered list" icon="format-list-numbered" active={state.isOrderedListActive} onPress={() => editor.toggleOrderedList()} />
        <Sep />
        <Btn id="align" label="Alignment" icon={ALIGN_ICON[state.activeAlign ?? 'left']} active={panel === 'align'} onPress={() => toggle('align')} />
        <Btn id="size" label="Font size" icon="format-size" active={panel === 'size' || !!size} onPress={() => toggle('size')} />
        <Btn id="color" label="Text color" icon="format-color-text" active={panel === 'color' || !!state.activeColor} onPress={() => toggle('color')} />
        <Btn id="highlight" label="Highlight" icon="format-color-highlight" active={panel === 'highlight' || !!state.activeHighlight} onPress={() => toggle('highlight')} />
        <Sep />
        <Btn id="selectall" label="Select all" icon="select-all" onPress={() => editor.selectAll()} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {paddingHorizontal: 6, alignItems: 'center'},
  panel: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6},
  btn: {width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginHorizontal: 1},
  sep: {width: 1, height: 22, marginHorizontal: 6},
  chip: {paddingHorizontal: 14, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 6},
  swatch: {width: 30, height: 30, borderRadius: 15, borderWidth: 1, marginRight: 8},
});
