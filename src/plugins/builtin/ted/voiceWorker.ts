import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { loadVoiceModel } from './voiceModel';

/** Ted's voice off the main thread: it answers sentences with their sound, one after the other */
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1;

export type VoiceAnswer =
  | { share: number }
  | { id: number; samples: Float32Array<ArrayBuffer>; rate: number }
  | { id: number; error: string }
  | { ready: true }
  | { failed: string };

const answer = (message: VoiceAnswer, transfer: Transferable[] = []) => self.postMessage(message, { transfer });
const model = loadVoiceModel(ort, (share) => answer({ share })).then(async (voice) => {
  // the graphics card prepares its programs at the first sentence, which takes seconds: said to nobody
  await voice.speak('Hello.', 'en');
  return voice;
});
model.then(
  () => answer({ ready: true }),
  (error) => answer({ failed: String(error) }),
);

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id: number; text: string; language: string }>) => {
  queue = queue.then(async () => {
    try {
      const { samples, rate } = await (await model).speak(data.text, data.language);
      answer({ id: data.id, samples, rate }, [samples.buffer]);
    } catch (error) {
      answer({ id: data.id, error: String(error) });
    }
  });
};
