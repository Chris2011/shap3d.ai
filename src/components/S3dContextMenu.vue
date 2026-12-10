<template>
  <div class="fixed inset-0 z-59" @pointerdown="$emit('close')" @contextmenu.prevent="$emit('close')"></div>
  <div class="s3d-menu overflow-y-auto" :style="style" role="menu" @pointerdown.stop @scroll="open = -1">
    <template v-for="(item, i) in items" :key="i">
      <S3dMenuSeparator v-if="item.sep" />
      <S3dMenuItem v-else :shortcut="item.sc" :submenu="!!item.children" @mouseenter="hover(i, $event)" @click="run(item)">
        {{ item.label }}
        <template v-if="item.children && open === i" #submenu>
          <div class="s3d-menu overflow-y-auto" :style="subStyle" role="menu" @scroll.stop>
            <S3dMenuItem v-for="(child, j) in item.children" :key="j" :shortcut="child.sc" @click.stop="run(child)">{{
              child.label
            }}</S3dMenuItem>
          </div>
        </template>
      </S3dMenuItem>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWindowSize } from '@vueuse/core';
import S3dMenuItem from './ui/S3dMenuItem.vue';
import S3dMenuSeparator from './ui/S3dMenuSeparator.vue';
import { useEditor } from './keys';
import { runCommand } from '../engine/commands';
import { showPanel } from './panelState';
import { CONTEXT_MENU_ENTRIES } from '../plugins/uiExtensions';
import { hasInputs } from '../core/model';
import { addSketchCondition, pickedSideArcs, pickedSides, SIDE_CONDITIONS } from '../engine/sketchDimensions';
import { CODE_FORMATS, codeFromSelection } from '../scripting/codeExport';
import { useScripts } from '../composables/useScripts';
import { t, localize, shortcutLabel } from '../i18n';

const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ (event: 'close'): void }>();
const editor = useEditor();
interface It {
  label?: string;
  cmd?: string;
  fn?: () => void;
  sep?: boolean;
  sc?: string;
  children?: It[];
}
/** index of the item whose submenu is open */
const open = ref(-1);
const scripts = useScripts();

/** "Open as code ▸ JavaScript / JSON / OBJ / …" – the selection (or the whole context) as code in the script editor */
const codeEntry = (label: string): It => ({
  label,
  children: CODE_FORMATS.map((format) => ({
    label: format.label,
    fn: () => {
      try {
        const { code, size } = codeFromSelection(editor, format.id);
        scripts.open({ lang: format.id, code, size });
        showPanel('scripts');
      } catch (error: any) {
        editor.toast(error?.message ?? String(error));
      }
    },
  })),
});

const items = computed<It[]>(() => {
  const selection = editor.selected();
  const out: It[] = [];
  const has = (kind: string) => selection.some((entityRef) => entityRef.kind === kind);
  if (selection.length) {
    out.push({ label: t('panels.entityinfo'), fn: () => showPanel('entityinfo') });
    out.push({ sep: true });
    out.push({ label: t('commands.delete'), cmd: 'delete', sc: shortcutLabel('Del') }, { label: t('commands.hide'), cmd: 'hide' });
    out.push({ sep: true });
    // entries from plugins (e.g. "Gelände bearbeiten")
    const pluginEntries = CONTEXT_MENU_ENTRIES.filter((entry) => !entry.when || entry.when(editor));
    if (pluginEntries.length) {
      out.push(...pluginEntries.map((entry) => ({ label: localize(entry.label), fn: () => entry.run(editor) })), { sep: true });
    }
    // sides picked by their numbers in the view: the conditions that fit them
    const sides = pickedSides(editor);
    if (sides.length) {
      out.push(
        {
          label: t('contextMenu.sketchCondition', { sides: sides.map((side) => side + 1).join(', ') }),
          children: [
            ...SIDE_CONDITIONS[sides.length as 1 | 2].map((kind) => ({
              label: t(`procedures.sketchKinds.${kind}`),
              fn: () => addSketchCondition(editor, kind),
            })),
            // tangent to an arc the side ends on: "Arc 2 tangent to side 7"
            ...pickedSideArcs(editor).map(({ number, centre }) => ({
              label: t('procedures.sketchConditions.tangent', { arc: number, a: sides[0] + 1 }),
              fn: () => addSketchCondition(editor, 'tangent', centre),
            })),
          ],
        },
        { sep: true },
      );
    }
    if (has('instance')) {
      if (
        selection.some(
          (entityRef) =>
            entityRef.kind === 'instance' && editor.entities.instances.get(entityRef.id)?.definition.procedure?.kind === 'sketch',
        )
      ) {
        out.push({ label: t('commands.editSketch'), cmd: 'editSketch' });
      }
      out.push(
        { label: t('contextMenu.editGroup'), cmd: 'editGroup' },
        { label: t('commands.explode'), cmd: 'explode' },
        ...(selection.some((entityRef) => {
          const procedure = entityRef.kind === 'instance' ? editor.entities.instances.get(entityRef.id)?.definition.procedure : undefined;
          return !!procedure && hasInputs(procedure);
        })
          ? [{ label: t('commands.explodeToInputs'), cmd: 'explodeToInputs' }]
          : []),
        { label: t('commands.makeUnique'), cmd: 'makeUnique' },
      );
      out.push({ label: t('commands.lock'), cmd: 'lock' }, { label: t('commands.unlock'), cmd: 'unlock' });
      out.push({ label: t('commands.toggleHole'), cmd: 'toggleHole' });
      out.push({ label: t('commands.mirrorProcedure'), cmd: 'mirrorProcedure' });
      out.push({ label: t('commands.patternProcedure'), cmd: 'patternProcedure' });
    }
    out.push({ label: t('commands.makeGroup'), cmd: 'makeGroup' }, { label: t('commands.makeComponent'), cmd: 'makeComponent', sc: 'G' });
    if (has('face')) {
      out.push(
        { sep: true },
        { label: t('commands.dimensionFace'), cmd: 'dimensionFace' },
        { label: t('commands.reverseFaces'), cmd: 'reverseFaces' },
        { label: t('commands.orientFaces'), cmd: 'orientFaces' },
        { label: t('contextMenu.intersect'), cmd: 'intersect' },
        { label: t('commands.alignAxes'), cmd: 'alignAxes' },
      );
    }
    if (has('edge') || has('face')) {
      out.push({ label: t('commands.soften'), cmd: 'soften' }, { label: t('commands.unsoften'), cmd: 'unsoften' });
    }
    // rounding works on the edges of the open group
    if (has('edge') && editor.activePath.length) {
      out.push({ label: t('commands.roundEdges'), cmd: 'roundEdges' }, { label: t('commands.chamferEdges'), cmd: 'chamferEdges' });
    }
    out.push(
      { sep: true },
      { label: t('contextMenu.flipRed'), cmd: 'flipX' },
      { label: t('contextMenu.flipGreen'), cmd: 'flipY' },
      { label: t('contextMenu.flipBlue'), cmd: 'flipZ' },
    );
    const objects = selection.filter((entityRef) => entityRef.kind === 'instance').length;
    if (objects >= 2) {
      const axes = [
        ['X', t('contextMenu.red')],
        ['Y', t('contextMenu.green')],
        ['Z', t('contextMenu.blue')],
      ];
      out.push({
        label: t('contextMenu.align'),
        children: axes.flatMap(([name, axis]) => [
          { label: t('contextMenu.axisStart', { axis }), cmd: `align${name}Min` },
          { label: t('contextMenu.axisCenter', { axis }), cmd: `align${name}Center` },
          { label: t('contextMenu.axisEnd', { axis }), cmd: `align${name}Max` },
        ]),
      });
      if (objects >= 3) {
        out.push({ label: t('contextMenu.distribute'), children: axes.map(([name, axis]) => ({ label: axis, cmd: `distribute${name}` })) });
      }
    }
    out.push(
      { sep: true },
      { label: t('commands.zoomSelection'), cmd: 'zoomSelection' },
      { label: t('commands.copy'), cmd: 'copy', sc: shortcutLabel('Ctrl+C') },
      { label: t('commands.cut'), cmd: 'cut', sc: shortcutLabel('Ctrl+X') },
    );
    out.push({ sep: true }, codeEntry(t('contextMenu.openAsCode')));
  } else {
    out.push(
      { label: t('commands.paste'), cmd: 'paste', sc: shortcutLabel('Ctrl+V') },
      { label: t('commands.selectAll'), cmd: 'selectAll', sc: shortcutLabel('Ctrl+A') },
      { label: t('commands.unhideAll'), cmd: 'unhideAll' },
    );
    if (editor.model.settings.drawingAxes) {
      out.push({ label: t('commands.resetAxes'), cmd: 'resetAxes' });
    }
    out.push({ sep: true }, { label: t('commands.zoomExtents'), cmd: 'zoomExtents', sc: shortcutLabel('Shift+Z') });
    out.push({ sep: true }, codeEntry(editor.activePath.length ? t('contextMenu.groupAsCode') : t('contextMenu.modelAsCode')));
  }
  if (editor.activePath.length) {
    out.push({ sep: true }, { label: t('contextMenu.closeGroup'), cmd: 'closeGroup' });
  }
  return out;
});
const { width: viewWidth, height: viewHeight } = useWindowSize();
/** a menu `count` entries long starting at `y`, moved up and – when it is taller than the window – scrolling inside it */
const within = (y: number, count: number) => {
  const top = Math.max(8, Math.min(y, viewHeight.value - 30 * count - 20));
  return { position: 'fixed' as const, top: top + 'px', maxHeight: viewHeight.value - top - 8 + 'px' };
};
const style = computed(() => ({ left: Math.min(props.x, viewWidth.value - 240) + 'px', ...within(props.y, items.value.length) }));
/** where the hovered item is: its submenu is placed on the window, as the scrolling menu would cut it off */
const anchor = ref({ left: 0, right: 0, top: 0 });
const hover = (index: number, event: MouseEvent) => {
  open.value = items.value[index].children ? index : -1;
  anchor.value = (event.currentTarget as HTMLElement).getBoundingClientRect();
};
const subStyle = computed(() => {
  const { left, right, top } = anchor.value;
  // open to the left when the menu sits near the right edge
  const side = props.x > viewWidth.value - 480 ? { right: viewWidth.value - left + 2 + 'px' } : { left: right + 2 + 'px' };
  return { ...side, ...within(top - 4, items.value[open.value]?.children?.length ?? 0) };
});
const run = (item: It) => {
  if (item.children) {
    return;
  }
  emit('close');
  if (item.fn) {
    item.fn();
  } else if (item.cmd) {
    runCommand(editor, item.cmd);
  }
};
</script>
