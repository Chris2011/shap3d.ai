// What a model holds, in a few numbers – kept with each saved version, so a version can be compared with the model
// as it is now. Plain numbers only, checked in scripts/checks/versions.check.mts.

export interface ModelStats {
  faces: number;
  edges: number;
  /** groups and components (definitions) */
  groups: number;
  materials: number;
}

export const STAT_KEYS: (keyof ModelStats)[] = ['faces', 'edges', 'groups', 'materials'];

/** the numbers that differ between a version (`then`) and now, with how much more or less there is now */
export const statsChanges = (then: ModelStats, now: ModelStats) =>
  STAT_KEYS.filter((key) => then[key] !== now[key]).map((key) => ({ key, before: then[key], now: now[key], change: now[key] - then[key] }));

/** a change as text: +12 or −3 (a real minus sign) */
export const signed = (change: number) => (change > 0 ? `+${change}` : change < 0 ? `−${-change}` : '0');
