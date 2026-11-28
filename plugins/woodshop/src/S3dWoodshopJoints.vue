<template>
  <label class="s3d-ws-field">
    <span>{{ t('woodshop.joints.kind') }}</span>
    <select class="s3d-input" :value="joint.kind" @change="joint.kind = ($event.target as HTMLSelectElement).value as JointKind">
      <option v-for="kind in KINDS" :key="kind" :value="kind">{{ t(`woodshop.joints.kinds.${kind}`) }}</option>
    </select>
  </label>
  <label v-for="key in SIZES[joint.kind]" :key="key" class="s3d-ws-field">
    <span>{{ t(`woodshop.joints.fields.${joint.kind}.${key}`) }}</span>
    <input
      class="s3d-input"
      type="number"
      min="0"
      step="1"
      :value="Math.round(joint[key] * 10000) / 10"
      @change="setSize(key, ($event.target as HTMLInputElement).value)"
      @keydown.stop
    />
  </label>
  <template v-if="joint.kind === 'fingers'">
    <label class="s3d-ws-field">
      <span>{{ t('woodshop.joints.fields.fingers.count') }}</span>
      <input
        class="s3d-input"
        type="number"
        min="2"
        max="40"
        step="1"
        :value="joint.count"
        @change="setCount(($event.target as HTMLInputElement).value)"
        @keydown.stop
      />
    </label>
    <label class="s3d-check">
      <input
        type="checkbox"
        :checked="joint.startWithFinger"
        @change="joint.startWithFinger = ($event.target as HTMLInputElement).checked"
      />
      {{ t('woodshop.joints.fields.fingers.startWithFinger') }}
    </label>
  </template>
  <button class="s3d-btn" @click="editor.setTool(JOINT_TOOL)">{{ t('woodshop.joints.start') }}</button>
  <p class="s3d-ws-hint">{{ t(`woodshop.joints.hints.${joint.kind}`) }}</p>
</template>

<script setup lang="ts">
import { useJointSettings } from './joint';
import { JOINT_TOOL } from './jointTool';
import type { JointKind, JointSettings } from './joinery';
import { pluginContext, t } from './runtime';

/** Joints: the kind and sizes of the next joint, and the tool that cuts it. */
const editor = pluginContext().editor;
const joint = useJointSettings();
const KINDS: JointKind[] = ['tenon', 'mortise', 'fingers'];
type Size = 'length' | 'thickness' | 'shoulder' | 'depth';
const SIZES: Record<JointKind, Size[]> = {
  tenon: ['length', 'thickness', 'shoulder'],
  mortise: ['length', 'thickness', 'depth'],
  fingers: ['depth'],
};

/** sizes are typed in mm; a shoulder may be 0 */
const setSize = (key: Size, text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (Number.isFinite(millimetres) && (millimetres > 0 || (key === 'shoulder' && millimetres === 0))) {
    (joint as JointSettings)[key] = millimetres / 1000;
  }
};
const setCount = (text: string) => {
  const count = Math.round(Number(text));
  if (Number.isFinite(count) && count >= 2) {
    joint.count = Math.min(40, count);
  }
};
</script>
