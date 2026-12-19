<template>
  <div class="s3d-hm">
    <div class="s3d-hm-switch" role="tablist">
      <button role="tab" class="s3d-btn" :aria-selected="view === 'human'" :class="{ on: view === 'human' }" @click="view = 'human'">
        {{ t('humans.panel.human') }}
      </button>
      <button role="tab" class="s3d-btn" :aria-selected="view === 'library'" :class="{ on: view === 'library' }" @click="view = 'library'">
        {{ t('humans.panel.library') }}
      </button>
    </div>
    <S3dHumansLibrary v-if="view === 'library'" />
    <template v-else>
      <p v-if="!ready" class="s3d-hm-hint">{{ error || t('humans.panel.loading') }}</p>
      <template v-if="selected && store">
        <div class="s3d-hm-heading">{{ selected.definition.name }}</div>
        <label v-for="field in FIELDS" :key="field" class="s3d-hm-field">
          <span>{{ t(`humans.fields.${field}`) }}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            :value="store.values[field]"
            :aria-label="t(`humans.fields.${field}`)"
            @change="change({ [field]: Number(($event.target as HTMLInputElement).value) })"
          />
          <output>{{ shown(field) }}</output>
        </label>
        <div class="s3d-hm-heading">{{ t('humans.panel.origin') }}</div>
        <label v-for="origin in ORIGINS" :key="origin" class="s3d-hm-field">
          <span>{{ t(`humans.fields.${origin}`) }}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            :value="store.values[origin]"
            :aria-label="t(`humans.fields.${origin}`)"
            @change="changeOrigin(origin, Number(($event.target as HTMLInputElement).value))"
          />
          <output>{{ Math.round(store.values[origin] * 100) }} %</output>
        </label>

        <div class="s3d-hm-heading">{{ t('humans.panel.look') }}</div>
        <label class="s3d-hm-field s3d-hm-wide">
          <span>{{ t('humans.panel.skin') }}</span>
          <select
            class="s3d-input"
            :value="store.look?.skin ?? ''"
            :disabled="busy"
            @change="changeLook({ skin: ($event.target as HTMLSelectElement).value || undefined })"
          >
            <option value="">{{ t('humans.panel.skinFromOrigin') }}</option>
            <option v-for="entry in skins" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
        </label>
        <label class="s3d-hm-field s3d-hm-wide">
          <span>{{ t('humans.panel.eyes') }}</span>
          <select
            class="s3d-input"
            :value="store.look?.eyes ?? 'brown'"
            :disabled="busy"
            @change="changeLook({ eyes: ($event.target as HTMLSelectElement).value })"
          >
            <option v-for="colour in Object.keys(EYE_COLOURS)" :key="colour" :value="colour">{{ t(`humans.eyeColours.${colour}`) }}</option>
            <option v-for="entry in eyeAssets" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
        </label>
        <div class="s3d-hm-hint">{{ t('humans.panel.makeup') }}</div>
        <label v-for="(layer, index) in store.look?.makeup ?? []" :key="layer.id" class="s3d-hm-field">
          <span :title="titleOf(layer.id)">{{ titleOf(layer.id) }}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            :value="layer.strength"
            :disabled="busy"
            :aria-label="titleOf(layer.id)"
            @change="setMakeup(index, Number(($event.target as HTMLInputElement).value))"
          />
          <button
            class="s3d-btn"
            :aria-label="t('humans.panel.removeMakeup')"
            :title="t('humans.panel.removeMakeup')"
            :disabled="busy"
            @click="setMakeup(index, 0)"
          >
            ✕
          </button>
        </label>
        <select
          v-if="pictures.length"
          class="s3d-input"
          value=""
          :disabled="busy"
          :aria-label="t('humans.panel.addMakeup')"
          @change="addMakeup(($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('humans.panel.addMakeup') }}</option>
          <option v-for="entry in pictures" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
        </select>
        <p v-else class="s3d-hm-hint">{{ t('humans.panel.lookFromLibrary') }}</p>
        <p v-if="busy" class="s3d-hm-hint">{{ t('humans.panel.mixing') }}</p>

        <label class="s3d-hm-field s3d-hm-wide">
          <span>{{ t('humans.panel.topology') }}</span>
          <select
            class="s3d-input"
            :value="store.proxy ?? ''"
            :disabled="busy"
            @change="setProxy(($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ t('humans.panel.baseMesh') }}</option>
            <option v-for="entry in proxyList" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
        </label>

        <label class="s3d-hm-check" :title="t('humans.panel.rigHint')">
          <input type="checkbox" :checked="!!store.rig" :disabled="busy" @change="setRig(($event.target as HTMLInputElement).checked)" />
          {{ t('humans.panel.rig') }}
        </label>
        <template v-if="store.rig">
          <label class="s3d-hm-check" :title="t('humans.panel.ikHint')">
            <input type="checkbox" :checked="hasIk" :disabled="busy" @change="setIk(($event.target as HTMLInputElement).checked)" />
            {{ t('humans.panel.ik') }}
          </label>
          <label class="s3d-hm-check" :title="t('humans.panel.musclesHint')">
            <input
              type="checkbox"
              :checked="!!store.muscles"
              :disabled="busy"
              @change="change({ muscles: ($event.target as HTMLInputElement).checked })"
            />
            {{ t('humans.panel.muscles') }}
          </label>
          <button class="s3d-btn" :title="t('humans.anatomy.status')" @click="editor.setTool(ANATOMY_TOOL_ID)">
            {{ t('humans.anatomy.tool') }}
          </button>
          <select
            v-if="poseList.length"
            class="s3d-input"
            :aria-label="t('humans.panel.pose')"
            :title="t('humans.panel.poseHint')"
            :disabled="busy"
            value=""
            @change="setPose(($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ t('humans.panel.pose') }}</option>
            <option v-for="entry in poseList" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
          <p v-else class="s3d-hm-hint">{{ t('humans.panel.poseFromLibrary') }}</p>
          <select
            class="s3d-input"
            :aria-label="t('humans.panel.expression')"
            :title="t('humans.panel.expressionHint')"
            :disabled="busy"
            value=""
            @change="setExpression(($event.target as HTMLSelectElement).value)"
          >
            <option value="">{{ t('humans.panel.expression') }}</option>
            <option v-for="key in OWN_EXPRESSIONS" :key="key" :value="key">{{ t(`humans.expressions.${key}`) }}</option>
            <option v-for="entry in expressionList" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
          <input
            v-model="speech"
            class="s3d-input"
            type="text"
            :placeholder="t('humans.panel.speak')"
            :aria-label="t('humans.panel.speak')"
            :title="t('humans.panel.speakHint')"
            :disabled="busy"
            @keydown.enter="speak"
          />
        </template>

        <div class="s3d-hm-heading">{{ t('humans.panel.clothes') }}</div>
        <ul v-if="store.clothes?.length" class="s3d-hm-assets">
          <li v-for="id in store.clothes" :key="id" class="s3d-hm-worn">
            <span class="s3d-hm-asset-title" :title="titleOf(id)">{{ titleOf(id) }}</span>
            <button
              class="s3d-btn"
              :aria-label="t('humans.panel.takeOff')"
              :title="t('humans.panel.takeOff')"
              :disabled="busy"
              @click="wear(store.clothes.filter((other) => other !== id))"
            >
              ✕
            </button>
          </li>
        </ul>
        <select
          v-if="toWear.length"
          class="s3d-input"
          value=""
          :disabled="busy"
          :aria-label="t('humans.panel.putOn')"
          @change="putOn(($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('humans.panel.putOn') }}</option>
          <option v-for="entry in toWear" :key="entry.id" :value="entry.id">
            {{ t(`humans.kinds.${entry.kind}`) }} · {{ entry.title }}
          </option>
        </select>
        <p v-else class="s3d-hm-hint">{{ t('humans.panel.clothesFromLibrary') }}</p>

        <div class="s3d-hm-heading">{{ t('humans.hair.name') }}</div>
        <div class="s3d-hm-row">
          <select
            class="s3d-input"
            :value="headStyle"
            :disabled="busy"
            :aria-label="t('humans.hair.style')"
            @change="change({ hair: styleGiven(($event.target as HTMLSelectElement).value) })"
          >
            <option value="">{{ t('humans.hair.none') }}</option>
            <option v-for="style in HEAD_STYLES" :key="style" :value="style">{{ t(`humans.hair.styles.${style}`) }}</option>
          </select>
          <input
            v-if="store.hair"
            type="color"
            :value="store.hair.colour"
            :disabled="busy"
            :aria-label="t('humans.hair.colour')"
            :title="t('humans.hair.colour')"
            list="s3d-hm-hair-colours"
            @change="change({ hair: { colour: ($event.target as HTMLInputElement).value } })"
          />
          <datalist id="s3d-hm-hair-colours">
            <option v-for="colour in HAIR_COLOURS" :key="colour" :value="colour" />
          </datalist>
        </div>
        <template v-if="store.hair && headStyle && headStyle !== 'buzz'">
          <label class="s3d-hm-field">
            <span>{{ t('humans.hair.length') }}</span>
            <input
              type="range"
              min="0.02"
              :max="MAX_LENGTH"
              step="0.01"
              :value="store.hair.length"
              :disabled="busy"
              :aria-label="t('humans.hair.length')"
              @change="change({ hair: { length: Number(($event.target as HTMLInputElement).value) } })"
            />
            <output>{{ Math.round(store.hair.length * 100) }} cm</output>
          </label>
          <label v-for="field in ['curl', 'volume'] as const" :key="field" class="s3d-hm-field">
            <span>{{ t(`humans.hair.${field}`) }}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="store.hair[field]"
              :disabled="busy"
              :aria-label="t(`humans.hair.${field}`)"
              @change="change({ hair: { [field]: Number(($event.target as HTMLInputElement).value) } })"
            />
            <output>{{ Math.round(store.hair[field] * 100) }} %</output>
          </label>
          <label class="s3d-hm-check">
            <input
              type="checkbox"
              :checked="store.hair.fringe"
              :disabled="busy"
              @change="change({ hair: { fringe: ($event.target as HTMLInputElement).checked } })"
            />
            {{ t('humans.hair.fringe') }}
          </label>
        </template>
        <div class="s3d-hm-row">
          <select
            class="s3d-input"
            :value="store.hair?.beard ?? ''"
            :disabled="busy"
            :aria-label="t('humans.hair.beard')"
            @change="change({ hair: onFace({ beard: ($event.target as HTMLSelectElement).value }) })"
          >
            <option value="">{{ t('humans.hair.noBeard') }}</option>
            <option v-for="beard in Object.keys(BEARDS)" :key="beard" :value="beard">{{ t(`humans.hair.beards.${beard}`) }}</option>
          </select>
        </div>
        <label v-if="store.hair?.beard && store.hair.beard !== 'stubble'" class="s3d-hm-field">
          <span>{{ t('humans.hair.beardLength') }}</span>
          <input
            type="range"
            min="0.005"
            :max="MAX_BEARD"
            step="0.005"
            :value="store.hair.beardLength"
            :disabled="busy"
            :aria-label="t('humans.hair.beardLength')"
            @change="change({ hair: { beardLength: Number(($event.target as HTMLInputElement).value) } })"
          />
          <output>{{ ((store.hair.beardLength ?? 0) * 100).toFixed(1) }} cm</output>
        </label>
        <label class="s3d-hm-field">
          <span>{{ t('humans.hair.brows') }}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            :value="store.hair?.brows ?? 0"
            :disabled="busy"
            :aria-label="t('humans.hair.brows')"
            @change="change({ hair: onFace({ brows: Number(($event.target as HTMLInputElement).value) }) })"
          />
          <output>{{ Math.round((store.hair?.brows ?? 0) * 100) }} %</output>
        </label>
        <template v-if="swings">
          <label class="s3d-hm-field">
            <span>{{ t('humans.hair.softness') }}</span>
            <input v-model.number="softness" type="range" min="0" max="1" step="0.05" :aria-label="t('humans.hair.softness')" />
            <output>{{ Math.round(softness * 100) }} %</output>
          </label>
          <div class="s3d-hm-row">
            <button type="button" class="s3d-btn" :disabled="busy" :title="t('humans.hair.swingHint')" @click="setSwing(true)">
              {{ t('humans.hair.swing') }}
            </button>
            <button type="button" class="s3d-btn" :disabled="busy" @click="setSwing(false)">{{ t('humans.hair.still') }}</button>
          </div>
        </template>

        <div class="s3d-hm-heading">{{ t('humans.panel.details') }}</div>
        <div class="s3d-hm-row">
          <select v-model="tab" class="s3d-input" :aria-label="t('humans.panel.details')">
            <option v-for="entry in TABS" :key="entry.tab" :value="entry.tab">{{ t(`humans.tabs.${slug(entry.tab)}`) }}</option>
          </select>
          <label class="s3d-hm-check"><input v-model="symmetric" type="checkbox" /> {{ t('humans.panel.symmetry') }}</label>
        </div>
        <details v-for="group in groups" :key="group.group" class="s3d-hm-group" :open="openGroup === group.group">
          <summary @click.prevent="openGroup = openGroup === group.group ? '' : group.group">
            {{ t(`humans.groups.${slug(group.group)}`) }}
            <span v-if="changedIn(group)" class="s3d-hm-dot" :title="t('humans.panel.changed')">●</span>
          </summary>
          <template v-if="openGroup === group.group">
            <label v-for="slider in group.sliders" :key="slider.mod" class="s3d-hm-field">
              <span :title="slider.mod">{{ labelOf(slider) }}</span>
              <input
                type="range"
                :min="rangeOf(slider.mod)[0]"
                :max="rangeOf(slider.mod)[1]"
                step="0.01"
                :value="valueOf(slider.mod)"
                :aria-label="labelOf(slider)"
                @change="changeDetail(slider.mod, Number(($event.target as HTMLInputElement).value))"
                @dblclick="changeDetail(slider.mod, defaultOf(slider.mod))"
              />
              <output>{{ Math.round(valueOf(slider.mod) * 100) }} %</output>
            </label>
          </template>
        </details>
        <template v-if="shapeList.length">
          <div class="s3d-hm-heading">{{ t('humans.panel.shapes') }}</div>
          <label v-for="entry in shapeList" :key="entry.id" class="s3d-hm-field">
            <span :title="entry.title">{{ entry.title }}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="valueOf(LIBRARY_PREFIX + entry.id)"
              :disabled="busy"
              :aria-label="entry.title"
              @change="setShape(entry.id, Number(($event.target as HTMLInputElement).value))"
              @dblclick="setShape(entry.id, 0)"
            />
            <output>{{ Math.round(valueOf(LIBRARY_PREFIX + entry.id) * 100) }} %</output>
          </label>
        </template>
        <p v-else class="s3d-hm-hint">{{ t('humans.panel.shapesFromLibrary') }}</p>
        <div class="s3d-hm-buttons">
          <button class="s3d-btn" :disabled="!Object.keys(store.modifiers ?? {}).length" @click="resetDetails">
            {{ t('humans.panel.reset') }}
          </button>
          <button class="s3d-btn" @click="saveMhm">{{ t('humans.panel.saveMhm') }}</button>
          <button class="s3d-btn" :title="t('humans.panel.saveGlbHint')" :disabled="busy" @click="saveFigure('humanGlb')">
            {{ t('humans.panel.saveGlb') }}
          </button>
          <button class="s3d-btn" :title="t('humans.panel.saveFbxHint')" :disabled="busy" @click="saveFigure('humanFbx')">
            {{ t('humans.panel.saveFbx') }}
          </button>
        </div>
      </template>
      <p v-else class="s3d-hm-hint">{{ t('humans.panel.select') }}</p>
      <div class="s3d-hm-buttons">
        <button class="s3d-btn" :disabled="!ready" @click="add(false)">{{ t('humans.panel.add') }}</button>
        <button class="s3d-btn" :disabled="!ready" @click="selected && store ? change(randomValues()) : add(true)">
          {{ t('humans.panel.random') }}
        </button>
        <button class="s3d-btn" :disabled="!ready" @click="pickMhm">{{ t('humans.panel.openMhm') }}</button>
      </div>
      <p v-if="error && ready" class="s3d-hm-hint s3d-hm-error">{{ error }}</p>
      <p class="s3d-hm-hint">{{ t('humans.panel.credit') }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import S3dHumansLibrary from './S3dHumansLibrary.vue';
import { TABS, humanDataReady, humanOf, loadHumanData, prepareHumanLook, prepareLibraryTarget, targetsInLibrary } from './build';
import { BEARDS, HAIR_COLOURS, MAX_BEARD, MAX_LENGTH, STYLES, type Hair } from './hair';
import { LIBRARY_PREFIX } from './libraryTargets';
import { libraryState } from './library';
import { EYE_COLOURS, type Look } from './look';
import { prepareGarment, prepareTopology, proxies, wearable } from './wear';
import { defaultOf, mirrorOf, rangeOf, toMhm } from './details';
import { randomValues, yearsOf, type HumanValues } from './macro';
import { pluginContext, t } from './runtime';
import { ANATOMY_TOOL_ID } from './anatomyTool';
import { LIMBS } from './ikTargets';
import { ANIMATION_FORMAT, loadRig } from './skeleton';
import { canSwing } from './hairSwing';
import { hasBoneKeys, posesInLibrary, preparePose } from './poses';
import { bonesIn } from './skeleton';
import { EXPRESSIONS, expressionsInLibrary, loadFace, prepareExpression } from './expressions';

/** Humans: the selected one's sliders – macros, origins and the details by tab and group – and buttons for a new one. */
// shortcut: the body is shaped when a slider is let go, not while it moves – a live preview needs the mesh moved in place
const context = pluginContext();
const editor = context.editor;
const FIELDS = ['gender', 'age', 'muscle', 'weight', 'height', 'proportions'] as const;
const ORIGINS = ['african', 'asian', 'caucasian'] as const;
const error = ref('');
const ready = ref(humanDataReady());
loadHumanData().then(
  () => (ready.value = true),
  (failure: Error) => (error.value = failure.message),
);
const view = ref<'human' | 'library'>('human');
const tab = ref(TABS[0].tab);
const openGroup = ref('');
/** a slider on one side moves its mirror on the other side too – as in MakeHuman */
const symmetric = ref(true);

// the selection and the model are not reactive – the editor bumps ui.selRev and ui.revision
const selected = computed(() => {
  void editor.ui.selRev;
  void editor.ui.revision;
  const selection = editor.selected();
  const instance = selection.length === 1 && selection[0].kind === 'instance' ? editor.entities.instances.get(selection[0].id) : undefined;
  return instance && humanOf(instance) ? instance : undefined;
});
const store = computed(() => {
  void editor.ui.revision;
  return selected.value && humanOf(selected.value);
});
const groups = computed(() => TABS.find((entry) => entry.tab === tab.value)?.groups ?? []);

/** the key a text of MakeHuman's lists has among the plugin's messages */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const labelOf = (slider: { mod: string; label: string }) => {
  // asymmetry: "asym/asym-eye-3-l|r" → "Eye 3"
  const asym = slider.mod.match(/^asym\/asymm?-([a-z]+)-(\d+)-l\|r$/);
  return asym ? `${t(`humans.asym.${asym[1]}`)} ${asym[2]}` : t(`humans.sliders.${slug(slider.label)}`);
};
const valueOf = (mod: string) => store.value?.modifiers?.[mod] ?? defaultOf(mod);
const changedIn = (group: (typeof TABS)[number]['groups'][number]) =>
  group.sliders.some(({ mod }) => Math.abs(valueOf(mod) - defaultOf(mod)) > 1e-6);

const shown = (field: (typeof FIELDS)[number]) => {
  const value = store.value!.values[field];
  if (field === 'age') {
    return t('humans.panel.years', { years: Math.round(yearsOf(value)) });
  }
  if (field === 'gender') {
    return t('humans.panel.male', { percent: Math.round(value * 100) });
  }
  return `${Math.round(value * 100)} %`;
};

// ---- the look: skins, eyes and make-up come from the library
const library = libraryState();
const skins = computed(() => library.stored.filter((entry) => entry.kind === 'skin'));
const eyeAssets = computed(() =>
  library.stored.filter((entry) => entry.kind === 'eyes' && Object.keys(entry.files).some((name) => /\.(png|jpe?g)$/i.test(name))),
);
/** what can be laid on as make-up: library assets with a picture */
const pictures = computed(() =>
  library.stored.filter(
    (entry) => ['skin', 'material'].includes(entry.kind) && Object.keys(entry.files).some((name) => /\.(png|jpe?g)$/i.test(name)),
  ),
);
const titleOf = (id: string) => library.stored.find((entry) => entry.id === id)?.title ?? id;
const busy = ref(false);
/** the look changed: its pictures are mixed first (a moment), then the human is built again */
const changeLook = async (changed: Look) => {
  const instance = selected.value!;
  busy.value = true;
  try {
    await prepareHumanLook(store.value!, changed);
    change({ look: changed } as Partial<HumanValues>);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
/** what can still be put on: wearable library assets not worn yet */
const toWear = computed(() => {
  void library.stored.length;
  return wearable().filter((entry) => !store.value?.clothes?.includes(entry.id));
});
/** what it wears changed: the new pieces are read first, then the human is built again */
const wear = async (clothes: string[]) => {
  const instance = selected.value!;
  busy.value = true;
  try {
    for (const id of clothes) {
      await prepareGarment(id);
    }
    change({ clothes } as Partial<HumanValues>);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
/** the library's proxies: other topologies for the body */
const proxyList = computed(() => {
  void library.stored.length;
  return proxies();
});
/** another topology (or the base mesh again): the proxy is read first, then the human is built again */
const setProxy = async (id: string) => {
  const instance = selected.value!;
  busy.value = true;
  try {
    if (id) {
      await prepareTopology(id);
    }
    change({ proxy: id || null } as Partial<HumanValues>);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
const HEAD_STYLES = Object.keys(STYLES).filter((style) => style !== 'bald');
/** the style on the head – bald counts as none */
const headStyle = computed(() => (store.value?.hair?.style === 'bald' ? '' : (store.value?.hair?.style ?? '')));
/** a style as chosen – none takes the hair off, beard and eyebrows stay */
const styleGiven = (style: string) => {
  const { beard, brows } = store.value?.hair ?? {};
  return style ? { style } : beard || brows ? { style: 'bald' } : null;
};
/** beard or eyebrows as chosen – also where no hair grows yet */
const onFace = (given: Partial<Hair>) => (store.value?.hair ? given : { style: 'bald', ...given });
/** the library's targets – animal shapes and others – a slider each */
const shapeList = computed(() => {
  void library.stored.length;
  return targetsInLibrary();
});
/** a library target's amount: it is read first, then the human is built again */
const setShape = async (id: string, amount: number) => {
  const instance = selected.value!;
  busy.value = true;
  try {
    await prepareLibraryTarget(LIBRARY_PREFIX + id);
    change({ modifiers: { [LIBRARY_PREFIX + id]: amount } });
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
/** a skeleton on or off: it is read first, then the human is built again */
const setRig = async (on: boolean) => {
  const instance = selected.value!;
  busy.value = true;
  try {
    await loadRig();
    change({ rig: on } as Partial<HumanValues>);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
/** whether the human has the balls at its hands and feet */
const hasIk = computed(() => {
  void editor.ui.revision;
  const instance = selected.value;
  const rig = instance && (context.data.read(ANIMATION_FORMAT, instance) as { rig?: { ik?: { name: string }[] } } | undefined)?.rig;
  return !!rig?.ik?.some((chain) => LIMBS.some((limb) => limb.chain === chain.name));
});
const setIk = (on: boolean) => {
  const instance = selected.value!;
  run(`s3d.humanIk(${instance.id}, ${on});`);
  editor.select([{ kind: 'instance', id: instance.id }]);
};
/** hair that hangs long enough has bones of its own, with a skeleton */
const swings = computed(() => {
  void editor.ui.revision;
  return !!selected.value && canSwing(bonesIn(selected.value.definition.entities).keys());
});
const softness = ref(0.5);
/** the hair follows the motion there is now – or hangs still again */
const setSwing = (on: boolean) => {
  const instance = selected.value!;
  run(`s3d.humanHairSwing(${instance.id}, ${on ? `{ softness: ${softness.value} }` : 'null'});`);
  editor.select([{ kind: 'instance', id: instance.id }]);
};
const poseList = computed(() => {
  void library.stored.length;
  return posesInLibrary();
});
/** a pose from the library: stored on the rig – and keyed at frame 1 while the human has no keys, so it shows at once */
const setPose = async (id: string) => {
  const instance = selected.value!;
  if (!id) {
    return;
  }
  busy.value = true;
  try {
    await preparePose(id);
    const frame = hasBoneKeys(instance.definition.entities) ? '' : ', { frame: 1 }';
    run(`s3d.humanPose(${instance.id}, ${JSON.stringify(id)}${frame});`);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
const OWN_EXPRESSIONS = Object.keys(EXPRESSIONS);
const expressionList = computed(() => {
  void library.stored.length;
  return expressionsInLibrary();
});
const speech = ref('');
/** lip sync from frame 1 – the face units load first, so the script finds them */
const speak = async () => {
  const instance = selected.value!;
  if (!speech.value.trim()) {
    return;
  }
  busy.value = true;
  try {
    await loadFace();
    run(`s3d.humanSpeak(${instance.id}, ${JSON.stringify(speech.value)}, { frame: 1 });`);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
/** an expression: stored on the rig – and keyed at frame 1 while the human has no keys, so it shows at once */
const setExpression = async (id: string) => {
  const instance = selected.value!;
  if (!id) {
    return;
  }
  busy.value = true;
  try {
    await prepareExpression(id);
    const frame = hasBoneKeys(instance.definition.entities) ? '' : ', { frame: 1 }';
    run(`s3d.humanExpression(${instance.id}, ${JSON.stringify(id)}${frame});`);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
    editor.select([{ kind: 'instance', id: instance.id }]);
  }
};
const putOn = (id: string) => {
  if (id) {
    wear([...(store.value?.clothes ?? []), id]);
  }
};

const setMakeup = (index: number, strength: number) => {
  const makeup = (store.value?.look?.makeup ?? [])
    .map((layer, at) => (at === index ? { ...layer, strength } : layer))
    .filter((layer) => layer.strength > 0);
  changeLook({ makeup });
};
const addMakeup = (id: string) => {
  if (id) {
    changeLook({ makeup: [...(store.value?.look?.makeup ?? []), { id, strength: 0.6 }] });
  }
};

const run = (code: string) => {
  const result = context.script.run(code);
  error.value = result.ok ? '' : (result.error ?? '');
  return result;
};

/** values changed: the human is shaped again (one undo step), the selection stays on it */
const change = (
  changed: Partial<HumanValues> & {
    modifiers?: Record<string, number>;
    look?: Look;
    clothes?: string[];
    proxy?: string | null;
    rig?: boolean;
    muscles?: boolean;
    hair?: Partial<Hair> | null;
  },
) => {
  const instance = selected.value!;
  run(`s3d.humanRebuild(${instance.id}, ${JSON.stringify(changed)});`);
  editor.select([{ kind: 'instance', id: instance.id }]);
};

/** one origin moved: the others make room in proportion, so the three keep adding up to one */
const changeOrigin = (origin: (typeof ORIGINS)[number], share: number) => {
  const current = store.value!.values;
  const others = ORIGINS.filter((name) => name !== origin);
  const rest = others.reduce((total, name) => total + current[name], 0);
  const next: Partial<HumanValues> = { [origin]: share };
  for (const name of others) {
    next[name] = rest > 0 ? (current[name] / rest) * (1 - share) : (1 - share) / 2;
  }
  change(next);
};

/** a detail slider moved (a double click sets it back) – with symmetry its mirror too */
const changeDetail = (mod: string, value: number) => {
  const mirror = symmetric.value ? mirrorOf(mod) : null;
  change({ modifiers: { [mod]: value, ...(mirror ? { [mirror]: value } : {}) } });
};
/** every detail slider back to its default */
const resetDetails = () =>
  change({ modifiers: Object.fromEntries(Object.keys(store.value!.modifiers ?? {}).map((mod) => [mod, defaultOf(mod)])) });

/** a new human at the origin – the default one or a random one – selected */
const add = (random: boolean) => {
  if (run(`s3d.human(${random ? JSON.stringify(randomValues()) : '{}'});`).ok) {
    selectNewest();
  }
};
const selectNewest = () => {
  const made = [...editor.entities.instances.values()].pop();
  if (made) {
    editor.select([{ kind: 'instance', id: made.id }]);
  }
};

/** a MakeHuman .mhm file from the disk becomes a new human */
const pickMhm = () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.mhm';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (file && run(`s3d.humanMhm(${JSON.stringify(await file.text())});`).ok) {
      selectNewest();
    }
  };
  input.click();
};
/** the selected human as a .glb or .fbx, downloaded – the skeleton is read first */
const saveFigure = async (script: 'humanGlb' | 'humanFbx') => {
  const instance = selected.value!;
  busy.value = true;
  try {
    await Promise.all([loadRig(), loadFace()]);
    run(`s3d.${script}(${instance.id});`);
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    busy.value = false;
  }
};
/** the selected human as an .mhm file, downloaded */
const saveMhm = () => {
  const instance = selected.value!;
  const name = instance.name || instance.definition.name;
  const text = toMhm(name, store.value!.values, store.value!.modifiers ?? {});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = `${name.replace(/[^\w\-äöüÄÖÜß ]+/g, '_')}.mhm`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
};
</script>
