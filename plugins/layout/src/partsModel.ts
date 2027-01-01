// The parts of the model for the parts list (partsList.ts draws them): every visible group and component with faces of
// its own, its material and its size in its own axes.
import type { Entities } from '../../../src/core/model';
import type { PartsListElement } from './document';
import { attributeColumns, partsTable, type FoundPart, type PartsRow } from './partsList';
import { THREE, pluginContext } from './runtime';

/** the material most of a part's own faces have */
const facesMaterial = (entities: Entities) => {
  const counts = new Map<string, number>();
  for (const face of entities.faces.values()) {
    if (face.material) {
      counts.set(face.material, (counts.get(face.material) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
};

/** every visible group and component of the model with faces of its own, its size in its own axes (scale included) */
export const partsOfModel = (): FoundPart[] => {
  const found: FoundPart[] = [];
  const walk = (entities: Entities, matrix: InstanceType<typeof THREE.Matrix4>, inherited: string | undefined) => {
    for (const instance of entities.instances.values()) {
      if (instance.hidden) {
        continue;
      }
      const world = matrix.clone().multiply(instance.matrix);
      const material = instance.material ?? inherited;
      const own = instance.definition.entities;
      if (own.faces.size) {
        const scale = new THREE.Vector3();
        world.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
        const box = own.bounds().getSize(new THREE.Vector3());
        found.push({
          name: instance.name || instance.definition.name,
          material: material ?? facesMaterial(own),
          size: [Math.abs(box.x * scale.x), Math.abs(box.y * scale.y), Math.abs(box.z * scale.z)],
          attributes: instance.definition.attributes,
        });
      }
      walk(own, world, material);
    }
  };
  walk(pluginContext().editor.model.root, new THREE.Matrix4(), undefined);
  return found;
};

let cache: { revision: number; parts: FoundPart[]; rows: Map<string, PartsRow[]> } | null = null;
const current = () => {
  const revision = pluginContext().editor.ui.revision;
  if (cache?.revision !== revision) {
    cache = { revision, parts: partsOfModel(), rows: new Map() };
  }
  return cache;
};
/** the model's parts as it is now – worked out once per change of the model */
export const currentFound = (): FoundPart[] => current().parts;
/** the rows of a parts list for the model as it is now – worked out once per change and choice of attributes */
export const currentParts = (element: PartsListElement): PartsRow[] => {
  const { parts, rows } = current();
  const columns = attributeColumns(element);
  const key = JSON.stringify(columns);
  const table = rows.get(key) ?? partsTable(parts, columns);
  rows.set(key, table);
  return table;
};
