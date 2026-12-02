/// <reference types="vite/client" />
/** the app's version (package.json), set by Vite */
declare const __APP_VERSION__: string;
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, any>;
  export default component;
}
/** three ships meshoptimizer's simplifier without types – the part the app uses */
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(
      indices: Uint32Array,
      positions: Float32Array,
      stride: number,
      targetIndexCount: number,
      targetError: number,
      flags: string[],
    ): [Uint32Array, number];
    generatePositionRemap(positions: Float32Array, stride: number): Uint32Array;
  };
}
