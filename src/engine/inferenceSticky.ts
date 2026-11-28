// Hysteresis for snapping, so a shaky hand at the rim of a snap radius does not make the inference flicker – plain
// numbers only, checked in scripts/checks/inferenceSticky.check.mts.

export interface Near<T> {
  item: T;
  /** screen distance in pixels */
  dist: number;
}

/**
 * What the cursor snaps to now. Something new snaps only within `capture`; what snapped before (`previous`) stays
 * out to `release` and as long as no rival is closer by `sticky` pixels or more.
 */
export const stickyChoice = <T>(
  previous: Near<T> | null,
  rival: Near<T> | null,
  capture: number,
  release: number,
  sticky: number,
): T | null => {
  const fresh = rival && rival.dist < capture ? rival : null;
  if (previous && previous.dist < release && (!fresh || previous.dist < fresh.dist + sticky)) {
    return previous.item;
  }
  return fresh?.item ?? null;
};
