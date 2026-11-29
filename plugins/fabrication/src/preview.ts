// The cuts drawn over the model while the panel is open: every plate's outlines in its plane, red like the laser's
// cutting lines.
import type { Overlay } from '../../../src/engine/overlay';
import type { PluginContext } from '../../../src/plugins/types';
import { currentPlates, usePreview } from './model';
import { planeAxes } from './slicing';
import { THREE } from './runtime';

export const drawCuts = (context: PluginContext, overlay: Overlay) => {
  if (!usePreview().preview) {
    return;
  }
  const { plates, settings } = currentPlates(context);
  const [a, u, v] = planeAxes(settings.axis);
  for (const plate of plates) {
    for (const outline of plate.outlines) {
      const points = outline.map(([pu, pv]) => {
        const point = new THREE.Vector3();
        point.setComponent(a, plate.at);
        point.setComponent(u, pu);
        point.setComponent(v, pv);
        return point;
      });
      overlay.polyline(points, '#e03131', 1.5, true);
    }
  }
};
