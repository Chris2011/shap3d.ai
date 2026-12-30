import type * as Ort from 'onnxruntime-web/webgpu';

/**
 * Ted's voice: Supertonic 3 by Supertone (model under OpenRAIL-M, not part of the app – each user who switches the voice
 * on loads it from Hugging Face once). Text goes in as characters, without a phonetic dictionary; four networks make
 * 44.1 kHz sound of it: how long it takes, what it says, the sound in small, the sound. The steps between them follow
 * Supertone's example for browsers (MIT, Copyright (c) 2025 Supertone Inc.).
 */

const SOURCE = 'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323/';
const CACHE = 'ted-voice-supertonic-3';
/** one of its five men's voices */
const SPEAKER = 'voice_styles/M1.json';
/** the files and their bytes – what has come so far is shown as a share of all */
export const VOICE_FILES = {
  'onnx/tts.json': 8253,
  'onnx/unicode_indexer.json': 277676,
  [SPEAKER]: 291748,
  'onnx/duration_predictor.onnx': 3700147,
  'onnx/text_encoder.onnx': 36416150,
  'onnx/vector_estimator.onnx': 256534781,
  'onnx/vocoder.onnx': 101424195,
};
export const VOICE_MEGABYTES = Math.round(Object.values(VOICE_FILES).reduce((sum, bytes) => sum + bytes, 0) / 1e6);

/** refining steps: more sound cleaner and take longer */
const STEPS = 8;
/** a little faster than the model speaks by itself */
const SPEED = 1.05;

/** the model's own spelling of a text: letters taken apart, signs it does not know left out, its language around it */
export const spelled = (text: string, language: string) => {
  const plain = text
    .normalize('NFKD')
    .replace(/[–‑—]/g, '-')
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’´`]/g, "'")
    .replace(/[[\]|/#→←_\\♥☆♡©]|\p{Extended_Pictographic}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.!?;:])/g, '$1')
    .trim();
  return `<${language}>${/[.!?;:,'")}…؟]$/.test(plain) ? plain : `${plain}.`}</${language}>`;
};

/** a file of the model: kept by the browser after the first time */
const fileOf = async (name: string, onBytes: (bytes: number) => void) => {
  const cache = await caches.open(CACHE);
  const url = SOURCE + name;
  const kept = await cache.match(url);
  if (kept) {
    const bytes = new Uint8Array(await kept.arrayBuffer());
    onBytes(bytes.length);
    return bytes;
  }
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`${name}: ${response.status}`);
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    parts.push(read.value);
    onBytes(read.value.length);
  }
  const whole = new Blob(parts);
  await cache.put(url, new Response(whole));
  return new Uint8Array(await whole.arrayBuffer());
};

interface Settings {
  ae: { sample_rate: number; base_chunk_size: number };
  ttl: { chunk_compress_factor: number; latent_dim: number };
}
interface Speaker {
  style_ttl: { data: number[][][]; dims: number[] };
  style_dp: { data: number[][][]; dims: number[] };
}

/** the model ready to speak; `onShare` gets how much of it has come, 0 … 1 */
export const loadVoiceModel = async (ort: typeof Ort, onShare: (share: number) => void) => {
  const all = Object.values(VOICE_FILES).reduce((sum, bytes) => sum + bytes, 0);
  let come = 0;
  const load = (name: keyof typeof VOICE_FILES) =>
    fileOf(name, (bytes) => {
      come += bytes;
      onShare(Math.min(1, come / all));
    });
  const json = async <T>(name: keyof typeof VOICE_FILES) => JSON.parse(new TextDecoder().decode(await load(name))) as T;
  const settings = await json<Settings>('onnx/tts.json');
  const letters = await json<number[]>('onnx/unicode_indexer.json');
  const speaker = await json<Speaker>(SPEAKER);
  const network = async (name: keyof typeof VOICE_FILES) =>
    ort.InferenceSession.create(await load(name), { executionProviders: ['webgpu', 'wasm'], graphOptimizationLevel: 'all' });
  // one after the other: together they would need twice the memory
  const duration = await network('onnx/duration_predictor.onnx');
  const reading = await network('onnx/text_encoder.onnx');
  const refining = await network('onnx/vector_estimator.onnx');
  const sounding = await network('onnx/vocoder.onnx');

  const floats = (data: Float32Array | number[], dims: number[]) => new ort.Tensor('float32', Float32Array.from(data), dims);
  const styleOf = ({ data, dims }: Speaker['style_ttl']) => floats(data.flat(2), dims);
  const style = styleOf(speaker.style_ttl);
  const pace = styleOf(speaker.style_dp);
  const rate = settings.ae.sample_rate;
  const chunk = settings.ae.base_chunk_size * settings.ttl.chunk_compress_factor;
  const depth = settings.ttl.latent_dim * settings.ttl.chunk_compress_factor;

  /** a sentence as sound */
  const speak = async (text: string, language: string) => {
    const signs = [...spelled(text, language)].map((sign) => letters[sign.codePointAt(0)!] ?? -1);
    const ids = new ort.Tensor('int64', BigInt64Array.from(signs, BigInt), [1, signs.length]);
    const mask = floats(new Float32Array(signs.length).fill(1), [1, 1, signs.length]);
    const long = await duration.run({ text_ids: ids, style_dp: pace, text_mask: mask });
    const seconds = (long.duration.data[0] as number) / SPEED;
    const { text_emb: meaning } = await reading.run({ text_ids: ids, style_ttl: style, text_mask: mask });
    const length = Math.ceil(Math.floor(seconds * rate) / chunk);
    // it starts as noise and gets clearer with every step
    const noise = Float32Array.from(
      { length: depth * length },
      () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()),
    );
    let sound: Ort.Tensor = floats(noise, [1, depth, length]);
    const whole = floats(new Float32Array(length).fill(1), [1, 1, length]);
    for (let step = 0; step < STEPS; step++) {
      const next = await refining.run({
        noisy_latent: sound,
        text_emb: meaning,
        style_ttl: style,
        latent_mask: whole,
        text_mask: mask,
        current_step: floats([step], [1]),
        total_step: floats([STEPS], [1]),
      });
      sound = next.denoised_latent;
    }
    const { wav_tts: wave } = await sounding.run({ latent: sound });
    return { samples: (wave.data as Float32Array).slice(0, Math.floor(seconds * rate)), rate };
  };
  return { speak };
};
