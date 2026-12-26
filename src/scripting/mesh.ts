import * as THREE from 'three';
import type { Editor } from '../engine/editor';
import { Entities, MESH_POINT_TOLERANCE } from '../core/model';
import type { RunResult } from './api';
import { t } from '../i18n';
import { colorsOfFace } from '../core/plainColor';

/**
 * OBJ meshes (e.g. raw LLaMA-Mesh output: only `v x y z` and `f a b c` lines), with texture coordinates (`vt u v`,
 * `f a/ta b/tb c/tc`) and colours per point (`v x y z r g b`) where they have some. Everything else – prose, code fences, normals, groups – is ignored.
 */
export interface ObjMesh {
  verts: THREE.Vector3[];
  faces: number[][];
  /** optional material name per face (same order as `faces`) */
  materials?: (string | null | undefined)[];
  /** optional texture coordinates per face: u, v for each of its corners after another */
  uvs?: (number[] | null | undefined)[];
  /** optional colours per face: red, green, blue (linear, 0 … 1) for each of its corners after another */
  colors?: (number[] | null | undefined)[];
}
export interface MeshOptions {
  /** largest side in metres (default 1) */
  size?: number;
  /** the file is Y-up (OBJ convention, LLaMA-Mesh) and gets rotated to Z-up – default true */
  yUp?: boolean;
  /** soften edges between faces flatter than this angle (deg), 0 = keep all edges – default 30 */
  smooth?: number;
  /** false = keep the coordinates as they are (times `scale`) instead of fitting to `size` and centring – default true */
  fit?: boolean;
  /** with fit: false – factor from file units to metres (e.g. 0.001 for millimetres) */
  scale?: number;
}

/** True if the text looks like an OBJ mesh rather than a script. */
export const looksLikeObj = (text: string): boolean => {
  return (text.match(/^\s*v\s+-?[\d.]/gm) ?? []).length >= 3 && /^\s*f\s+\d/m.test(text) && !/\b(s3d|fw|su)\./.test(text);
};

export const parseObj = (text: string): ObjMesh => {
  const verts: THREE.Vector3[] = [];
  const faces: number[][] = [];
  const places: [number, number][] = [];
  const uvs: (number[] | null)[] = [];
  const tints: (THREE.Color | null)[] = [];
  const colors: (number[] | null)[] = [];
  const materials: (string | null)[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'v' && parts.length >= 4) {
      verts.push(new THREE.Vector3(+parts[1], +parts[2], +parts[3]));
      const rgb = parts.slice(4, 7).map(Number);
      const whole = rgb.length === 3 && rgb.every(Number.isFinite);
      tints.push(whole ? new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace) : null);
    } else if (parts[0] === 'vt' && parts.length >= 3) {
      places.push([+parts[1], +parts[2]]);
    } else if (parts[0] === 'f' && parts.length >= 4) {
      const corners = parts.slice(1).map((corner) => corner.split('/').map((number) => parseInt(number, 10)));
      const at = (number: number, count: number) => (number < 0 ? count + number : number - 1);
      const face = corners.map(([vertex]) => at(vertex, verts.length));
      faces.push(face);
      const own = face.flatMap((vertex) => tints[vertex] ?? []);
      const colored = own.length === face.length ? colorsOfFace(own) : null;
      materials.push(colored?.material ?? null);
      colors.push(colored?.colors ?? null);
      const uv = corners.flatMap(([, place]) => places[at(place, places.length)] ?? []);
      uvs.push(uv.length === corners.length * 2 && uv.every(Number.isFinite) ? uv : null);
    }
  }
  return { verts, faces, uvs, ...(materials.some(Boolean) && { materials }), ...(colors.some(Boolean) && { colors }) };
};

/** Builds the mesh into `ents`: scaled to `size`, centred in X/Y, standing on z = 0 (or kept in place with `fit: false`). Returns the face count. */
export const buildMesh = (ents: Entities, mesh: ObjMesh, opts: MeshOptions = {}): number => {
  const { size = 1, yUp = true, smooth = 30, fit = true } = opts;
  if (!mesh.verts.length || !mesh.faces.length) {
    throw new Error(t('mesh.noMesh'));
  }
  if (mesh.verts.some((vertex) => !isFinite(vertex.x + vertex.y + vertex.z))) {
    throw new Error(t('mesh.invalidCoordinates'));
  }
  const pts = mesh.verts.map((vertex) => (yUp ? new THREE.Vector3(vertex.x, -vertex.z, vertex.y) : vertex.clone()));
  const box = new THREE.Box3().setFromPoints(pts);
  const extent = box.getSize(new THREE.Vector3());
  const scale = fit ? size / Math.max(extent.x, extent.y, extent.z, 1e-9) : (opts.scale ?? 1);
  // fit: centred on the ground; otherwise in place
  const center = box.getCenter(new THREE.Vector3());
  const origin = fit ? new THREE.Vector3(center.x, center.y, box.min.z) : new THREE.Vector3();
  const ids = pts.map((point) => ents.addVertex(point.clone().sub(origin).multiplyScalar(scale), MESH_POINT_TOLERANCE));
  let made = 0;
  for (const [faceNumber, faceIndices] of mesh.faces.entries()) {
    if (faceIndices.some((i) => !(i >= 0 && i < ids.length))) {
      continue;
    }
    const kept = faceIndices.map((i) => ids[i]).map((x, i, all) => x !== all[(i + 1) % all.length]);
    const loop = faceIndices.map((i) => ids[i]).filter((_, i) => kept[i]);
    if (new Set(loop).size < 3) {
      continue;
    }
    const material = mesh.materials?.[faceNumber] ?? undefined;
    /** the corners' texture coordinates or colours, without those of corners that fell together */
    const own = (given: number[] | null | undefined, width: number) =>
      given?.length === faceIndices.length * width ? given.filter((_, k) => kept[Math.floor(k / width)]) : undefined;
    const uv = own(mesh.uvs?.[faceNumber], 2);
    const colors = own(mesh.colors?.[faceNumber], 3);
    if (ents.createFaceRaw(loop, [], { ...(material && { material }), ...(uv && { uv }), ...(colors && { colors }) })) {
      made++;
    }
  }
  ents.mergeMeshFaces();
  ents.softenFlatEdges(ents.edges.keys());
  if (smooth > 0) {
    ents.autoSoften([...ents.edges.keys()], smooth);
  }
  return made;
};

/** Import OBJ text as a component placed next to the existing model (one undo step). */
export const importObj = (editor: Editor, text: string, opts: MeshOptions & { name?: string; label?: string } = {}): RunResult => {
  const startedAt = performance.now();
  try {
    const mesh = parseObj(text);
    const ents = new Entities();
    const made = buildMesh(ents, mesh, opts);
    const size = opts.size ?? 1;
    editor.commit(opts.label ?? 'undo.insertMesh', () => {
      const def = editor.model.newDefinition(editor.model.uniqueDefName(opts.name ?? 'Mesh'), true, ents);
      const box = editor.model.bounds();
      const x = box.isEmpty() ? 0 : box.max.x + 0.5 + size / 2;
      const inst = editor.entities.addInstance(def, new THREE.Matrix4().makeTranslation(x, 0, 0), '');
      editor.select([{ kind: 'instance', id: inst.id }]);
    });
    editor.zoomExtents();
    return {
      ok: true,
      logs: [{ kind: 'log', text: t('mesh.imported', { vertices: mesh.verts.length, faces: made }) }],
      durationMs: performance.now() - startedAt,
    };
  } catch (error: any) {
    return { ok: false, logs: [], error: error?.message ?? String(error), durationMs: performance.now() - startedAt };
  }
};
