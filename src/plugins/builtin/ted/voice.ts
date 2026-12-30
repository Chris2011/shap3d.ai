import { ref } from 'vue';
import type { VoiceAnswer } from './voiceWorker';

/** Ted reads the texts of his bubble aloud: the model (voiceModel.ts) runs in a worker, its sentences play one by one */

/** without a graphics card in reach a sentence takes several times as long as it lasts */
export const canSpeak = typeof navigator !== 'undefined' && 'gpu' in navigator;

/** a text in sentences: the first one sounds while the next are still being made */
export const sentencesOf = (text: string) =>
  text
    // "z. B." is no end of a sentence
    .split(/(?<=[.!?؟…])(?<!(?:^|[\s(])\p{L}\.)\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));

/** what he is saying aloud: when it began (seconds, as performance.now()) and how his mouth goes along */
export interface Spoken {
  text: string;
  start: number;
  /** per 1/50 s: how much of the sentence is said, 0 … 1, and how loud it is, 0 … 1 */
  said: Float32Array;
  loud: Float32Array;
}
export const FRAMES_PER_SECOND = 50;

/** his mouth moves on while there is sound and shuts in the pauses */
export const mouthOf = (samples: Float32Array, rate: number) => {
  const size = rate / FRAMES_PER_SECOND;
  const loud = Float32Array.from({ length: Math.ceil(samples.length / size) }, (_, frame) => {
    const part = samples.subarray(Math.floor(frame * size), Math.floor((frame + 1) * size));
    return Math.sqrt(part.reduce((sum, sample) => sum + sample * sample, 0) / Math.max(1, part.length));
  });
  const most = Math.max(...loud, 1e-6);
  let sum = 0;
  const said = loud.map((level, frame) => {
    // a twentieth of the loudest is silence
    loud[frame] = Math.min(1, Math.max(0, level / most - 0.05) * 4);
    return (sum += loud[frame]);
  });
  return { loud, said: said.map((until) => until / (sum || 1)) };
};

/** 'off' until the voice is first needed; `share` of the model come so far */
export const voiceState = ref<{ kind: 'off' | 'loading' | 'ready' | 'failed'; share: number }>({ kind: 'off', share: 0 });
export const spoken = ref<Spoken | null>(null);

let worker: Worker | null = null;
let sound: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
let turn = 0;
/** sentences asked for: what to do with their sound */
const waiting = new Map<number, (samples: Float32Array<ArrayBuffer> | null, rate: number) => void>();
let asked = 0;

/** the voice goes and gives its memory back; sentences still waited for stay silent */
const dismiss = (kind: 'off' | 'failed') => {
  voiceState.value = { kind, share: 0 };
  worker?.terminate();
  worker = null;
  waiting.forEach((done) => done(null, 0));
  waiting.clear();
};
export const stopVoice = () => {
  hush();
  dismiss('off');
};

/** starts the worker that loads the model – ahead of time, so he can speak when he is clicked */
export const wake = () => {
  if (worker || !canSpeak) {
    return;
  }
  voiceState.value = { kind: 'loading', share: 0 };
  worker = new Worker(new URL('./voiceWorker.ts', import.meta.url), { type: 'module' });
  const fail = (reason: string) => {
    console.warn('Ted: no voice', reason); // i18n-ignore – developer message
    // switched on again, he tries again
    dismiss('failed');
  };
  worker.onmessage = ({ data }: MessageEvent<VoiceAnswer>) => {
    if ('share' in data) {
      voiceState.value = { kind: 'loading', share: data.share };
    } else if ('ready' in data) {
      voiceState.value = { kind: 'ready', share: 1 };
    } else if ('failed' in data) {
      fail(data.failed);
    } else {
      const done = waiting.get(data.id);
      waiting.delete(data.id);
      done?.('samples' in data ? data.samples : null, 'samples' in data ? data.rate : 0);
    }
  };
  worker.onerror = (event) => fail(event.message);
};

const soundOf = (text: string, language: string) =>
  new Promise<{ samples: Float32Array<ArrayBuffer> | null; rate: number }>((resolve) => {
    const id = asked++;
    waiting.set(id, (samples, rate) => resolve({ samples, rate }));
    wake();
    worker!.postMessage({ id, text, language }, []);
  });

/** plays a sentence and waits until it is over */
const play = async (text: string, samples: Float32Array<ArrayBuffer>, rate: number) => {
  sound ??= new AudioContext();
  await sound.resume();
  const buffer = sound.createBuffer(1, samples.length, rate);
  const loudest = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 1e-3);
  buffer.copyToChannel(
    samples.map((sample) => (sample / loudest) * 0.8),
    0,
  );
  const source = sound.createBufferSource();
  source.buffer = buffer;
  source.connect(sound.destination);
  playing = source;
  await new Promise((resolve) => {
    source.onended = resolve;
    source.start();
    spoken.value = { text, start: performance.now() / 1000 + (sound!.outputLatency || 0), ...mouthOf(samples, rate) };
  });
};

export const hush = () => {
  turn++;
  playing?.stop();
  playing = null;
  spoken.value = null;
};

/** reads a text aloud; a newer one, or `hush`, breaks it off */
export const readAloud = async (text: string, language: string) => {
  hush();
  const mine = turn;
  const sentences = sentencesOf(text);
  // one ahead: made while the one before sounds
  let next = sentences.length ? soundOf(sentences[0], language) : null;
  for (let index = 0; next; index++) {
    const { samples, rate } = await next;
    if (mine !== turn) {
      return;
    }
    next = index + 1 < sentences.length ? soundOf(sentences[index + 1], language) : null;
    if (samples) {
      await play(sentences[index], samples, rate);
    }
    if (mine !== turn) {
      return;
    }
  }
  spoken.value = null;
};
