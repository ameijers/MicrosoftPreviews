// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Logger } from '../adapters/types.js';

/**
 * Sentence embeddings with all-MiniLM-L6-v2 (384 dimensions), run locally on the WebAssembly build of
 * ONNX Runtime, so there are no native binaries to package and no cloud service involved.
 * The model files come from `npm run fetch:model` (api/models/), or MODEL_DIR.
 */
export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
export const DIMS = 384;
/** The model was trained on sequences up to 256 word pieces; longer input is cut. */
const MAX_TOKENS = 256;
const BATCH = 32;

export interface Embedder {
  readonly model: string;
  readonly dims: number;
  /** One unit-length vector per text. */
  embed(texts: string[]): Promise<Float32Array[]>;
}

interface Encoded {
  ids: number[];
  attention_mask: number[];
}

interface TokenizerLike {
  encode(text: string): Encoded;
}

type Ort = typeof import('onnxruntime-web');

/**
 * The folder that holds `models/` and `ort/`: the deploy folder when running the bundled
 * Functions app (CommonJS, so __dirname exists), else the api/ workspace when running from source.
 */
function baseDir(): string {
  if (typeof __dirname === 'string') return __dirname;
  return fileURLToPath(new URL('../../', import.meta.url));
}

const bundled = () => typeof __dirname === 'string';

/** Where the model files are: MODEL_DIR, else models/ in the api workspace or the deploy folder. */
export function modelDir(env: NodeJS.ProcessEnv = process.env, base = baseDir()): string {
  if (env.MODEL_DIR) return resolve(env.MODEL_DIR, MODEL_ID);
  return resolve(base, 'models', MODEL_ID);
}

/** The onnxruntime-web wasm files: ort/ next to the bundle, or the package's dist folder. */
function wasmDir(): string {
  if (process.env.ORT_WASM_DIR) return process.env.ORT_WASM_DIR;
  if (bundled()) return resolve(baseDir(), 'ort');
  return dirname(createRequire(import.meta.url).resolve('onnxruntime-web'));
}

/** Mean of the token vectors where the mask is 1, then scaled to unit length. */
export function meanPool(
  hidden: Float32Array,
  mask: number[][],
  seqLen: number,
  dims: number,
): Float32Array[] {
  return mask.map((m, b) => {
    const out = new Float32Array(dims);
    let n = 0;
    for (let t = 0; t < seqLen; t++) {
      if (!m[t]) continue;
      n++;
      const off = (b * seqLen + t) * dims;
      for (let d = 0; d < dims; d++) out[d]! += hidden[off + d]!;
    }
    let norm = 0;
    for (let d = 0; d < dims; d++) {
      out[d]! /= Math.max(n, 1);
      norm += out[d]! * out[d]!;
    }
    norm = Math.sqrt(norm) || 1;
    for (let d = 0; d < dims; d++) out[d]! /= norm;
    return out;
  });
}

export async function createLocalEmbedder(opts: { dir?: string; logger?: Logger } = {}): Promise<Embedder> {
  const dir = opts.dir ?? modelDir();
  const [ort, { Tokenizer }] = await Promise.all([
    import('onnxruntime-web') as Promise<Ort>,
    import('@huggingface/tokenizers'),
  ]);
  // A file:// URL: the ESM loader rejects bare Windows paths.
  const wasmUrl = pathToFileURL(wasmDir()).href;
  ort.env.wasm.wasmPaths = wasmUrl.endsWith('/') ? wasmUrl : `${wasmUrl}/`;
  ort.env.wasm.numThreads = 1;

  const [tokenizerJson, tokenizerConfig, model] = await Promise.all([
    readFile(resolve(dir, 'tokenizer.json'), 'utf8').then(JSON.parse),
    readFile(resolve(dir, 'tokenizer_config.json'), 'utf8').then(JSON.parse),
    readFile(resolve(dir, 'onnx/model_quantized.onnx')),
  ]);
  const tokenizer = new Tokenizer(tokenizerJson, tokenizerConfig) as unknown as TokenizerLike;
  const session = await ort.InferenceSession.create(model);
  opts.logger?.info('embedding model loaded', { model: MODEL_ID });

  async function batch(texts: string[]): Promise<Float32Array[]> {
    const enc = texts.map((t) => {
      const e = tokenizer.encode(t);
      if (e.ids.length <= MAX_TOKENS) return e;
      // Keep [CLS] … and the final [SEP].
      const ids = [...e.ids.slice(0, MAX_TOKENS - 1), e.ids[e.ids.length - 1]!];
      return { ids, attention_mask: ids.map(() => 1) };
    });
    const seqLen = Math.max(...enc.map((e) => e.ids.length));
    const n = enc.length;
    const ids = new BigInt64Array(n * seqLen);
    const mask = new BigInt64Array(n * seqLen);
    const masks: number[][] = [];
    enc.forEach((e, b) => {
      const m: number[] = [];
      for (let t = 0; t < seqLen; t++) {
        const on = t < e.ids.length ? 1 : 0;
        m.push(on);
        if (on) {
          ids[b * seqLen + t] = BigInt(e.ids[t]!);
          mask[b * seqLen + t] = 1n;
        }
      }
      masks.push(m);
    });
    const dims = [n, seqLen];
    const feeds: Record<string, InstanceType<Ort['Tensor']>> = {
      input_ids: new ort.Tensor('int64', ids, dims),
      attention_mask: new ort.Tensor('int64', mask, dims),
    };
    if (session.inputNames.includes('token_type_ids')) {
      feeds.token_type_ids = new ort.Tensor('int64', new BigInt64Array(n * seqLen), dims);
    }
    const out = await session.run(feeds);
    const hidden = (out.last_hidden_state ?? out[session.outputNames[0]!])!.data as Float32Array;
    return meanPool(hidden, masks, seqLen, DIMS);
  }

  return {
    model: MODEL_ID,
    dims: DIMS,
    async embed(texts) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += BATCH) out.push(...(await batch(texts.slice(i, i + BATCH))));
      return out;
    },
  };
}
