import { reactive } from 'vue';
import type { PluginContext } from '../../types';

/**
 * Ted's state: whether his bubble is open, until when he takes a break (he stays away until then), and the tools he has
 * explained already – a new one gets the small dot on his figure, once.
 */
export const tedState = reactive({ open: false, pausedUntil: 0, explained: [] as string[] });

let storage: PluginContext['storage'] | null = null;

/** reads what Ted keeps between sessions – called when the plugin starts */
export const loadTed = (context: PluginContext) => {
  storage = context.storage;
  tedState.pausedUntil = Number(storage.get('pausedUntil', 0)) || 0;
  tedState.explained = (storage.get('explained', []) as string[]).filter((id) => typeof id === 'string');
};

/** "Ted, Pause": away until the start of tomorrow */
export const pauseTed = () => {
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  Object.assign(tedState, { open: false, pausedUntil: tomorrow.getTime() });
  storage?.set('pausedUntil', tedState.pausedUntil);
};

export const bringTedBack = () => {
  tedState.pausedUntil = 0;
  storage?.set('pausedUntil', 0);
};

export const isTedAway = () => Date.now() < tedState.pausedUntil;

/** the tool counts as explained once Ted's bubble showed it */
export const markExplained = (tool: string) => {
  if (!tedState.explained.includes(tool)) {
    tedState.explained.push(tool);
    storage?.set('explained', [...tedState.explained]);
  }
};
