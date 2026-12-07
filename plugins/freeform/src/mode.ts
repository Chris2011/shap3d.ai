// What a click on the cage does in Edit cage – chosen in the panel, kept while the app runs.
import { reactive } from 'vue';

export type EditMode = 'move' | 'extrude' | 'crease';
export const EDIT_MODES: EditMode[] = ['move', 'extrude', 'crease'];

let state: { mode: EditMode } | null = null;
/** made on first use – the package's `vue` is the app's only once the plugin runs */
export const useEditMode = () => (state ??= reactive({ mode: 'move' as EditMode }));
