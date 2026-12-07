// Reads a STEP file with occt-import-js (OpenCascade as WebAssembly) in a worker that is gone afterwards, with all its
// memory. occt-import-js is a classic script that defines `occtimportjs` – it is fetched and run here.
import { stepTree, type OcctResult, type StepNode } from './stepMesh';

export interface StepWorkerRequest {
  urls: { js: string; wasm: string };
  fileData: Uint8Array;
  name: string;
}
export type StepWorkerAnswer = { ok: true; tree: StepNode } | { ok: false; error: string };

type OcctFactory = (options: { locateFile: () => string }) => Promise<{ ReadStepFile: (data: Uint8Array, params: object) => OcctResult }>;

/** `Worker.postMessage` without the Window overload's targetOrigin */
const postToOwner = (self as unknown as { postMessage: (data: StepWorkerAnswer) => void }).postMessage.bind(self);

addEventListener('message', async (event: MessageEvent<StepWorkerRequest>) => {
  try {
    const { urls, fileData, name } = event.data;
    const source = await (await fetch(urls.js)).text();
    // oxlint-disable-next-line no-new-func – the library's own published file, shipped with the package
    const factory = new Function(`${source}\nreturn occtimportjs;`)() as OcctFactory;
    const occt = await factory({ locateFile: () => urls.wasm });
    // in metres; finer than the default so round parts stay round
    const result = occt.ReadStepFile(fileData, {
      linearUnit: 'meter',
      linearDeflectionType: 'bounding_box_ratio',
      linearDeflection: 0.001,
      angularDeflection: 0.35,
    });
    const tree = result?.success ? stepTree(result, name) : null;
    postToOwner(tree ? { ok: true, tree } : { ok: false, error: result?.success ? 'step.errors.noGeometry' : 'step.errors.read' });
  } catch (error) {
    postToOwner({ ok: false, error: (error as Error)?.message ?? String(error) });
  }
});
