import { ref, type Ref } from 'vue';
import { useStorage } from '@vueuse/core';

/**
 * How well the view is drawn on this computer: "standard" is the plain look for drawing on any computer, "high" and
 * "ultra" add studio light, reflections, finer shadows and more pixels per point for a strong graphics card. It belongs
 * to the computer, not to the model – a file looks the same in size and content everywhere.
 */
export const QUALITY_LEVELS = ['standard', 'high', 'ultra'] as const;
export type ViewQuality = (typeof QUALITY_LEVELS)[number];
export const isQuality = (value: unknown): value is ViewQuality => QUALITY_LEVELS.includes(value as ViewQuality);

export interface QualityLook {
  /** width of the sun's shadow map in pixels */
  shadowMap: number;
  /** how soft the edge of a shadow is, in pixels of that map */
  shadowSoftness: number;
  /** pixels drawn per point of the screen at least (a sharp screen has more of its own) – more smooths hair and edges */
  pixels: number;
  /** how many times every strip of hair is drawn beside itself */
  strands: number;
  /** studio light with reflections, physically based faces, bright spots held back, and corners darkened */
  studio: boolean;
}
export const QUALITY_LOOKS: Record<ViewQuality, QualityLook> = {
  standard: { shadowMap: 2048, shadowSoftness: 1, pixels: 0, strands: 1, studio: false },
  high: { shadowMap: 4096, shadowSoftness: 4, pixels: 1.5, strands: 2, studio: true },
  ultra: { shadowMap: 8192, shadowSoftness: 9, pixels: 2, strands: 4, studio: true },
};

// screenshots are the same on every computer: the address says which level, the stored choice stays untouched
const address = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const asked = address.get('quality');
export const viewQuality: Ref<ViewQuality> = address.has('shot')
  ? ref(isQuality(asked) ? asked : 'standard')
  : useStorage<ViewQuality>('s3d:quality', 'standard');
if (!isQuality(viewQuality.value)) {
  viewQuality.value = 'standard';
}
