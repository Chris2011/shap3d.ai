// Files picked or dropped together with a 3D file – its .mtl, .bin and pictures – handed to the loaders by name.
import * as THREE from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';

/** a path's last part, lower case – files point at their pictures by paths of the machine they were made on */
const fileName = (url: string) => {
  const last = url.split(/[\\/]/).pop() ?? url;
  try {
    return decodeURIComponent(last).toLowerCase();
  } catch {
    return last.toLowerCase();
  }
};

/**
 * A loading manager that finds what a file asks for among `companions` by its name (whatever folder the file names),
 * and `settled`, which waits until every picture asked for is there (or missing) and then lets the files go.
 */
export const companionLoading = (companions: File[] = []) => {
  const urls = new Map(companions.map((file) => [file.name.toLowerCase(), URL.createObjectURL(file)]));
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => urls.get(fileName(url)) ?? url);
  // browsers do not know TGA pictures
  manager.addHandler(/\.tga$/i, new TGALoader(manager));
  let loading = false;
  manager.onStart = () => (loading = true);
  const loaded = new Promise<void>((resolve) => {
    // also called when a picture is missing
    manager.onLoad = () => {
      loading = false;
      resolve();
    };
  });
  return {
    manager,
    /** the companion called `name` (any folder, any case) */
    find: (name: string) => companions.find((file) => file.name.toLowerCase() === fileName(name)),
    settled: async () => {
      if (loading) {
        await loaded;
      }
      for (const url of urls.values()) {
        URL.revokeObjectURL(url);
      }
    },
  };
};
