// Importing a DXF drawing: its lines as edges in a new group at the origin, each layer a tag – one undo step. Closed
// flat outlines become faces (ready to push/pull), as when drawing them.
import * as THREE from 'three';
import type { Editor } from '../../../engine/editor';
import { t } from '../../../i18n';
import { parseDxf } from './dxfParse';

/** above this many segments edges are not joined into faces – finding faces among that many takes long */
const FACE_LIMIT = 5000;

/** a colour for a new tag, from its name – the same layer gets the same colour each time */
const tagColour = (name: string) => {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return '#' + new THREE.Color().setHSL((Math.abs(hash) % 360) / 360, 0.5, 0.55).getHexString();
};

export const importDxf = async (file: File, editor: Editor) => {
  let drawing;
  try {
    drawing = parseDxf(await file.text());
  } catch {
    throw new Error(t('imports.errors.dxfUnreadable', { name: file.name }));
  }
  if (!drawing.segments.length) {
    throw new Error(t('imports.errors.dxfEmpty'));
  }
  // a drawing without a unit is taken as millimetres, as most CAD drawings are
  const scale = drawing.unit ?? 0.001;
  const point = ([x, y, z]: number[]) => new THREE.Vector3(x * scale, y * scale, z * scale);
  const detectFaces = drawing.segments.length <= FACE_LIMIT;
  const layers = new Set<string>();
  editor.commit('imports.undo.dxf', () => {
    const model = editor.model;
    const name = model.uniqueDefName(file.name.replace(/\.[^.]+$/, '') || 'DXF'); // i18n-ignore – fallback name
    const definition = model.newDefinition(name, false);
    for (const { start, end, layer } of drawing.segments) {
      const edges = definition.entities.addLine(point(start), point(end), { detectFaces });
      // layer "0" is every drawing's default – no tag for it
      if (layer !== '0') {
        layers.add(layer);
        edges.forEach((edge) => (edge.tag = layer));
      }
    }
    for (const layer of layers) {
      if (!model.tags.some((tag) => tag.name === layer)) {
        model.tags.push({ name: layer, visible: true, color: tagColour(layer) });
      }
    }
    const instance = editor.entities.addInstance(definition, new THREE.Matrix4(), name);
    editor.select([{ kind: 'instance', id: instance.id }]);
  });
  editor.zoomExtents();
  const skipped = Object.entries(drawing.skipped).map(([type, count]) => `${count} × ${type}`);
  editor.toast(
    t('imports.dxfDone', { name: file.name, count: drawing.segments.length, layers: layers.size }) +
      (drawing.unit ? '' : ` ${t('imports.dxfNoUnit')}`) +
      (skipped.length ? ` ${t('imports.errors.skipped', { list: skipped.slice(0, 4).join(', ') })}` : ''),
  );
};
