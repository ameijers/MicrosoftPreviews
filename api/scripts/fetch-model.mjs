// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Downloads the sentence-embedding model used for the 3D map and related items into api/models/.
// The model is small (about 23 MB, quantised) and runs locally; nothing is sent to a cloud service.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODEL = 'Xenova/all-MiniLM-L6-v2';
const FILES = ['onnx/model_quantized.onnx', 'tokenizer.json', 'tokenizer_config.json'];
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'models', MODEL);

for (const file of FILES) {
  const target = resolve(root, file);
  if (
    await stat(target).then(
      () => true,
      () => false,
    )
  ) {
    console.log(`have ${file}`);
    continue;
  }
  const url = `https://huggingface.co/${MODEL}/resolve/main/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(await res.arrayBuffer()));
  console.log(`saved ${file}`);
}
