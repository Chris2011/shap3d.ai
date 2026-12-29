import type * as THREE from 'three';
import type { Editor } from '../engine/editor';
import { t } from '../i18n';

/** What a scene importer hands back: the three.js scene plus how to bring it into our Z-up metre world. */
export interface LoadedScene {
  object: THREE.Object3D;
  /** the scene is Y-up and gets turned to Z-up */
  upY: boolean;
  /** factor from file units to metres; null = unknown (guessed from the size: mm/cm/m) */
  scale: number | null;
  /** colours per corner multiply a material's picture (as in glTF) – otherwise the picture takes their place */
  tints?: boolean;
  /** what the reader left out, for the message: hidden parts, coarser levels of detail, surfaces it cannot read */
  leftOut?: { hidden: number; coarser: number; unread: number };
}

/**
 * Import handlers contributed by plugins, keyed by lower-case file extension. Either `import`
 * does everything itself, or `loadScene` only reads the file – the app then converts the scene
 * to faces, guesses units, places it on the ground and makes it one undo step (like the built-in formats).
 */
export interface FileImporter {
  label: string;
  import?: (file: File, editor: Editor) => void | Promise<void>;
  /** `companions`: files picked or dropped with it (pictures, .mtl, .bin), to find what the file names by its name */
  loadScene?: (file: File, companions?: File[]) => Promise<LoadedScene>;
}

export const pluginImporters = new Map<string, FileImporter>();

export const registerImporter = (extensions: string[], importer: FileImporter) => {
  if (!importer.import && !importer.loadScene) {
    throw new Error(t('plugins.errors.importerNeedsHandler'));
  }
  const keys = extensions.map((extension) => extension.replace(/^\./, '').toLowerCase());
  const taken = keys.find((key) => pluginImporters.has(key));
  if (taken) {
    throw new Error(t('plugins.errors.importerExists', { ext: taken }));
  }
  for (const key of keys) {
    pluginImporters.set(key, importer);
  }
  return () => {
    for (const key of keys) {
      if (pluginImporters.get(key) === importer) {
        pluginImporters.delete(key);
      }
    }
  };
};
