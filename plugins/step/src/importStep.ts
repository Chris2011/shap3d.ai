// STEP to model: the file is read in a worker (stepWorker.ts), the faces are made in another (meshes.prepareAll); this
// module builds the tree as nested groups – an assembly a group of groups, a part a group of faces – with one model
// material per colour. The importer places it on the ground at the origin; s3d.step() where the script says.
import type { Definition, Entities } from '../../../src/core/model';
import type { Editor } from '../../../src/engine/editor';
import type { PreparedMesh } from '../../../src/scripting/preparedMesh';
import type { GroupHandle, ScriptApi } from '../../../src/scripting/api';
import { pluginContext, t, THREE } from './runtime';
import { triangleCount, type Point, type StepNode } from './stepMesh';
// oxlint-disable-next-line import/default -- made by the build
import StepWorker from './stepWorker.ts?worker&inline';
import type { StepWorkerAnswer, StepWorkerRequest } from './stepWorker';

/** edges between faces flatter than this are drawn soft – curved CAD faces come as many small triangles */
const SOFT_ANGLE = 25;

/** a read file: its tree and the faces of each node, made off the main thread */
interface ReadStep {
  tree: StepNode;
  faces: Map<StepNode, PreparedMesh>;
}

const errorText = (error: string) => (error.startsWith('step.errors.') ? t(error) : t('step.errors.failed', { error }));

/** reads STEP bytes in a worker that is gone afterwards, then makes the faces */
const readStep = async (fileData: Uint8Array, name: string): Promise<ReadStep> => {
  const context = pluginContext();
  const worker = new StepWorker();
  let answer: StepWorkerAnswer;
  try {
    answer = await new Promise<StepWorkerAnswer>((resolve, reject) => {
      worker.onerror = (event) => reject(new Error(event.message));
      worker.onmessage = (event) => resolve(event.data);
      const request: StepWorkerRequest = {
        urls: { js: context.assets.url('occt-import-js.js'), wasm: context.assets.url('occt-import-js.wasm') },
        fileData,
        name,
      };
      worker.postMessage(request, [fileData.buffer]);
    });
  } finally {
    worker.terminate();
  }
  if (!answer.ok) {
    throw new Error(errorText(answer.error));
  }
  const withMesh: StepNode[] = [];
  const collect = (node: StepNode) => {
    if (node.mesh) {
      withMesh.push(node);
    }
    node.children.forEach(collect);
  };
  collect(answer.tree);
  const prepared = await context.meshes.prepareAll(
    withMesh.map((node) => ({
      mesh: { vertices: node.mesh!.vertices, faces: node.mesh!.faces, faceMaterials: node.mesh!.colors.map(materialName) },
      options: { smooth: SOFT_ANGLE },
    })),
  );
  return { tree: answer.tree, faces: new Map(withMesh.map((node, index) => [node, prepared[index]])) };
};

/** the model material of a STEP colour – null: none */
const materialName = (color: string | null) => (color ? `STEP ${color}` : null);

/** the colours of the read file as model materials – inside the undo step that builds it */
const addMaterials = (editor: Editor, tree: StepNode) => {
  const materials = editor.model.materials;
  const gather = (node: StepNode): string[] =>
    [...(node.mesh?.colors ?? []), ...node.children.flatMap(gather)].filter((color) => color !== null);
  for (const color of new Set(gather(tree))) {
    const name = materialName(color)!;
    if (!materials.some((material) => material.name === name)) {
      materials.push({ name, color, opacity: 1 });
    }
  }
};

/** a node's faces and its children (as groups) into `entities` – inside an undo step */
const buildInto = (editor: Editor, entities: Entities, node: StepNode, faces: ReadStep['faces']) => {
  const model = editor.model;
  const prepared = faces.get(node);
  if (prepared) {
    pluginContext().meshes.build(entities, prepared);
  }
  for (const child of node.children) {
    const definition = model.newDefinition(model.uniqueDefName(child.name), false);
    buildInto(editor, definition.entities, child, faces);
    entities.addInstance(definition, new THREE.Matrix4(), child.name);
  }
};

/** the group's place so the bottom centre of its box stands on `at` */
const standOn = (definition: Definition, at: Point) => {
  const box = definition.entities.bounds();
  if (box.isEmpty()) {
    throw new Error(t('step.errors.noGeometry'));
  }
  return new THREE.Matrix4().makeTranslation(at[0] - (box.min.x + box.max.x) / 2, at[1] - (box.min.y + box.max.y) / 2, at[2] - box.min.z);
};

/** Imports a .step/.stp file as nested groups – one undo step, on the ground at the origin. */
export const importStep = async (file: File, editor: Editor) => {
  const read = await readStep(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.(step|stp)$/i, ''));
  editor.commit('undo.import', () => {
    addMaterials(editor, read.tree);
    const definition = editor.model.newDefinition(editor.model.uniqueDefName(read.tree.name), false);
    buildInto(editor, definition.entities, read.tree, read.faces);
    const instance = editor.entities.addInstance(definition, standOn(definition, [0, 0, 0]), read.tree.name);
    editor.select([{ kind: 'instance', id: instance.id }]);
  });
  let parts = 0;
  const count = (node: StepNode) => {
    parts += node.mesh ? 1 : 0;
    node.children.forEach(count);
  };
  count(read.tree);
  editor.toast(t('step.imported', { file: file.name, parts, triangles: triangleCount(read.tree) }));
  editor.zoomExtents();
};

// ------------------------------------------------------------------ scripts

/** files read for scripts, by their text – a script asks again after reading (retryAfter) and finds it here */
const readForScripts = new Map<string, ReadStep | { error: Error }>();
const reading = new Map<string, Promise<unknown>>();

const readText = (text: string) => {
  let running = reading.get(text);
  if (!running) {
    running = readStep(new TextEncoder().encode(text), 'STEP')
      .then((read) => readForScripts.set(text, read))
      .catch((error: Error) => readForScripts.set(text, { error }))
      .finally(() => reading.delete(text));
    reading.set(text, running);
  }
  return running;
};

/**
 * s3d.step – the STEP file's text (from a STEP export, a generator …) as nested groups standing on `at`. The first run
 * reads it in the background and runs the script again; returns the group.
 */
export const step = (api: ScriptApi, text: string, options: { at?: Point; name?: string } = {}): GroupHandle => {
  if (typeof text !== 'string' || !/ISO-10303-21/.test(text)) {
    throw new Error(t('step.errors.notStep'));
  }
  const read = readForScripts.get(text);
  if (!read) {
    const error = new Error(t('step.errors.reading')) as Error & { retryAfter?: Promise<unknown> };
    error.stack = error.message;
    error.retryAfter = readText(text);
    throw error;
  }
  if ('error' in read) {
    readForScripts.delete(text);
    throw read.error;
  }
  // kept only until the script has run with it
  readForScripts.delete(text);
  addMaterials(api.editor, read.tree);
  const group = api.group(options.name ?? read.tree.name, () => buildInto(api.editor, api.ents, read.tree, read.faces));
  group.inst.matrix.copy(standOn(group.inst.definition, options.at ?? [0, 0, 0]));
  return group;
};
