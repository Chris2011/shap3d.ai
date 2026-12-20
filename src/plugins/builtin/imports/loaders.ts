import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import type { Editor } from '../../../engine/editor';
import { modelToThree } from '../../../engine/commands';
import { imageTexturesReady } from '../../../core/textures';
import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { KMZLoader } from 'three/examples/jsm/loaders/KMZLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { svgUnitMetres } from './svgUnits';
import { fbxOfScene } from './fbxExport';
import { readBlend } from './blend/blendScene';
import type { LoadedScene } from '../../fileFormats';
import { t } from '../../../i18n';

/**
 * The file readers of the "Importformate" plugin. This module (and the three.js loaders it pulls
 * in) is only loaded the first time one of these formats is imported.
 */

/**
 * FBX stores its unit in GlobalSettings › UnitScaleFactor (centimetres per unit: cm = 1, m = 100, inch = 2.54).
 * Returns the factor to metres, or null if the file does not say.
 */
const fbxUnitScale = (data: ArrayBuffer): number | null => {
  const bytes = new Uint8Array(data);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 23));
  if (!head.startsWith('Kaydara FBX Binary')) {
    const match = new TextDecoder().decode(bytes).match(/"UnitScaleFactor"[^\n]*?,\s*([-\d.eE+]+)\s*$/m);
    return match ? parseFloat(match[1]) / 100 : null;
  }
  // binary: P: "UnitScaleFactor", "double", "Number", "", <double> – three 'S' string props, then a 'D'
  const key = new TextEncoder().encode('UnitScaleFactor');
  outer: for (let i = 0; i < bytes.length - key.length; i++) {
    for (let k = 0; k < key.length; k++) {
      if (bytes[i + k] !== key[k]) {
        continue outer;
      }
    }
    const view = new DataView(data);
    let cursor = i + key.length;
    for (let skip = 0; skip < 3; skip++) {
      if (bytes[cursor] !== 0x53) {
        return null;
      }
      cursor += 5 + view.getUint32(cursor + 1, true);
    }
    if (bytes[cursor] !== 0x44) {
      return null;
    }
    const value = view.getFloat64(cursor + 1, true);
    return value > 0 ? value / 100 : null;
  }
  return null;
};

/**
 * SVG (logos, lettering, laser templates): every closed shape of a path becomes a flat face on the ground – holes
 * (the inside of an O) stay open – in the path's fill colour. Its size comes from the drawing (mm stay mm).
 */
const readSvg = (text: string): LoadedScene => {
  const group = new THREE.Group();
  for (const path of new SVGLoader().parse(text).paths) {
    const fill = (path.userData?.style as { fill?: string } | undefined)?.fill;
    const colour = fill && fill !== 'none' && fill !== 'transparent' ? fill : '#ffffff';
    for (const shape of SVGLoader.createShapes(path)) {
      // SVG's y runs down: mirror it, and turn the triangles round so they face up again
      const geometry = new THREE.ShapeGeometry(shape).scale(1, -1, 1);
      const index = geometry.getIndex();
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          const second = index.getX(i + 1);
          index.setX(i + 1, index.getX(i + 2));
          index.setX(i + 2, second);
        }
      }
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: new THREE.Color().setStyle(colour) })));
    }
  }
  if (!group.children.length) {
    throw new Error(t('imports.errors.svgEmpty'));
  }
  return { object: group, upY: false, scale: svgUnitMetres(text) };
};

/** this long the import waits for pictures of a file whose loader does not say when they are there (ms) */
const PICTURE_WAIT = 3000;

/** Reads one file into a three.js scene (with its up axis and unit), its pictures loaded. */
export const loadScene = async (ext: string, file: File): Promise<LoadedScene> => {
  // the loaders hand back the scene while its pictures still load – the import reads them right away
  const manager = new THREE.LoadingManager();
  let loading = false;
  manager.onStart = () => (loading = true);
  const loaded = new Promise<void>((resolve) => {
    // also called when a picture is missing
    manager.onLoad = () => {
      loading = false;
      resolve();
    };
  });
  const scene = await readScene(ext, file, manager);
  if (loading) {
    await loaded;
  }
  if (ext === 'kmz' || ext.startsWith('usd')) {
    // shortcut: the loaders of KMZ and USD load pictures without the manager – drop this when three.js passes it on
    const pictures: THREE.Texture[] = [];
    scene.object.traverse((object) => {
      for (const material of [(object as THREE.Mesh).material].flat() as (THREE.MeshStandardMaterial | undefined)[]) {
        if (material?.map) {
          pictures.push(material.map);
        }
      }
    });
    const end = performance.now() + PICTURE_WAIT;
    while (performance.now() < end && pictures.some((map) => !(map.image as HTMLImageElement | null)?.width)) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  return scene;
};

const readScene = async (ext: string, file: File, manager: THREE.LoadingManager): Promise<LoadedScene> => {
  const buffer = () => file.arrayBuffer(),
    text = () => file.text();
  switch (ext) {
    // Collada handles its own unit (<unit meter>) and up axis (<up_axis>) and hands back a Y-up scene in metres
    case 'dae': {
      const collada = new ColladaLoader(manager).parse(await text(), '');
      if (!collada?.scene) {
        throw new Error(t('imports.errors.collada'));
      }
      return { object: collada.scene, upY: true, scale: 1 };
    }
    case 'kmz':
      return { object: new KMZLoader().parse(await buffer()).scene, upY: true, scale: 1 };
    // FBX (3ds Max, Blender, Maya): the loader turns Z-up files to Y-up, units vary (often cm)
    case 'fbx': {
      const data = await buffer();
      return { object: new FBXLoader(manager).parse(data, ''), upY: true, scale: fbxUnitScale(data) };
    }
    // 3DS (old 3ds Max format): stays in its own Z-up space, units vary
    case '3ds':
      return { object: new TDSLoader(manager).parse(await buffer(), ''), upY: false, scale: null };
    case 'ply': {
      const geometry = new PLYLoader().parse(await buffer());
      geometry.computeVertexNormals();
      return {
        object: new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: geometry.hasAttribute('color') })),
        upY: true,
        scale: null,
      };
    }
    // 3MF and AMF (3D printing) are Z-up in millimetres
    case '3mf':
      return { object: new ThreeMFLoader(manager).parse(await buffer()), upY: false, scale: 0.001 };
    case 'amf':
      return { object: new AMFLoader().parse(await buffer()), upY: false, scale: 0.001 };
    case 'wrl':
    case 'vrml':
      return { object: new VRMLLoader(manager).parse(await text(), ''), upY: true, scale: 1 };
    case 'usdz':
    case 'usda':
    case 'usdc':
    case 'usd': {
      const data = await buffer();
      const object = await new Promise<THREE.Object3D>((resolve, reject) =>
        new USDLoader(manager).parse(data, '', resolve as any, reject as any),
      );
      return { object, upY: true, scale: 1 };
    }
    case 'svg':
      return readSvg(await text());
    // Blender files are read right here in the browser (Z-up, metres) – no Blender needed
    case 'blend': {
      const result = readBlend(await buffer());
      if (!result.objects) {
        throw new Error(
          t('imports.errors.blendEmpty', { version: (result.version / 100).toFixed(2) }) +
            (result.skipped.length ? ` ${t('imports.errors.skipped', { list: result.skipped.slice(0, 3).join(', ') })}` : ''),
        );
      }
      return { object: result.scene, upY: false, scale: 1 };
    }
  }
  throw new Error(t('imports.errors.unsupported', { ext }));
};

/** the model as USDZ – the materials as they are exported to glTF, in the metres and Z up of the model */
export const exportUsdz = async (editor: Editor) => {
  const scene = modelToThree(editor);
  await imageTexturesReady();
  const bytes = await new USDZExporter().parseAsync(scene);
  return new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'model/vnd.usdz+zip' });
};

/** a texture as a data URL FBX readers know: an own PNG or JPEG as it is, all else drawn */
const pictureOf = ({ image, userData }: THREE.Texture) => {
  const source = image as HTMLImageElement | HTMLCanvasElement;
  if (source instanceof HTMLImageElement && /^data:image\/(png|jpeg);base64,/.test(source.src)) {
    return source.src;
  }
  if (!source.width) {
    return undefined;
  }
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext('2d')!.drawImage(source, 0, 0);
  return canvas.toDataURL(userData.mimeType ?? 'image/png');
};

/** the model as binary FBX – the same scene and materials as for glTF, its pictures inside the file */
export const exportFbx = async (editor: Editor) => {
  const scene = modelToThree(editor);
  await imageTexturesReady();
  // inside the turn to y up, which the file writes into its points
  return new Blob([fbxOfScene(scene.children[0].children[0], pictureOf)]);
};
